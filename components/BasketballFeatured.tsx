"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ArrowLeft, Check, ChevronRight, Vote, X } from "lucide-react";
import { getClientSessionToken } from "@/lib/clientSession";
import { cbbGameMatchesConference, conferenceAbbreviation, type CbbConferenceMap } from "@/lib/cbbConferences";
import MenuSelect from "@/components/MenuSelect";
import type { Game, Pick as SavedPick } from "@/lib/types";
import { normalizeSpreadForSelectedTeam, spreadText } from "@/lib/spreads";
import styles from "./BasketballFeatured.module.css";

type Candidate = Pick<Game, "id" | "away_team" | "home_team" | "commence_time" | "league" | "away_logo_url" | "home_logo_url" | "away_rank" | "home_rank">;
type Ballot = { week: number; closes: string; games: Candidate[]; votes: string[] };
export type FeaturedData = { week: number; ballots: Ballot[]; requiredGames: Game[] };

const centralDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric" });
const gameTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
const closeTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function gameDay(value: string) {
 const parts = centralDay.formatToParts(new Date(value));
 return [parts.find(p => p.type === "year")?.value, parts.find(p => p.type === "month")?.value, parts.find(p => p.type === "day")?.value].join("-");
}
function dayText(value: string) { return dayLabel.format(new Date(value)).replace(",", ""); }
function Logo({url,name}:{url:string|null|undefined;name:string}){
 return url ? <Image src={url} width={31} height={31} alt="" className={styles.logo} unoptimized/> : <span className={styles.logoFallback} aria-hidden="true">{name.slice(0,1)}</span>;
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
 const ballot = data?.ballots.find(b => b.week === active);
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
 const dayOptions = useMemo(() => [...new Map((ballot?.games || []).map(g => [gameDay(g.commence_time), g.commence_time])).entries()].sort((a,b) => a[0].localeCompare(b[0])), [ballot]);
 const visible = useMemo(() => (ballot?.games || []).filter(g => {
  if (leagueFilter !== "ALL" && g.league !== leagueFilter) return false;
  if (conferenceFilter !== "ALL" && g.league === "CBB" && !cbbGameMatchesConference(g as Game, conferenceFilter, conferences?.teams || {})) return false;
  if (conferenceFilter !== "ALL" && g.league !== "CBB") return false;
  if (rankFilter === "TOP25" && ![g.away_rank,g.home_rank].some(r => r != null && Number(r) >= 1 && Number(r) <= 25)) return false;
  if (dayFilter !== "ALL" && gameDay(g.commence_time) !== dayFilter) return false;
  if (search.trim() && !(g.away_team + " " + g.home_team).toLowerCase().includes(search.trim().toLowerCase())) return false;
  return true;
 }).sort((a,b) => a.commence_time.localeCompare(b.commence_time) || a.id.localeCompare(b.id)), [ballot,leagueFilter,conferenceFilter,rankFilter,dayFilter,search,conferences]);
 useEffect(() => {
  if (active == null) return;
  const listener = (event: KeyboardEvent) => { if (event.key === "Escape") setActive(null); };
  window.addEventListener("keydown", listener);
  const original = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => { window.removeEventListener("keydown", listener); document.body.style.overflow = original; };
 }, [active]);
 useEffect(() => {
  if (ballot && !dayOptions.some(([key]) => key === dayFilter) && dayFilter !== "ALL") setDayFilter("ALL");
 }, [ballot, dayOptions, dayFilter]);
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
   setDrafts(prev => { const next = {...prev}; delete next[ballot.week]; return next; });
   onRefresh();
  } catch(e) { setError(e instanceof Error ? e.message : "Couldn't save your votes."); }
  finally { setBusy(false); }
 }
 if (!data) return null;
 return <div className={styles.root}>
  {data.ballots.map(entry => {
   const count = (drafts[entry.week] ?? entry.votes).length;
   return <button type="button" key={entry.week} className={styles.entry} onClick={() => openBallot(entry.week)}>
    <span className={styles.entryIcon}><Vote size={20} strokeWidth={1.9}/></span>
    <span className={styles.entryCopy}><strong>Vote for Week {entry.week} Games of the Week</strong><small>Choose 2 matchups · Closes {closeTime.format(new Date(entry.closes))} CT</small></span>
    <span className={styles.entryCount}>{count}/2</span><ChevronRight size={18}/>
   </button>;
  })}
  {data.week === week && data.requiredGames.length > 0 && <section className={styles.required}>
   <h3>Games of the Week <span>Required picks · Choose a side</span></h3>
   {data.requiredGames.map(stored => {
    const game = games.find(g => g.id === stored.id) || stored;
    const pick = picks.find(p => p.game_id === game.id);
    const locked = Date.now() >= new Date(game.commence_time).getTime() || pick?.status === "locked";
    return <div key={game.id} className={styles.requiredGame}>
     <div className={styles.requiredTime}>{dayText(game.commence_time)} · {gameTime.format(new Date(game.commence_time))} CT</div>
     {([game.away_team,game.home_team] as const).map((team,i) => <button type="button" key={team} disabled={locked || game.current_spread == null}
      className={styles.requiredTeam + (pick?.selected_team === team ? " " + styles.requiredPicked : "")}
      onClick={() => onPick(game,team)}>
      <Logo url={i===0?game.away_logo_url:game.home_logo_url} name={team}/>
      <strong>{team}</strong>
      <span>{spreadText(normalizeSpreadForSelectedTeam(team,game.current_spread_team,game.current_spread))}</span>
      {pick?.selected_team===team && <Check size={17}/>}
     </button>)}
    </div>;
   })}
  </section>}
  {ballot && <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={`Week ${ballot.week} Games of the Week voting`}>
   <div className={styles.screen}>
    <header className={styles.top}>
     <button type="button" className={styles.back} aria-label="Back to My Card" onClick={() => setActive(null)}><ArrowLeft size={22}/></button>
     <div className={styles.topTitle}><strong>Games of the Week</strong><span>Week {ballot.week} Voting</span></div>
     <button type="button" className={styles.close} aria-label="Close voting" onClick={() => setActive(null)}><X size={20}/></button>
    </header>
    <div className={styles.intro}><strong>Choose your two matchups</strong><span>Voting closes {closeTime.format(new Date(ballot.closes))} CT</span></div>
    <div className={styles.filters}>
     <MenuSelect value={leagueFilter} onChange={value=>{setLeagueFilter(value);if(value==="NBA")setConferenceFilter("ALL");}} ariaLabel="Filter basketball league" sections={[{options:[{value:"ALL",label:"ALL GAMES"},{value:"CBB",label:"CBB"},{value:"NBA",label:"NBA"}]}]} className="compact-select context-select"/>
     <MenuSelect value={conferenceFilter} onChange={setConferenceFilter} ariaLabel="Filter college basketball conference" disabled={leagueFilter==="NBA"} sections={conferenceSections} className="compact-select context-select"/>
     <MenuSelect value={rankFilter} onChange={setRankFilter} ariaLabel="Filter ranked basketball games" sections={[{options:[{value:"ALL",label:"ALL RANKS"},{value:"TOP25",label:"TOP 25"}]}]} className="compact-select context-select"/>
    </div>
    <div className={styles.dayScroll}><button type="button" className={dayFilter==="ALL"?styles.activeDay:undefined} onClick={()=>setDayFilter("ALL")}>All Days</button>{dayOptions.map(([day,time])=><button key={day} type="button" className={dayFilter===day?styles.activeDay:undefined} onClick={()=>setDayFilter(day)}>{dayText(time)}</button>)}</div>
    <div className={styles.searchWrap}><input type="search" placeholder="Search teams" aria-label="Search matchup teams" value={search} onChange={e=>setSearch(e.target.value)}/></div>
    <div className={styles.matchups}>
     <div className={styles.resultCount}>{visible.length} MATCHUPS · {selected.length} OF 2 SELECTED</div>
     {visible.length === 0 && <p className={styles.empty}>No eligible games match these filters.</p>}
     {visible.map(game=>{
      const checked = selected.includes(game.id);
      const unavailable = selected.length >= 2 && !checked;
      return <button type="button" key={game.id} disabled={unavailable || busy} className={styles.matchup + (checked?" "+styles.chosen:"")}
       aria-pressed={checked} onClick={()=>toggle(game.id)}>
       <div className={styles.matchupTime}>{dayText(game.commence_time)} · {gameTime.format(new Date(game.commence_time))} CT <span>{game.league}</span></div>
       <div className={styles.matchupBody}>
        <div className={styles.teams}>
         <div className={styles.team}><Logo url={game.away_logo_url} name={game.away_team}/><span>{game.away_rank && Number(game.away_rank)<=25?<em>{game.away_rank} </em>:null}{game.away_team}</span></div>
         <div className={styles.at}>at</div>
         <div className={styles.team}><Logo url={game.home_logo_url} name={game.home_team}/><span>{game.home_rank && Number(game.home_rank)<=25?<em>{game.home_rank} </em>:null}{game.home_team}</span></div>
        </div>
        <span className={styles.voteMark}>{checked?<Check size={19}/>:null}</span>
       </div>
      </button>;
     })}
    </div>
    <footer className={styles.footer}>
     {error && <p className={styles.error} role="alert">{error}</p>}
     {success && <p className={styles.success} role="status">{success}</p>}
     <div className={styles.footerRow}><span><b>{selected.length}/2</b> matchups selected</span><button type="button" onClick={()=>void submit()} disabled={selected.length!==2 || busy}>{busy?"Saving…":"Save Votes"}</button></div>
    </footer>
   </div>
  </div>}
 </div>;
}
