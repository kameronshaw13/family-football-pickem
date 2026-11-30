"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Vote } from "lucide-react";
import { getClientSessionToken } from "@/lib/clientSession";
import { cbbGameMatchesConference, conferenceAbbreviation, type CbbConferenceMap } from "@/lib/cbbConferences";
import BoardDaySelector from "@/components/BoardDaySelector";
import GameDetailClose from "@/components/GameDetailClose";
import MatchupCardFrame from "@/components/MatchupCardFrame";
import NumericText from "@/components/NumericText";
import { BoardTeamIdentity, matchupSeparator, timeText } from "@/components/PickemPresentationShared";
import { gameDayKey } from "@/lib/gameBoardStatus";
import MenuSelect from "@/components/MenuSelect";
import type { Game, Pick as SavedPick } from "@/lib/types";
import { normalizeSpreadForSelectedTeam, spreadText } from "@/lib/spreads";

type Candidate = Pick<Game, "id" | "away_team" | "home_team" | "commence_time" | "league" | "away_logo_url" | "home_logo_url" | "away_rank" | "home_rank" | "neutral_site">;
type Ballot = { week: number; closes: string; games: Candidate[]; votes: string[] };
export type FeaturedData = { week: number; ballots: Ballot[]; requiredGames: Game[] };

const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric" });
const closeTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function tipoff(iso: string) {
 return `${dayLabel.format(new Date(iso)).replace(",", "")} · ${timeText(iso)} CT`;
}
function matchupName(game: Candidate) {
 return game.away_team + matchupSeparator(game) + game.home_team;
}

export async function loadFeatured(): Promise<FeaturedData> {
 const response = await fetch("/api/basketball-featured", { headers: { Authorization: "Bearer " + getClientSessionToken() }, cache: "no-store" });
 const data = await response.json();
 if (!response.ok) throw Error(data.error || "Could not load Games of the Week voting.");
 return data;
}

export default function BasketballFeatured({ data, week, picks, games, onPick, onRefresh, conferences }: {
 data: FeaturedData | null;
 week: number;
 picks: SavedPick[];
 games: Game[];
 onPick: (game: Game, team: string) => void;
 onRefresh: () => void;
 conferences?: CbbConferenceMap | null;
}) {
 const [active, setActive] = useState<number | null>(null);
 const [drafts, setDrafts] = useState<Record<number, string[]>>({});
 const [leagueFilter, setLeagueFilter] = useState("ALL");
 const [conferenceFilter, setConferenceFilter] = useState("ALL");
 const [rankFilter, setRankFilter] = useState("ALL");
 const [dayFilter, setDayFilter] = useState("ALL");
 const [search, setSearch] = useState("");
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 const [success, setSuccess] = useState("");
 const dialog = useRef<HTMLDialogElement>(null);
 const ballot = data?.ballots.find(b => b.week === active);
 const openWeek = ballot?.week;
 const selected = ballot ? (drafts[ballot.week] ?? ballot.votes) : [];
 const conferenceSections = useMemo(() => [
  { options: [{ value: "ALL", label: "ALL CONF." }] },
  { label: "CONFERENCE GROUPS", options: [
   { value: "POWER", label: "Power 5" }, { value: "MID", label: "Mid-major" }, { value: "LOW", label: "Other" }
  ] },
  ...(["POWER","MID","LOW"] as const).map(tier => ({
   label: tier === "POWER" ? "Power 5" : tier === "MID" ? "Mid-major" : "Other Conferences",
   options: (conferences?.conferences || []).filter(c => c.category === tier).map(c => ({ value: c.value, label: conferenceAbbreviation(c.label) }))
  }))
 ], [conferences]);
 const days = useMemo(() => [...new Set(ballot?.games.map(g => gameDayKey(g.commence_time)))].sort(), [ballot]);
 const visible = useMemo(() => (ballot?.games || []).filter(g => {
  if (leagueFilter !== "ALL" && g.league !== leagueFilter) return false;
  if (conferenceFilter !== "ALL" && g.league === "CBB" && !cbbGameMatchesConference(g as Game, conferenceFilter, conferences?.teams || {})) return false;
  if (conferenceFilter !== "ALL" && g.league !== "CBB") return false;
  if (rankFilter === "TOP25" && ![g.away_rank,g.home_rank].some(r => r != null && Number(r) >= 1 && Number(r) <= 25)) return false;
  if (dayFilter !== "ALL" && gameDayKey(g.commence_time) !== dayFilter) return false;
  if (search.trim() && !(g.away_team + " " + g.home_team).toLowerCase().includes(search.trim().toLowerCase())) return false;
  return true;
 }).sort((a,b) => a.commence_time.localeCompare(b.commence_time) || a.id.localeCompare(b.id)), [ballot,leagueFilter,conferenceFilter,rankFilter,dayFilter,search,conferences]);
 useEffect(() => {
  const sheet = dialog.current;
  if (!sheet || openWeek == null) return;
  sheet.showModal();
  const original = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => {
   sheet.close();
   document.body.style.overflow = original;
  };
 }, [openWeek]);
 useEffect(() => {
  if (ballot && dayFilter !== "ALL" && !days.includes(dayFilter)) setDayFilter("ALL");
 }, [ballot, days, dayFilter]);
 useEffect(() => {
  if (!ballot) return;
  setDrafts(current => {
   const draft = current[ballot.week];
   if (!draft || draft.length !== ballot.votes.length || !draft.every(id => ballot.votes.includes(id))) return current;
   const next = { ...current };
   delete next[ballot.week];
   return next;
  });
 }, [ballot]);
 function openBallot(next: number){
  setActive(next); setLeagueFilter("ALL"); setConferenceFilter("ALL"); setRankFilter("ALL"); setDayFilter("ALL"); setSearch(""); setError(""); setSuccess("");
 }
 function toggle(id: string){
  if (!ballot) return;
  setDrafts(previous => {
   const current = previous[ballot.week] ?? ballot.votes;
   return { ...previous, [ballot.week]: current.includes(id) ? current.filter(x=>x!==id) : current.length < 2 ? [...current,id] : current };
  });
  setSuccess("");
 }
 async function submit(){
  if (!ballot || selected.length !== 2) { setError("Select two matchups before saving."); return; }
  setBusy(true); setError("");
  try {
   const response = await fetch("/api/basketball-featured", {
    method:"POST",
    headers:{ Authorization: "Bearer " + getClientSessionToken(), "Content-Type":"application/json" },
    body:JSON.stringify({ week: ballot.week, gameIds:selected })
   });
   const payload = await response.json();
   if (!response.ok) throw Error(payload.error || "Couldn't save your votes.");
   setSuccess("Your two votes have been saved.");
   onRefresh();
  } catch(e) { setError(e instanceof Error ? e.message : "Couldn't save your votes."); }
  finally { setBusy(false); }
 }
 if (!data) return null;
 return <>
  {data.ballots.map(entry => {
   const count = (drafts[entry.week] ?? entry.votes).length;
   return <button type="button" key={entry.week} className="settings-card settings-row-heading featured-vote-entry" onClick={() => openBallot(entry.week)}>
    <span className="settings-leading-icon"><Vote size={17} aria-hidden="true" /></span>
    <span className="settings-row-copy"><strong>Vote for Week {entry.week} Games of the Week</strong><span>Closes {closeTime.format(new Date(entry.closes))} CT</span></span>
    <span className="featured-vote-count"><NumericText text={`${count}/2`} /><ChevronRight size={17} aria-hidden="true" /></span>
   </button>;
  })}
  {data.week === week && data.requiredGames.length > 0 && <section className="pick-section picks-panel" aria-label="Required Games of the Week picks">
   <h3>Games of the Week · Required Picks</h3>
   <div className="game-list">
    {data.requiredGames.map(stored => {
     const game = games.find(g => g.id === stored.id) || stored;
     const pick = picks.find(p => p.game_id === game.id);
     const locked = Date.now() >= new Date(game.commence_time).getTime() || pick?.status === "locked";
     return <MatchupCardFrame key={game.id}>
      <div className="game-head compact-game-head"><span className="game-time"><NumericText text={tipoff(game.commence_time)} /></span></div>
      <div className="stacked-matchup" data-neutral-site={game.neutral_site || undefined} role="group" aria-label={matchupName(game)}>
       {(["away", "home"] as const).map(side => {
        const team = game[`${side}_team`];
        const chosen = pick?.selected_team === team;
        const disabled = locked || game.current_spread == null;
        return <button type="button" key={side} disabled={disabled} aria-pressed={chosen}
         className={`team-row ${side}-row${chosen ? " picked-side" : ""}${disabled ? "" : " selectable"}`}
         onClick={() => onPick(game, team)}>
         <BoardTeamIdentity game={game} team={team} />
         <span className="team-spread"><NumericText text={spreadText(normalizeSpreadForSelectedTeam(team, game.current_spread_team, game.current_spread))} /></span>
        </button>;
       })}
      </div>
     </MatchupCardFrame>;
    })}
   </div>
  </section>}
  {ballot && <dialog ref={dialog} className="player-profile-sheet featured-vote-dialog" aria-labelledby="featured-vote-title"
   onCancel={event => { event.preventDefault(); setActive(null); }}>
   <header className="player-profile-head">
    <GameDetailClose onClose={() => setActive(null)} label="Close voting" />
    <div className="player-profile-head-copy"><h2 id="featured-vote-title">Week {ballot.week} Games of the Week</h2></div>
   </header>
   <div className="player-profile-content">
    <section className="panel picks-panel board-view featured-vote-board">
     <div className="notice-card week-opening-notice">Voting closes <NumericText text={closeTime.format(new Date(ballot.closes))} /> CT.</div>
     <div className="picks-top-controls board-sticky-controls">
      <div className="view-select-row board-filter-row">
       <MenuSelect value={leagueFilter} onChange={value => { setLeagueFilter(value); if (value === "NBA") setConferenceFilter("ALL"); }} ariaLabel="Filter basketball league" sections={[{ options: [{ value: "ALL", label: "All Sports" }, { value: "CBB", label: "CBB" }, { value: "NBA", label: "NBA" }] }]} className="compact-select status-select" />
       <MenuSelect value={conferenceFilter} onChange={setConferenceFilter} ariaLabel="Filter college basketball conference" disabled={leagueFilter === "NBA"} sections={conferenceSections} className="compact-select league-select" />
       <MenuSelect value={rankFilter} onChange={setRankFilter} ariaLabel="Filter ranked basketball games" sections={[{ options: [{ value: "ALL", label: "All Ranks" }, { value: "TOP25", label: "Top 25" }] }]} className="compact-select context-select" />
      </div>
      <BoardDaySelector days={days} value={dayFilter} today={gameDayKey(new Date().toISOString())} onChange={setDayFilter} includeAll />
      <div className="featured-vote-search">
       <input className="input" type="search" placeholder="Search teams" aria-label="Search matchup teams" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
     </div>
     <div className="pick-board-content-surface">
      {visible.length === 0 && <div className="empty-state board-empty-state">No eligible games match these filters.</div>}
      {visible.length > 0 && <div className="game-list">
       {visible.map(game => {
        const checked = selected.includes(game.id);
        return <MatchupCardFrame className="featured-vote-game" key={game.id}>
         <div className="game-head compact-game-head">
          <span className="game-time"><NumericText text={tipoff(game.commence_time)} /> · {game.league}</span>
          <button type="button" disabled={busy || (selected.length >= 2 && !checked)}
           className="matchup-preview-trigger featured-vote-trigger" aria-label={`Vote for ${matchupName(game)}`}
           aria-pressed={checked} onClick={() => toggle(game.id)}>
           <span>{checked && <Check size={15} aria-hidden="true" />}{checked ? "Selected" : "Vote"}</span>
          </button>
         </div>
         <div className="stacked-matchup" data-neutral-site={game.neutral_site || undefined}>
          {(["away", "home"] as const).map(side => <div key={side} className={`team-row ${side}-row${checked ? " picked-side" : ""}`}>
           <BoardTeamIdentity game={game} team={game[`${side}_team`]} />
          </div>)}
         </div>
        </MatchupCardFrame>;
       })}
      </div>}
     </div>
    </section>
   </div>
   <footer className="featured-vote-footer">
    {error && <div className="error-card" role="alert">{error}</div>}
    {success && <div className="notice-card" role="status">{success}</div>}
    <div className="featured-vote-actions">
     <span role="status"><NumericText text={`${selected.length}/2`} /> selected</span>
     <button className="btn accent" type="button" onClick={() => void submit()} disabled={selected.length !== 2 || busy}>{busy ? "Saving…" : "Save Votes"}</button>
    </div>
   </footer>
  </dialog>}
 </>;
}
