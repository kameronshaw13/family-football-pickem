import { BASKETBALL_2026_SIDE_BET_OPEN_DATE, basketballPickLockTime, basketballCalendar, basketballFinalWeek, basketballPayoutMultiplier, basketballSideBetWeekOpenTime, basketballWeek, isBasketballRules } from "@/lib/basketballRules";
import { fromZonedTime } from "date-fns-tz";
import { NextRequest, NextResponse } from "next/server";
import { getProfileFromRequest } from "@/lib/authServer";
import { normalizeEspnLogoUrl } from "@/lib/espnLogos";
import { fetchEspnDivisionOneTeamIds, isDivisionOneStoredMatchup } from "@/lib/espnDivisionOne";
import { getGroupGameLockTime, getGroupPickWeekOpenTime, getGroupSideBetSettings, getGroupWeekRule, isGameAllowedForSideBets, requestedGroupFromRequest, resolveGroupContext } from "@/lib/groupContext";
import { computeGroupStandings } from "@/lib/groupScoring";
import { isEligibleSideBetSeasonGame } from "@/lib/seasonRules";
import { sideBetSlotCounts } from "@/lib/sideBetLimits";
import { buildBankHistory } from "@/lib/bankHistory";
import { sideBetCreatorProfit } from "@/lib/sideBetMarkets";
import { sideBetReservedFunds, availableSideBetFunds } from "@/lib/sideBetBank";
import { footballTeamIdentity, hasValidGameLine, selectGameLine, selectGameFinal } from "@/lib/gameDataIntegrity";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { shawSideBetWeekBounds } from "@/lib/shawBasketballSideBets";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const auth = await getProfileFromRequest(req);
    if (!auth.profile) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
    const supabase = getSupabaseAdmin();
    const context = await resolveGroupContext(supabase, auth.profile.id, requestedGroupFromRequest(req));
    const sideBetSettings = getGroupSideBetSettings(context);
    const now = new Date();
    const nowIso = now.toISOString();
    const requestedWeek = req.nextUrl.searchParams.get("week");

    const basketball = isBasketballRules(context.rules);
    const calendar = basketballCalendar(context.rules);
    const basketballDefaultWeek = Math.min(basketballWeek(now, context.rules), basketballFinalWeek(context.rules));
    const basketballSelectedWeek = requestedWeek != null ? Number(requestedWeek) : basketballDefaultWeek;
    if (basketball && (!Number.isInteger(basketballSelectedWeek) || basketballSelectedWeek < 1 || basketballSelectedWeek > basketballFinalWeek(context.rules))) return NextResponse.json({ ok: false, error: "Choose a valid basketball week." }, { status: 400 });
    const gamesQuery = () => {
      const query = supabase.from("games").select("*").in("league", context.rules.eligibleLeagues || ["CFB", "NFL"])
        .order("commence_time", { ascending: true }).order("id");
      if (basketball) {
        const firstVisibleDate = context.rules?.sideBets?.openingDate || BASKETBALL_2026_SIDE_BET_OPEN_DATE;
        return query.eq("week", basketballSelectedWeek)
          .gte("commence_time", fromZonedTime(`${firstVisibleDate}T00:00:00`, context.group.timezone).toISOString())
          .lt("commence_time", fromZonedTime(`${calendar.endDateExclusive}T00:00:00`, context.group.timezone).toISOString());
      }
      return query.gte("commence_time", new Date(Date.UTC(context.seasonYear, 7, 1)).toISOString())
        .lt("commence_time", new Date(Date.UTC(context.seasonYear + 1, 2, 1)).toISOString());
    };
    const [gamesResult, lockedResult, bankResult, sideBetResult, seasonMoneyResult, sideBetDismissalResult, bankResetResult] = await Promise.all([
      gamesQuery().range(0, 999),
      supabase.from("picks").select("id,game_id,user_id,week,pick_type,status,result,underdog_win_value,confidence_points").eq("group_id", context.group.id).eq("season_year", context.seasonYear).eq("status", "locked").order("id").range(0, 999),
      supabase.from("bank_entries").select("*, profile:profiles(display_name)").eq("group_id", context.group.id).eq("season_year", context.seasonYear).order("week", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("side_bets").select("*, game:games(*), creator:profiles!side_bets_creator_id_fkey(id,display_name), accepted_by_profile:profiles!side_bets_accepted_by_fkey(id,display_name), targets:side_bet_targets(*, recipient:profiles!side_bet_targets_recipient_id_fkey(id,display_name))").eq("group_id", context.group.id).eq("season_year", context.seasonYear).order("created_at", { ascending: false }).order("id").range(0, 999),
      supabase.from("group_season_money").select("winner_take_all_amount,updated_by,updated_at,submitted_at").eq("group_id", context.group.id).eq("season_year", context.seasonYear).maybeSingle(),
      supabase.from("side_bet_dismissals").select("side_bet_id").eq("group_id", context.group.id).eq("user_id", auth.profile.id),
      supabase.from("bank_resets").select("user_id,week,opening_balance,note,settlement_week,settlement_amount").eq("group_id", context.group.id).eq("season_year", context.seasonYear)
    ]);
    for (const result of [gamesResult, lockedResult, bankResult, sideBetResult, seasonMoneyResult, sideBetDismissalResult, bankResetResult]) if (result.error) throw new Error(result.error.message);

    // Supabase limits a REST query to 1,000 rows. Without paging, older settled
    // bets disappear from both the bank history and running balance.
    const allSideBets = [...(sideBetResult.data || [])];
    for (let offset = 1000; allSideBets.length === offset; offset += 1000) {
      const { data: page, error: pageError } = await supabase.from("side_bets")
        .select("*, game:games(*), creator:profiles!side_bets_creator_id_fkey(id,display_name), accepted_by_profile:profiles!side_bets_accepted_by_fkey(id,display_name), targets:side_bet_targets(*, recipient:profiles!side_bet_targets_recipient_id_fkey(id,display_name))")
        .eq("group_id", context.group.id)
        .eq("season_year", context.seasonYear)
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + 999);
      if (pageError) throw new Error(pageError.message);
      allSideBets.push(...(page || []));
      if ((page || []).length < 1000) break;
    }

    const allGameRows = [...(gamesResult.data || [])];
    for (let offset = 1000; allGameRows.length === offset; offset += 1000) {
      const page = await gamesQuery().range(offset, offset + 999);
      if (page.error) throw new Error(page.error.message);
      allGameRows.push(...(page.data || []));
    }
    const lockedRows = [...(lockedResult.data || [])];
    for (let offset = 1000; lockedRows.length === offset; offset += 1000) {
      const page = await supabase.from("picks").select("id,game_id,user_id,week,pick_type,status,result,underdog_win_value,confidence_points")
        .eq("group_id", context.group.id).eq("season_year", context.seasonYear).eq("status", "locked").order("id").range(offset, offset + 999);
      if (page.error) throw new Error(page.error.message);
      lockedRows.push(...(page.data || []));
    }
    // A previous import can leave non-D-I games in storage. Recheck them at read
    // time without deleting historical picks; a directory outage fails closed for CBB.
    const divisionOneIds = basketball && allGameRows.some((game: any) => game.league === "CBB")
      ? await fetchEspnDivisionOneTeamIds().catch((error) => {
          console.warn("[app-data] Could not verify CBB Division I teams.", error);
          return new Set<string>();
        })
      : null;
    const referencedGameIds = new Set<string>([
      ...lockedRows.map((pick: any) => String(pick.game_id || "")),
      ...allSideBets.map((bet: any) => String(bet.game_id || ""))
    ]);
    function canonicalizeGames(rows: any[], basketball: boolean, divisionOneIds: Set<string> | null) {
    const normalizedGames = rows
      .filter((game: any) => isEligibleSideBetSeasonGame(game) && isGameAllowedForSideBets(context, game)
        && (game.league !== "CBB" || (divisionOneIds !== null && isDivisionOneStoredMatchup(game, divisionOneIds))))
      .map((game: any) => {
        const lockTime = (basketball ? basketballPickLockTime(game.commence_time) : getGroupGameLockTime(context, game.commence_time)).toISOString();
        return {
          ...game,
          home_logo_url: normalizeEspnLogoUrl(game.home_logo_url),
          away_logo_url: normalizeEspnLogoUrl(game.away_logo_url),
          lock_time: lockTime,
          is_locked: now >= new Date(lockTime)
        };
      });
    const unique = new Map<string, any>();
    for (const game of normalizedGames) {
      const key = [game.league, basketball ? game.commence_time : game.week, (basketball ? game.away_team : footballTeamIdentity(game.away_team)), (basketball ? game.home_team : footballTeamIdentity(game.home_team))]
        .map((value) => String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, " "))
        .join(":");
      const prior = unique.get(key);
      if (!prior) {
        unique.set(key, game);
        continue;
      }

      const gameHasSpread = hasValidGameLine(game);
      const priorHasSpread = hasValidGameLine(prior);
      const gameIsFinal = game.final_away_score != null && game.final_home_score != null;
      const priorIsFinal = prior.final_away_score != null && prior.final_home_score != null;
      const gameUpdatedAt = new Date(game.updated_at || 0).getTime();
      const priorUpdatedAt = new Date(prior.updated_at || 0).getTime();

      // A spread-bearing row is the canonical Pick Board identity because picks,
      // side bets and odds snapshots are attached to that row. ESPN schedule
      // refreshes historically created a second event-id row with scores but no
      // spread; preferring the newer final row made completed games lose their line.
      const line = selectGameLine(prior, game);
      const scores = selectGameFinal(prior, game);
      const referenced = referencedGameIds.has(game.id) !== referencedGameIds.has(prior.id)
        ? (referencedGameIds.has(game.id) ? game : prior)
        : null;
      const preferred = referenced || line || (gameHasSpread !== priorHasSpread
        ? (gameHasSpread ? game : prior)
        : gameIsFinal !== priorIsFinal
          ? (gameIsFinal ? game : prior)
          : gameUpdatedAt >= priorUpdatedAt ? game : prior);
      const other = preferred === game ? prior : game;
      const newest = gameUpdatedAt >= priorUpdatedAt ? game : prior;

      unique.set(key, {
        ...preferred,
        source_game_ids: Array.from(new Set([...(preferred.source_game_ids || [preferred.id]), ...(other.source_game_ids || [other.id])])),
        espn_event_id: preferred.espn_event_id || other.espn_event_id || null,
        home_logo_url: preferred.home_logo_url || other.home_logo_url || null,
        away_logo_url: preferred.away_logo_url || other.away_logo_url || null,
        home_rank: preferred.home_rank ?? other.home_rank ?? null,
        away_rank: preferred.away_rank ?? other.away_rank ?? null,
        final_home_score: scores?.final_home_score ?? null,
        final_away_score: scores?.final_away_score ?? null,
        score_source_updated_at: scores?.score_source_updated_at || scores?.updated_at || null,
        current_spread_team: line?.current_spread_team ?? null,
        current_spread: line?.current_spread ?? null,
        current_bookmaker: line?.current_bookmaker ?? null,
        spread_source_updated_at: line?.spread_source_updated_at || line?.updated_at || null,
        live_home_score: newest.live_home_score ?? preferred.live_home_score ?? other.live_home_score ?? null,
        live_away_score: newest.live_away_score ?? preferred.live_away_score ?? other.live_away_score ?? null,
        live_status: newest.live_status ?? preferred.live_status ?? other.live_status ?? null,
        live_state: newest.live_state ?? preferred.live_state ?? other.live_state ?? null,
        live_completed: Boolean(newest.live_completed || preferred.live_completed || other.live_completed),
        live_possession_team: newest.live_possession_team ?? preferred.live_possession_team ?? other.live_possession_team ?? null,
        live_situation: newest.live_situation ?? preferred.live_situation ?? other.live_situation ?? null,
        live_red_zone: Boolean(newest.live_red_zone ?? preferred.live_red_zone ?? other.live_red_zone),
        live_down: newest.live_down ?? preferred.live_down ?? other.live_down ?? null,
        live_distance: newest.live_distance ?? preferred.live_distance ?? other.live_distance ?? null,
        live_yards_to_goal: newest.live_yards_to_goal ?? preferred.live_yards_to_goal ?? other.live_yards_to_goal ?? null,
        live_home_timeouts: newest.live_home_timeouts ?? preferred.live_home_timeouts ?? other.live_home_timeouts ?? null,
        live_away_timeouts: newest.live_away_timeouts ?? preferred.live_away_timeouts ?? other.live_away_timeouts ?? null,
        updated_at: newest.updated_at || preferred.updated_at
      });
    }
    return Array.from(unique.values()).sort((a, b) => new Date(a.commence_time).getTime() - new Date(b.commence_time).getTime());
    }
    const allGames = canonicalizeGames(allGameRows, basketball, divisionOneIds);
    const standingsWeeks = basketball
      ? Array.from({ length: basketballFinalWeek(context.rules) }, (_, index) => index + 1)
      : Array.from(new Set(allGames.map((game) => Number(game.week)))).sort((a, b) => a - b);
    const openedWeeks = standingsWeeks.filter((candidateWeek) => {
      const candidateGames = allGames.filter((game) => Number(game.week) === candidateWeek);
      const openTime = getGroupPickWeekOpenTime(context, candidateWeek, candidateGames.map((game) => game.commence_time));
      return !openTime || openTime <= now;
    });
    const defaultWeek = basketball ? Math.min(basketballWeek(now, context.rules), basketballFinalWeek(context.rules)) : openedWeeks[openedWeeks.length - 1] ?? standingsWeeks[0] ?? 0;
    const week = requestedWeek != null ? Number(requestedWeek) : defaultWeek;
    const games = allGames.filter((game) => Number(game.week) === week);
    // Do not put basketball into football pick data, standings, lock calculations, or week selection.
    let sideBetGames: any[] = [];
    if (context.group.slug === "shaw-family" && sideBetSettings.enabled && Number.isInteger(week) && week >= 0) {
      try {
        const { start, end } = shawSideBetWeekBounds(context.seasonYear, week, context.group.timezone);
        const extraRows: any[] = [];
        for (let offset = 0; ; offset += 1000) {
          const page = await supabase.from("games").select("*").in("league", ["CBB", "NBA"])
            .gte("commence_time", start).lt("commence_time", end)
            .order("commence_time", { ascending: true }).order("id").range(offset, offset + 999);
          if (page.error) throw new Error(page.error.message);
          extraRows.push(...(page.data || []));
          if ((page.data || []).length < 1000) break;
        }
        const ids = extraRows.some(game => game.league === "CBB")
          ? await fetchEspnDivisionOneTeamIds().catch(() => new Set<string>()) : null;
        sideBetGames = canonicalizeGames(extraRows, true, ids);
      } catch (error) {
        console.warn("[app-data] Shaw basketball side-bet slate unavailable.", error);
      }
    }
    const gameById = new Map(allGames.map((game) => [game.id, game]));
    const weekOpen = getGroupPickWeekOpenTime(context, week, games.map((game) => game.commence_time));

    const [picksResult, weekMoneyResult] = await Promise.all([
      supabase.from("picks").select("*, game:games(*), profile:profiles(id,username,display_name,is_admin)").eq("group_id", context.group.id).eq("season_year", context.seasonYear).eq("week", week),
      supabase.from("group_week_money").select("winner_take_all_amount,updated_by,updated_at,submitted_at").eq("group_id", context.group.id).eq("season_year", context.seasonYear).eq("week", week).maybeSingle()
    ]);
    if (picksResult.error) throw new Error(picksResult.error.message);
    if (weekMoneyResult.error) throw new Error(weekMoneyResult.error.message);

    const expiredIds = allSideBets
      .filter((bet: any) => {
        if (bet.status !== "open" || !bet.game) return false;
        if (bet.offer_phase === "live") {
          return Boolean(
            bet.game.live_completed ||
            (bet.game.final_home_score != null && bet.game.final_away_score != null)
          );
        }
        return new Date(bet.game.commence_time) <= now;
      })
      .map((bet: any) => bet.id);
    if (expiredIds.length) {
      await Promise.all([
        supabase.from("side_bets").update({ status: "expired", updated_at: nowIso }).eq("group_id", context.group.id).in("id", expiredIds).eq("status", "open"),
        supabase.from("side_bet_targets").update({ response: "closed", responded_at: nowIso }).in("side_bet_id", expiredIds).eq("response", "pending")
      ]);
      const expired = new Set(expiredIds);
      for (const bet of allSideBets) if (expired.has(bet.id)) bet.status = "expired";
    }

    const historicalFootball = context.group.slug === "friends" && context.seasonYear === 2026;
    const historicalMember = historicalFootball ? await supabase.from("profiles").select("id,username,display_name,is_admin").eq("id","2840fdcb-d457-4533-97e0-d917b0c03bc9").maybeSingle() : null;
    if (historicalMember?.error) throw new Error(historicalMember.error.message);
    const historicalProfiles = historicalMember?.data && !context.members.some(p => p.id === historicalMember.data?.id) ? [...context.members, historicalMember.data] : context.members;
    const profiles = historicalFootball && week <= 14 ? historicalProfiles : context.members;
    const bankProfiles = context.members;
    const lockedByWeek = new Map<number, any[]>();
    for (const pick of lockedRows) {
      const pickWeek = Number(pick.week);
      const rows = lockedByWeek.get(pickWeek);
      if (rows) rows.push(pick);
      else lockedByWeek.set(pickWeek, [pick]);
    }
    const weeklyStandingsByWeek = Object.fromEntries(
      standingsWeeks.map((standingWeek) => [String(standingWeek), computeGroupStandings(historicalFootball && standingWeek <= 14 ? historicalProfiles : context.members, lockedByWeek.get(standingWeek) || [], context.rules)])
    );
    const standings = computeGroupStandings(context.members, lockedRows as any, context.rules);
    const visiblePicks = (picksResult.data || []).map((pick: any) => ({ ...pick, game: gameById.get(pick.game_id) || pick.game }));
    const dismissedSideBetIds = new Set((sideBetDismissalResult.data || []).map((row: any) => row.side_bet_id));
    const sideBets = allSideBets.filter((bet: any) =>
      Number(bet.week) === week &&
      !dismissedSideBetIds.has(bet.id) &&
      (bet.creator_id === auth.profile.id || bet.accepted_by === auth.profile.id || bet.targets?.some((target: any) => target.recipient_id === auth.profile.id))
    );
    const sideBetLedger = allSideBets.filter((bet: any) =>
      Number(bet.week) === week && (bet.status === "accepted" || bet.status === "settled")
    );
    const rawSideBetSlotCounts = sideBetSlotCounts(allSideBets.filter((bet: any) => Number(bet.week) === week), profiles.map((profile) => profile.id));
    const sideBetSlotCountsByPlayer = Number.isFinite(sideBetSettings.maxPerWeek)
      ? rawSideBetSlotCounts
      : Object.fromEntries(profiles.map((profile) => [profile.id, 0]));
    const sideBetBankTotals = Object.fromEntries(profiles.map((profile) => [profile.id, 0]));
    const sideBetWeekTotals = Object.fromEntries(profiles.map((profile) => [profile.id, 0]));
    for (const bet of allSideBets) {
      if (bet.status !== "settled" || bet.result === "push" || !bet.accepted_by || !bet.winner_id) continue;
      const loserId = bet.winner_id === bet.creator_id ? bet.accepted_by : bet.creator_id;
      const transfer = bet.winner_id === bet.creator_id ? sideBetCreatorProfit(bet) : Number(bet.amount);
      sideBetBankTotals[bet.winner_id] = Number(sideBetBankTotals[bet.winner_id] || 0) + transfer;
      sideBetBankTotals[loserId] = Number(sideBetBankTotals[loserId] || 0) - transfer;
      if (Number(bet.week) === week) {
        sideBetWeekTotals[bet.winner_id] = Number(sideBetWeekTotals[bet.winner_id] || 0) + transfer;
        sideBetWeekTotals[loserId] = Number(sideBetWeekTotals[loserId] || 0) - transfer;
      }
    }
    const bankResets = ["friends", "friends-basketball"].includes(context.group.slug) ? (bankResetResult.data || []) : [];
    const bankHistory = buildBankHistory(bankResult.data || [], allSideBets, bankResets, historicalFootball);
    const bankBalances = Object.fromEntries(bankProfiles.map((profile) => {
      const latestReset = bankResets
        .filter((reset: any) => reset.user_id === profile.id)
        .sort((a: any, b: any) => Number(b.week) - Number(a.week))[0];
      const earnedSinceReset = bankHistory
        .filter((historyWeek) => !latestReset || historyWeek.week >= Number(latestReset.week))
        .reduce((sum, historyWeek) => sum + Number(historyWeek.totals[profile.id] || 0), 0);
      const balance = Number(latestReset?.opening_balance || 0) + earnedSinceReset;
      return [profile.id, Math.round(balance * 100) / 100];
    }));
    const bankReserved = ["friends", "friends-basketball"].includes(context.group.slug) ? sideBetReservedFunds(allSideBets) : {};
    const bankAvailable = Object.fromEntries(profiles.map((profile) => [
      profile.id,
      availableSideBetFunds(Number(bankBalances[profile.id] || 0), Number(bankReserved[profile.id] || 0))
    ]));
    const weeklyBank = context.rules?.weeklyBank || {};
    const moneyAdmin = context.group.slug === "other-family"
      ? context.members.find((member) => member.display_name.toLowerCase() === "caleb") || null
      : null;

    return NextResponse.json({
      ok: true,
      currentUser: auth.profile,
      currentGroupRole: context.group.role,
      activeGroup: context.group,
      seasonYear: context.seasonYear,
      groupRules: context.rules,
      sideBetSettings: {
        enabled: sideBetSettings.enabled,
        maxAmount: Number.isFinite(sideBetSettings.maxAmount) ? sideBetSettings.maxAmount : null,
        maxPerWeek: Number.isFinite(sideBetSettings.maxPerWeek) ? sideBetSettings.maxPerWeek : null,
        manualAmount: context.rules?.sideBets?.amountEntry === "free"
      },
      profiles,
      bankProfiles,
      games,
      ...(context.group.slug === "shaw-family" ? { sideBetGames } : {}),
      picks: visiblePicks,
      standings,
      weeklyStandingsByWeek,
      bankSettings: {
        id: 1,
        winner_amount: Number(weeklyBank.lastPaysWinner ?? 20),
        loser_amount: Number(weeklyBank.secondPaysWinner ?? 10)
      },
      groupMoney: {
        weeklyAmount: Number(weekMoneyResult.data?.winner_take_all_amount || 0),
        seasonAmount: Number(seasonMoneyResult.data?.winner_take_all_amount || 0),
        weeklySubmitted: Boolean(weekMoneyResult.data?.submitted_at),
        seasonSubmitted: Boolean(seasonMoneyResult.data?.submitted_at),
        canEdit: Boolean(moneyAdmin && moneyAdmin.id === auth.profile.id),
        managerName: moneyAdmin?.display_name || null
      },
      bankEntries: bankResult.data || [],
      bankHistory,
      bankBalances,
      bankReserved,
      bankAvailable,
      sideBets,
      sideBetLedger,
      sideBetSlotCounts: sideBetSlotCountsByPlayer,
      sideBetBankTotals,
      sideBetWeekTotals,
      week,
      currentWeek: defaultWeek,
      weeklyPayoutMultiplier: basketball ? basketballPayoutMultiplier(week, context.rules) : 1,
      weekRule: getGroupWeekRule(context, week),
      weekOpenTime: weekOpen ? weekOpen.toISOString() : null,
      sideBetWeekOpenTime: basketball ? basketballSideBetWeekOpenTime(week, context.rules, context.group.timezone).toISOString() : weekOpen?.toISOString() || null,
      availableWeeks: standingsWeeks
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
