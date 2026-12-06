import { basketballLockTime, isBasketballLeague } from "./basketballRules";
import { fetchActionNetworkMarkets, fetchActionNetworkScheduledGames, type ActionNetworkScheduledGame } from "@/lib/actionNetworkMarkets";
import { fetchEspnSchedule } from "@/lib/espnSchedule";
import { espnRankForLogo, fetchEspnCfbRankMap } from "@/lib/espnRankings";
import { canRefreshSpread, getFootballWeek, getGameLockTime, getSpreadFreezeTime } from "@/lib/lockRules";
import { createNotificationSafely } from "@/lib/notifications";
import { notificationTeamName } from "@/lib/notificationTeamName";
import { isEligibleSeasonGame } from "@/lib/seasonRules";
import { isFbsTeamGame } from "@/lib/cfbConferences";
import { BOWL_START, BOWL_END } from "@/lib/bowlChallengeData";
import { normalizeSpreadForSelectedTeam, spreadText, underdogWinValue } from "@/lib/spreads";
import { normalizeVerifiedMarketSpread } from "@/lib/marketSpread";
import { normalizeTeamNameKey, teamDisplayName } from "@/lib/teamNames";
import { isVerifiedTbdKickoff } from "@/lib/scheduleTime";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import type { Game, League, SideBetMarketQuote } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

type TeamIdentity = { name: string; logo: string | null };

function teamIdentityKeys(league: League, values: string[]) {
  return Array.from(new Set(values.flatMap((value) => [
    normalizeTeamNameKey(value),
    normalizeTeamNameKey(teamDisplayName(league, value))
  ]).filter(Boolean)));
}

function matchupIdentityKey(league: League, awayTeam: string, homeTeam: string) {
  return [
    league,
    normalizeTeamNameKey(teamDisplayName(league, awayTeam)),
    normalizeTeamNameKey(teamDisplayName(league, homeTeam))
  ].join(":");
}

function teamIdentitiesOverlap(league: League, left: string[], right: string[]) {
  const leftKeys = new Set(teamIdentityKeys(league, left));
  return teamIdentityKeys(league, right).some((key) => leftKeys.has(key));
}

function findActionScheduleMatch(
  league: League,
  awayValues: string[],
  homeValues: string[],
  actionSchedule: ActionNetworkScheduledGame[]
) {
  return actionSchedule.find((game) =>
    (teamIdentitiesOverlap(league, awayValues, [game.awayTeam, ...game.awayAliases]) &&
      teamIdentitiesOverlap(league, homeValues, [game.homeTeam, ...game.homeAliases])) ||
    (teamIdentitiesOverlap(league, awayValues, [game.homeTeam, ...game.homeAliases]) &&
      teamIdentitiesOverlap(league, homeValues, [game.awayTeam, ...game.awayAliases]))
  ) || null;
}

function winWord(value: number) {
  return `${value} win${value === 1 ? "" : "s"}`;
}

function targetWindow(now = new Date()) {
  return {
    start: new Date(now.getTime() - DAY_MS),
    end: new Date(now.getTime() + 14 * DAY_MS)
  };
}

function dateHintsForWindow(now = new Date()) {
  const { start, end } = targetWindow(now);
  const hints: string[] = [];
  for (let at = start.getTime(); at <= end.getTime(); at += DAY_MS) {
    hints.push(new Date(at).toISOString());
  }
  return hints;
}

/** Read every football row; Supabase's default 1,000-row limit silently
 * dropped schedule identities after the basketball slate was added. */
async function readFootballScheduleRows(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  columns: string,
  window?: { start: string; end: string }
): Promise<any[]> {
  const pageSize = 500;
  const rows: any[] = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("games")
      .select(columns)
      .in("league", ["CFB", "NFL"])
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (window) query = query.gte("commence_time", window.start).lte("commence_time", window.end);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

export async function syncUpcomingFootballSchedule(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  now = new Date()
) {
  const { start, end } = targetWindow(now);
  const postseasonActive = now >= new Date(BOWL_START) && now < new Date(BOWL_END);
  const postseasonEnd = new Date(BOWL_END);
  const identityEnd = postseasonActive && postseasonEnd > end ? postseasonEnd : end;
  const eligibleScheduleGame = (game: Parameters<typeof isEligibleSeasonGame>[0]) =>
    isEligibleSeasonGame(game) || (postseasonActive && game.league === "CFB" &&
      new Date(game.commence_time) >= new Date(BOWL_START) &&
      new Date(game.commence_time) < postseasonEnd && isFbsTeamGame(game));
  // ESPN can move a game after its old kickoff has passed. Keep recent rows in
  // the identity lookup so the same game is rescheduled instead of duplicated.
  const identityStart = new Date(now.getTime() - 21 * DAY_MS).toISOString();
  const [existingRows, teamIdentityRows] = await Promise.all([
    readFootballScheduleRows(supabase,
      "id,espn_event_id,league,commence_time,home_team,away_team,neutral_site,home_logo_url,away_logo_url,current_spread_team,current_spread,current_bookmaker,updated_at",
      { start: identityStart, end: identityEnd.toISOString() }),
    readFootballScheduleRows(supabase, "league,home_team,away_team,home_logo_url,away_logo_url")
  ]);

  const existingByEspnId = new Map<string, any>();
  const existingByMatchup = new Map<string, any>();
  for (const game of existingRows) {
    if (game.espn_event_id) existingByEspnId.set(String(game.espn_event_id), game);

    const matchupKey = matchupIdentityKey(game.league as League, game.away_team, game.home_team);
    const prior = existingByMatchup.get(matchupKey);
    const gameHasSpread = game.current_spread_team != null && game.current_spread != null;
    const priorHasSpread = prior?.current_spread_team != null && prior?.current_spread != null;
    const gameUpdatedAt = new Date(game.updated_at || 0).getTime();
    const priorUpdatedAt = new Date(prior?.updated_at || 0).getTime();

    if (!prior || (gameHasSpread && !priorHasSpread) || (gameHasSpread === priorHasSpread && gameUpdatedAt > priorUpdatedAt)) {
      existingByMatchup.set(matchupKey, game);
    }
  }

  const teamIdentityMap = new Map<string, TeamIdentity>();
  for (const game of teamIdentityRows) {
    const league = game.league as League;
    const candidates: Array<[string, string | null]> = [
      [game.home_team, game.home_logo_url],
      [game.away_team, game.away_logo_url]
    ];
    for (const [name, logo] of candidates) {
      for (const key of teamIdentityKeys(league, [name])) {
        if (!teamIdentityMap.has(`${league}:${key}`) || logo) {
          teamIdentityMap.set(`${league}:${key}`, { name, logo });
        }
      }
    }
  }

  const rankMap = await fetchEspnCfbRankMap();
  const dateHints = dateHintsForWindow(now);
  const cfbDateHints = [...dateHints];
  if (postseasonActive) {
    for (let at = end.getTime() + DAY_MS; at < postseasonEnd.getTime(); at += DAY_MS) {
      cfbDateHints.push(new Date(at).toISOString());
    }
  }
  const rows: any[] = [];
  const rowByMatchup = new Map<string, any>();
  const actionSchedules = new Map<League, ActionNetworkScheduledGame[]>();
  const matchedActionIds = new Set<string>();

  // Load the DraftKings-backed provider schedule first. ESPN is still the
  // canonical event identity, but ESPN can publish TBD games with timeValid=false
  // and a placeholder timestamp (commonly 04:00 UTC / 11:00 PM CT the prior day).
  // The provider timestamp is used only to resolve those invalid ESPN times and
  // to seed the current DraftKings spread on the canonical ESPN row.
  for (const league of ["CFB", "NFL"] as League[]) {
    actionSchedules.set(league, await fetchActionNetworkScheduledGames(league, dateHints));
  }

  for (const league of ["CFB", "NFL"] as League[]) {
    const actionSchedule = actionSchedules.get(league) || [];
    const schedule = await fetchEspnSchedule(league, league === "CFB" ? cfbDateHints : dateHints, 15 * 60, 0);
    for (const event of schedule) {
      const matchupKey = matchupIdentityKey(league, event.awayTeam.displayName, event.homeTeam.displayName);
      const matchupRow = existingByMatchup.get(matchupKey);
      const existing = existingByEspnId.get(event.id) || (matchupRow?.espn_event_id && matchupRow.espn_event_id !== event.id ? null : matchupRow);
      const actionMatch = findActionScheduleMatch(
        league,
        [event.awayTeam.displayName, event.awayTeam.location, event.awayTeam.nickname, event.awayTeam.abbreviation],
        [event.homeTeam.displayName, event.homeTeam.location, event.homeTeam.nickname, event.homeTeam.abbreviation],
        actionSchedule
      );
      if (actionMatch) matchedActionIds.add(actionMatch.actionId);

      const existingHasNonPlaceholderTime = isVerifiedTbdKickoff(existing?.commence_time, event.commenceTime);
      const providerHasNonPlaceholderTime = isVerifiedTbdKickoff(actionMatch?.commenceTime, event.commenceTime);
      // An invalid ESPN start (usually Sat 04:00 UTC / Fri 11 PM CT) is TBD.
      // An identical provider placeholder isn't verification. Keep a previously
      // confirmed kickoff when the provider reports the placeholder, too.
      const commenceTime = event.timeValid
        ? event.commenceTime
        : providerHasNonPlaceholderTime ? actionMatch!.commenceTime
        : existingHasNonPlaceholderTime ? existing!.commence_time
        : null;

      // Never write ESPN's invalid/TBD placeholder as a real kickoff. If no
      // verified provider or previously verified time exists yet, wait for the
      // next schedule refresh rather than showing a fake Friday 11 PM game.
      if (!commenceTime) continue;

      const game = {
        league,
        commence_time: commenceTime,
        home_team: event.homeTeam.displayName,
        away_team: event.awayTeam.displayName,
        neutral_site: Boolean(event.neutralSite),
        home_logo_url: event.homeTeam.logoUrl,
        away_logo_url: event.awayTeam.logoUrl
      };
      if (!eligibleScheduleGame(game)) continue;

      const lockTime = getGameLockTime(commenceTime);
      const row = {
        id: existing?.id || event.id,
        espn_event_id: event.id,
        week: getFootballWeek(commenceTime),
        league,
        commence_time: commenceTime,
        home_team: event.homeTeam.displayName,
        away_team: event.awayTeam.displayName,
        home_logo_url: event.homeTeam.logoUrl,
        away_logo_url: event.awayTeam.logoUrl,
        home_rank: league === "CFB" ? espnRankForLogo(rankMap, event.homeTeam.logoUrl) : null,
        away_rank: league === "CFB" ? espnRankForLogo(rankMap, event.awayTeam.logoUrl) : null,
        // Never include market fields in schedule upserts: missing/stale
        // identity lookups must not overwrite a stored or frozen spread.
        lock_time: lockTime.toISOString(),
        is_locked: now >= lockTime,
        schedule_source_updated_at: now.toISOString(),
        updated_at: now.toISOString()
      };
      rows.push(row);
      rowByMatchup.set(matchupIdentityKey(league, row.away_team, row.home_team), row);
    }
  }

  let actionGamesDiscovered = 0;
  for (const league of ["CFB", "NFL"] as League[]) {
    const actionSchedule = actionSchedules.get(league) || [];
    for (const actionGame of actionSchedule) {
      if (matchedActionIds.has(actionGame.actionId)) continue;
      const resolveTeam = (name: string, aliases: string[]) => {
        for (const key of teamIdentityKeys(league, [name, ...aliases])) {
          const identity = teamIdentityMap.get(`${league}:${key}`);
          if (identity) return identity;
        }
        return null;
      };

      const awayIdentity = resolveTeam(actionGame.awayTeam, actionGame.awayAliases);
      const homeIdentity = resolveTeam(actionGame.homeTeam, actionGame.homeAliases);
      if (league === "CFB" && (!awayIdentity || !homeIdentity)) continue;

      const awayTeam = awayIdentity?.name || actionGame.awayTeam;
      const homeTeam = homeIdentity?.name || actionGame.homeTeam;
      const matchupKey = matchupIdentityKey(league, awayTeam, homeTeam);
      if (rowByMatchup.has(matchupKey)) continue;

      const existing = existingByMatchup.get(matchupKey);
      const game = {
        league,
        commence_time: actionGame.commenceTime,
        home_team: homeTeam,
        away_team: awayTeam,
        neutral_site: Boolean(existing?.neutral_site),
        home_logo_url: homeIdentity?.logo || null,
        away_logo_url: awayIdentity?.logo || null
      };
      if (!eligibleScheduleGame(game)) continue;

      const lockTime = getGameLockTime(actionGame.commenceTime);
      const row = {
        id: existing?.id || `action-${league.toLowerCase()}-${actionGame.actionId}`,
        espn_event_id: existing?.espn_event_id || null,
        week: getFootballWeek(actionGame.commenceTime),
        league,
        commence_time: actionGame.commenceTime,
        home_team: homeTeam,
        away_team: awayTeam,
        home_logo_url: homeIdentity?.logo || null,
        away_logo_url: awayIdentity?.logo || null,
        home_rank: league === "CFB" ? espnRankForLogo(rankMap, homeIdentity?.logo || null) : null,
        away_rank: league === "CFB" ? espnRankForLogo(rankMap, awayIdentity?.logo || null) : null,
        lock_time: lockTime.toISOString(),
        is_locked: now >= lockTime,
        schedule_source_updated_at: now.toISOString(),
        updated_at: now.toISOString()
      };
      rows.push(row);
      rowByMatchup.set(matchupKey, row);
      actionGamesDiscovered += 1;
    }
  }

  if (rows.length) {
    const { error } = await supabase.from("games").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }

  return { gamesDiscovered: rows.length, actionGamesDiscovered, start: start.toISOString(), end: end.toISOString() };
}

async function reconcileDraftDogs(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  changedGames: Game[],
  previousGames: Map<string, Game>,
  changedAt: Date
) {
  if (!changedGames.length) return { removed: 0, tierChanged: 0 };

  const changedById = new Map(changedGames.map((game) => [game.id, game]));
  const { data: draftDogs, error } = await supabase
    .from("picks")
    .select("id,user_id,group_id,game_id,selected_team,underdog_win_value")
    .eq("status", "draft")
    .eq("pick_type", "underdog")
    .in("game_id", changedGames.map((game) => game.id));
  if (error) throw new Error(`Could not reconcile dog picks: ${error.message}`);

  let removed = 0;
  let tierChanged = 0;
  const notifications: Promise<unknown>[] = [];

  for (const pick of draftDogs || []) {
    const game = changedById.get(pick.game_id);
    if (!game) continue;
    const oldGame = previousGames.get(pick.game_id);
    const oldSpread = oldGame
      ? normalizeSpreadForSelectedTeam(pick.selected_team, oldGame.current_spread_team, oldGame.current_spread)
      : null;
    const newSpread = normalizeSpreadForSelectedTeam(pick.selected_team, game.current_spread_team, game.current_spread);
    const oldValue = pick.underdog_win_value == null ? underdogWinValue(oldSpread) : Number(pick.underdog_win_value);
    const newValue = underdogWinValue(newSpread);
    const selectedTeam = notificationTeamName(pick.selected_team, game.league);

    if (newValue === 0) {
      // A changed line can never delete a submitted underdog.
      if (oldValue === 0) continue;
      const { data: updated, error: updateError } = await supabase.from("picks")
        .update({ underdog_win_value: 0, updated_at: changedAt.toISOString() })
        .eq("id", pick.id).eq("status", "draft").select("id").maybeSingle();
      if (updateError) throw new Error(`Could not retain dog pick: ${updateError.message}`);
      if (!updated) continue;
      tierChanged += 1;
      notifications.push(createNotificationSafely(supabase, {
        groupId: pick.group_id, userId: pick.user_id, type: "dog_pick_adjustment",
        destination: "my_card", entityId: pick.id,
        dedupeKey: `dog-adjust:${pick.id}:${changedAt.getTime()}:${oldValue}:0`,
        title: "Dog pick needs review",
        body: `${selectedTeam} remains on your card. Its line moved from ${spreadText(oldSpread)} to ${spreadText(newSpread)} and is below the +7 minimum.`,
        url: isBasketballLeague(game.league) ? "/friends-basketball?notification=my_card" : `/?group=${encodeURIComponent(pick.group_id)}&notification=my_card`,
        actionRequired: true
      }));
      continue;
    }

    if (newValue === oldValue) continue;
    const { data: updated, error: updateError } = await supabase
      .from("picks")
      .update({ underdog_win_value: newValue, updated_at: changedAt.toISOString() })
      .eq("id", pick.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(`Could not update dog pick value: ${updateError.message}`);
    if (!updated) continue;

    tierChanged += 1;
    notifications.push(createNotificationSafely(supabase, {
      groupId: pick.group_id,
      userId: pick.user_id,
      type: "dog_pick_adjustment",
      destination: "my_card",
      entityId: pick.id,
      dedupeKey: `dog-adjust:${pick.id}:${changedAt.getTime()}:${oldValue}:${newValue}`,
      title: "Dog value changed",
      body: `${selectedTeam} changed from +${winWord(oldValue)} to +${winWord(newValue)}: ${spreadText(oldSpread)} → ${spreadText(newSpread)}.`,
      url: isBasketballLeague(game.league) ? "/friends-basketball?notification=my_card" : `/?group=${encodeURIComponent(pick.group_id)}&notification=my_card`,
      actionRequired: true
    }));
  }

  if (notifications.length) await Promise.all(notifications);
  return { removed, tierChanged };
}

export async function persistActionNetworkSpreads(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  games: Game[],
  markets: SideBetMarketQuote[],
  now = new Date()
) {
  const quotesById = new Map(markets.map((quote) => [quote.gameId, quote]));
  const previousGames = new Map(games.map((game) => [game.id, game]));
  const changedGames: Game[] = [];
  const snapshots: any[] = [];

  for (const game of games) {
    const quote = quotesById.get(game.id);
    const spread = quote?.phase === "pregame" && quote.spread && !quote.spread.suspended
      ? normalizeVerifiedMarketSpread(game.league, quote.spread, quote.moneyline) : null;
    if (!spread || !(isBasketballLeague(game.league) ? now < basketballLockTime(game.commence_time) : canRefreshSpread(game.commence_time, now))) continue;

    const nextAwaySpread = Number(spread.awayPoint);
    if (!Number.isFinite(nextAwaySpread)) continue;
    const previousAwaySpread = normalizeSpreadForSelectedTeam(game.away_team, game.current_spread_team, game.current_spread);
    if (previousAwaySpread != null && Math.abs(previousAwaySpread - nextAwaySpread) < 0.001) continue;

    const changed: Game = {
      ...game,
      current_spread_team: game.away_team,
      current_spread: nextAwaySpread,
      current_bookmaker: "DraftKings",
      updated_at: now.toISOString()
    };
    changedGames.push(changed);
    snapshots.push({
      game_id: game.id,
      league: game.league,
      spread_team: game.away_team,
      spread: nextAwaySpread,
      bookmaker: "DraftKings",
      raw: {
        provider: "Action Network",
        phase: quote?.phase,
        spread,
        spread_freeze_time: (isBasketballLeague(game.league) ? basketballLockTime(game.commence_time) : getSpreadFreezeTime(game.commence_time)).toISOString()
      }
    });
  }

  // Update only the quote fields; never upsert a stale copy of the whole game.
  const committedGames: Game[] = [];
  for (let offset = 0; offset < changedGames.length; offset += 12) {
    const chunk = changedGames.slice(offset, offset + 12);
    const updated = await Promise.all(chunk.map(async (game) => {
      const { data, error } = await supabase.from("games").update({
        current_spread_team: game.current_spread_team,
        current_spread: game.current_spread,
        current_bookmaker: "DraftKings",
        spread_source_updated_at: now.toISOString(), updated_at: now.toISOString()
      }).eq("id", game.id).eq("is_locked", false).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      return data ? game : null;
    }));
    for (const game of updated) if (game) committedGames.push(game);
  }
  const committedIds = new Set(committedGames.map((game) => game.id));
  const committedSnapshots = snapshots.filter((snapshot) => committedIds.has(snapshot.game_id));
  if (committedSnapshots.length) {
    const { error } = await supabase.from("odds_snapshots").insert(committedSnapshots);
    if (error) throw new Error(error.message);
  }
  const dogAdjustments = await reconcileDraftDogs(supabase, committedGames, previousGames, now);
  return { gamesUpdated: committedGames.length, changedGames: committedGames, dogAdjustments };
}

export async function refreshActionNetworkSpreads(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  games: Game[],
  now = new Date()
) {
  const markets = await fetchActionNetworkMarkets(games);
  const persisted = await persistActionNetworkSpreads(supabase, games, markets, now);
  return { markets, ...persisted };
}
