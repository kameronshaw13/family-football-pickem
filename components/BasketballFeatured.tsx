"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Vote } from "lucide-react";
import { getClientSessionToken } from "@/lib/clientSession";
import { cbbGameMatchesConference, type CbbConferenceMap } from "@/lib/cbbConferences";
import BoardDaySelector from "@/components/BoardDaySelector";
import BoardLeagueSection from "@/components/BoardLeagueSection";
import GameDetailClose from "@/components/GameDetailClose";
import MatchupCardFrame from "@/components/MatchupCardFrame";
import BasketballMatchupPreview from "@/components/BasketballMatchupPreview";
import NumericText from "@/components/NumericText";
import { BoardTeamIdentity, LivePeriodText, matchupSeparator, timeText } from "@/components/PickemPresentationShared";
import { formatOrdinalDate, matchupDateFormatter } from "@/lib/displayDates";
import { gameDayKey, isFinalGame } from "@/lib/gameBoardStatus";
import CbbConferenceSelect from "@/components/CbbConferenceSelect";
import type { Game, Pick as SavedPick } from "@/lib/types";
import { normalizeSpreadForSelectedTeam, spreadText } from "@/lib/spreads";

type Candidate = Game;
const NO_VOTES: string[] = [];

type Ballot = { week: number; closes: string; games: Candidate[]; votes: string[] };
export type FeaturedData = { week: number; ballots: Ballot[]; requiredGames: Game[] };

function matchupDate(iso: string) {
 return formatOrdinalDate(matchupDateFormatter, new Date(iso));
}
const featuredDayFormatter = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Chicago" });
function featuredGameDate(iso: string) {
 const date = new Date(iso);
 if (!Number.isFinite(date.getTime())) return "Date unavailable";
 const day = gameDayKey(iso) === gameDayKey(new Date().toISOString()) ? "Today" : featuredDayFormatter.format(date).replace(/,/g, "");
 return `${day} at ${timeText(iso)}`;
}
function FeaturedGameHeader({ game, onPreview }: { game: Game; onPreview: () => void }) {
 const final = isFinalGame(game);
 const live = !final && (game.live_state === "in" || Date.now() >= Date.parse(game.commence_time));
 return <div className="game-head compact-game-head">
  <div className="game-time-group">{final ? <span className="game-final-status">Final</span> : live ? <span className="game-live-status"><LivePeriodText game={game}/></span> : <span className="game-time"><NumericText text={featuredGameDate(game.commence_time)} /></span>}{game.neutral_site && <span className="game-neutral-site">Neutral</span>}</div>
  <div className="matchup-preview-actions"><button type="button" className="matchup-preview-trigger game-tracker-trigger" onClick={onPreview}><span>{final || live ? "GameTracker" : "Matchup Preview"}</span></button></div>
 </div>;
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

export default function BasketballFeatured({ data, week, picks, games, onPick, onRefresh, onPreview, conferences }: {
 data: FeaturedData | null;
 week: number;
 picks: SavedPick[];
 games: Game[];
 onPick: (game: Game, team: string) => void;
 onRefresh: () => void;
 onPreview: (game: Game) => void;
 conferences?: CbbConferenceMap | null;
}) {
 const [active, setActive] = useState<number | null>(null);
 const [previewGame, setPreviewGame] = useState<Game | null>(null);
 const closePreview = useCallback(() => setPreviewGame(null), []);
 const [drafts, setDrafts] = useState<Record<number, string[]>>({});
 const [conferenceFilter, setConferenceFilter] = useState("ALL");
 const [dayFilter, setDayFilter] = useState("ALL");
 const [search, setSearch] = useState("");
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 const [success, setSuccess] = useState("");
 const dialog = useRef<HTMLDialogElement>(null);
 const ballot = data?.ballots.find(b => b.week === active);
 const openWeek = ballot?.week;
 const selected = ballot ? (drafts[ballot.week] ?? ballot.votes) : NO_VOTES;
 const ballotGames = ballot?.games;
 const candidates = useMemo(() => ballotGames?.filter(game => game.league === "CBB") ?? [], [ballotGames]);
 const days = useMemo(() => [...new Set(candidates.map(game => gameDayKey(game.commence_time)))].sort(), [candidates]);
 const visible = useMemo(() => {
  const searchTerm = search.trim().toLowerCase();
  return candidates.filter(game => {
   if (selected.includes(game.id)) return true;
   if (!cbbGameMatchesConference(game, conferenceFilter, conferences?.teams ?? {})) return false;
   if (dayFilter !== "ALL" && gameDayKey(game.commence_time) !== dayFilter) return false;
   return !searchTerm || `${game.away_team} ${game.home_team}`.toLowerCase().includes(searchTerm);
  }).sort((a, b) => {
   const aVote = selected.indexOf(a.id);
   const bVote = selected.indexOf(b.id);
   if (aVote >= 0 || bVote >= 0) return (aVote < 0 ? Infinity : aVote) - (bVote < 0 ? Infinity : bVote);
   return a.commence_time.localeCompare(b.commence_time) || a.id.localeCompare(b.id);
  });
 }, [candidates, selected, conferenceFilter, dayFilter, search, conferences]);
 useEffect(() => {
  const sheet = dialog.current;
  if (!sheet || openWeek == null || previewGame) return;
  sheet.showModal();
   sheet.querySelector<HTMLElement>("#featured-vote-title")?.focus({ preventScroll: true });
  const original = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => {
   sheet.close();
   document.body.style.overflow = original;
  };
 }, [openWeek, previewGame]);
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
  setActive(next); setConferenceFilter("ALL"); setDayFilter("ALL"); setSearch(""); setError(""); setSuccess("");
 }
 function toggle(id: string){
  if (!ballot) return;
  setDrafts(previous => {
   const current = previous[ballot.week] ?? ballot.votes;
   return { ...previous, [ballot.week]: current.includes(id) ? current.filter(x=>x!==id) : current.length < 2 ? [id, ...current] : current };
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
 const requiredGames = data.requiredGames.map(stored => games.find(g => g.id === stored.id) || stored).filter(game => !isFinalGame(game));
 const showRequired = data.week === week && requiredGames.length > 0;
 return <>
  {data.ballots.map(entry => {
   const count = (drafts[entry.week] ?? entry.votes).length;
   return <button type="button" key={entry.week} className="settings-card settings-row-heading featured-vote-entry" onClick={() => openBallot(entry.week)}>
    <span className="settings-leading-icon"><Vote size={17} aria-hidden="true" /></span>
    <span className="settings-row-copy"><strong>Vote for Week {entry.week} Games of the Week</strong><span>Closes {matchupDate(entry.closes)} CT</span></span>
    <span className="featured-vote-count"><NumericText text={`${count}/2`} /><ChevronRight size={17} aria-hidden="true" /></span>
   </button>;
  })}
  {showRequired && <section className="pick-section picks-panel featured-required-section" aria-label="Required Games of the Week picks">
   <h3>Games of the Week · Required Picks</h3>
   <div className="game-list">
    {requiredGames.map(game => {
     const pick = picks.find(p => p.game_id === game.id);
     const locked = Date.now() >= new Date(game.commence_time).getTime() || pick?.status === "locked";
     return <MatchupCardFrame key={game.id} className="featured-required-game">
      <FeaturedGameHeader game={game} onPreview={() => onPreview(game)} />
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
    <div className="player-profile-head-copy"><h2 id="featured-vote-title" tabIndex={-1}>Week {ballot.week} Games of the Week</h2></div>
   </header>
   <div className="player-profile-content">
    <section className="panel picks-panel board-view featured-vote-board">
     <div className="notice-card week-opening-notice">Voting closes <NumericText text={matchupDate(ballot.closes)} /> CT.</div>
     <div className="picks-top-controls board-sticky-controls">
      <div className="view-select-row board-filter-row">
       <input className="input featured-vote-search" type="search" placeholder="Search teams" aria-label="Search matchup teams"
        value={search} onChange={event => setSearch(event.target.value)} />
       <CbbConferenceSelect value={conferenceFilter} onChange={setConferenceFilter} conferences={conferences} />
      </div>
      <BoardDaySelector days={days} value={dayFilter} today={gameDayKey(new Date().toISOString())} onChange={setDayFilter} includeAll />
     </div>
     <div className="pick-board-content-surface">
      {visible.length === 0 && <div className="empty-state board-empty-state">No eligible games match these filters.</div>}
      {visible.length > 0 && <div className="game-days board-league-days">
       {[{ label: "Selected Games", games: visible.filter(game => selected.includes(game.id)) }, { label: "Potential Games", games: visible.filter(game => !selected.includes(game.id)) }].map(section => <BoardLeagueSection key={section.label} league="CBB" label={section.label}>
        {section.games.length === 0 && <div className="empty-state board-empty-state">{section.label === "Selected Games" ? "No games selected yet." : "No other eligible games."}</div>}
        {section.games.map(game => {
        const checked = selected.includes(game.id);
        return <MatchupCardFrame className="featured-vote-game" key={game.id}>
         <FeaturedGameHeader game={game} onPreview={() => setPreviewGame(game)} />
         <div className="stacked-matchup" data-neutral-site={game.neutral_site || undefined}>
          {(["away", "home"] as const).map(side => <div key={side} className={`team-row ${side}-row`}>
           <BoardTeamIdentity game={game} team={game[`${side}_team`]} />
          </div>)}
         </div>
         <button type="button" disabled={busy || (selected.length >= 2 && !checked)}
          className="featured-vote-trigger" aria-label={`Vote for ${matchupName(game)}`}
          aria-pressed={checked} onClick={() => toggle(game.id)}>
          <span className="featured-vote-circle" aria-hidden="true">{checked ? <Check size={17} /> : <Vote size={15} />}</span>
         </button>
        </MatchupCardFrame>;
       })}
        </BoardLeagueSection>)}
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
  {previewGame && <BasketballMatchupPreview key={previewGame.id} game={previewGame} onClose={closePreview} />}
 </>;
}
