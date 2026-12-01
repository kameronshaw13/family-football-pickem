"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import HeaderLeaguePicker from "@/components/HeaderLeaguePicker";
import LeagueSwitcher from "@/components/LeagueSwitcher";
import PrimaryBottomNav from "@/components/PrimaryBottomNav";
import {AppChrome} from "@/components/PersistentAppChrome";
import BoardLeagueSection from "@/components/BoardLeagueSection";
import MatchupCardFrame from "@/components/MatchupCardFrame";
import PickCardRow from "@/components/PickCardRow";
import NumericText from "@/components/NumericText";
import { BoardTeamIdentity, LivePeriodText, MatchupLogoPair, ResponsiveTeamName, ResponsiveText, TeamLogo, abbreviatedTeamName, displayTeamName, dt, logoForTeam, matchupSeparator } from "@/components/PickemPresentationShared";
import { isFinalGame } from "@/lib/gameBoardStatus";
import MatchupPreview from "@/components/MatchupPreview";
import GameTracker from "@/components/GameTracker";
import {bowlPotentialPoints} from "@/lib/bowlChallengeScoring";
import {getClientSessionToken} from "@/lib/clientSession";
import {ruleSections} from "@/lib/rulePresentation";
import type {Game} from "@/lib/types";
import type {LeagueTab} from "@/lib/leagueNavigation";
import type {LeagueMembership} from "@/lib/leagueAccess";

type Phase="conference"|"bowl"|"cfp";
type BowlGame=Game&{bowl:{phase:Phase;label:string|null;away_spread:number|null;total:number|null}};
type BowlPick={id:string;profile_id:string;game_id:string;market:"spread"|"moneyline"|"total";
 side:"away"|"home"|"over"|"under";selected_line:number;spread_at_pick:number;potential_points:number;
 result:string;earned_points:number;graded_at:string|null};
type Board={profileId:string;league:string;games:BowlGame[];picks:BowlPick[];
 standings:Array<{id:string;name:string;rank:number;total:number;tiebreak:number|null;predictedTotal:number|null}>;myTiebreak:number|null};
type Tab="picks"|"card"|"standings"|"settings";
type Choice = Pick<BowlPick, "market" | "side" | "selected_line" | "spread_at_pick" | "potential_points"> & { label: string };
const TIPOFF = new Intl.DateTimeFormat("en-US", {
 timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
});
const TABS:Tab[]=["picks","card","standings","settings"];
const PHASES = [
 { id: "conference", name: "Conference Championships", tag: "CFB" },
 { id: "bowl", name: "Bowl Games", tag: "CFB" },
 { id: "cfp", name: "College Football Playoff · 2× Points", tag: "CFP" },
] as const;
const PHASE_FILTER = [
 { id: "all", name: "All Games" },
 { id: "bowl", name: "Bowl Games" },
 { id: "conference", name: "Conference Championships" },
 { id: "cfp", name: "Playoff Games" },
] as const;
function formatLine(n:number){return n>0?"+"+n:String(n);}
function bowlChoice(game: BowlGame, market: Choice["market"], side: Choice["side"], line: number): Choice {
 const label = market === "spread" ? formatLine(line) : market === "moneyline" ? "ML" : side === "over" ? "Over" : "Under";
 return {
  market, side, label,
  selected_line: market === "moneyline" ? 0 : market === "total" ? Number(game.bowl.total) : line,
  spread_at_pick: line,
  potential_points: bowlPotentialPoints(market, line, game.bowl.phase === "cfp"),
 };
}
function pickLabel(game:BowlGame,pick:BowlPick){
 if(pick.market==="total")return (pick.side==="over"?"Over ":"Under ")+pick.selected_line;
 const team=pick.side==="away"?game.away_team:game.home_team;
 return team+(pick.market==="moneyline"?" ML (spread "+formatLine(pick.spread_at_pick)+")":" "+formatLine(pick.selected_line));
}
function BowlMatchup({ game, pick, saving, onChoice, onPreview }: {
 game: BowlGame;
 pick?: BowlPick;
 saving: boolean;
 onChoice: (choice: Choice) => void;
 onPreview: () => void;
}) {
 const locked = Date.now() >= new Date(game.commence_time).getTime();
 const final = isFinalGame(game);
 const live = game.live_state === "in" && !final;
 const { away_spread: spread, total } = game.bowl;
 const matchup = game.away_team + matchupSeparator(game) + game.home_team;

 function marketCell(choice: Choice, label: string) {
  const chosen = pick?.market === choice.market && pick.side === choice.side;
  return <button type="button" className="bowl-market-cell" aria-label={`${label} for ${choice.potential_points.toFixed(2)} points`}
   aria-pressed={chosen} disabled={locked || saving} onClick={() => onChoice(choice)}>
   <strong><NumericText text={choice.label} /></strong>
   <small><NumericText text={`${choice.potential_points.toFixed(2)} pts`} /></small>
  </button>;
 }

 return <MatchupCardFrame className="bowl-matchup-card">
  <div className="game-head compact-game-head">
   <div className="game-time-group">
    {final ? <span className="game-final-status">Final</span> : live
     ? <span className="game-live-status"><LivePeriodText game={game} /></span>
     : <span className="game-time"><NumericText text={TIPOFF.format(new Date(game.commence_time))} /></span>}
   </div>
   <div className="matchup-preview-actions">
    <button type="button" className="matchup-preview-trigger game-tracker-trigger" onClick={onPreview}>
     <span>{locked ? "GameTracker" : "Matchup Preview"}</span>
    </button>
   </div>
  </div>
  <div className="stacked-matchup" data-neutral-site={game.neutral_site || undefined} role="group" aria-label={matchup}>
   {(["away", "home"] as const).map(side => {
    const team = game[`${side}_team`];
    const teamSpread = spread == null ? null : side === "away" ? spread : -spread;
    return <div className={`team-row ${side}-row`} key={side}>
     <BoardTeamIdentity game={game} team={team} />
     {teamSpread == null ? <>
      <span className="bowl-market-cell" aria-label="Spread unavailable">—</span>
      <span className="bowl-market-cell" aria-label="Moneyline unavailable">—</span>
     </> : <>
      {marketCell(bowlChoice(game, "spread", side, teamSpread), `${team} spread ${formatLine(teamSpread)}`)}
      {marketCell(bowlChoice(game, "moneyline", side, teamSpread), `${team} moneyline`)}
     </>}
    </div>;
   })}
  </div>
  {total != null && <div className="bowl-total-row" role="group" aria-label={`Over / Under ${total}`}>
   <span><NumericText text={`Over / Under ${total}`} /></span>
   {marketCell(bowlChoice(game, "total", "over", 0), `Over ${total}`)}
   {marketCell(bowlChoice(game, "total", "under", 0), `Under ${total}`)}
  </div>}

 </MatchupCardFrame>;
}

function BowlCardPick({ game, pick, onChange, onPreview }: {
 game: BowlGame;
 pick: BowlPick;
 onChange: () => void;
 onPreview: () => void;
}) {
 const team = pick.side === "away" ? game.away_team : game.home_team;
 const total = pick.market === "total";
 const locked = Date.now() >= new Date(game.commence_time).getTime();
 const final = isFinalGame(game);
 const matchup = (compact: boolean) => {
  const name = compact ? abbreviatedTeamName : displayTeamName;
  return `${name(game, game.away_team)}${matchupSeparator(game)}${name(game, game.home_team)} · ${final ? "Final" : locked ? "Live" : dt(game.commence_time)}`;
 };
 const market = pick.market === "moneyline" ? "ML" : total ? String(pick.selected_line) : formatLine(pick.selected_line);
 const pending = pick.result === "pending";
 const points = Number(pending ? pick.potential_points : pick.earned_points).toFixed(2);
 const result = { win: "W", loss: "L", push: "P", canceled: "Canceled" }[pick.result];
 return <PickCardRow gameId={game.id}
  logo={total ? <MatchupLogoPair game={game} /> : <TeamLogo url={logoForTeam(game, team)} name={team} />}
  title={total ? <span className="pick-title-team">{pick.side === "over" ? "Over" : "Under"}</span>
   : <ResponsiveTeamName game={game} team={team} className="pick-title-team" />}
  market={<><NumericText text={market} /><span className="confidence-card-chip" aria-label={`${pending ? "Potential" : "Earned"} ${points} points`}>
   <span className="ui-separator-dot" aria-hidden="true">·</span><NumericText text={`${points} pts`} />
  </span></>}
  meta={<ResponsiveText full={matchup(false)} compact={matchup(true)} wrapOnSmall />}
  actions={<>
   {result && <span className={`badge pick-result-${pick.result}`}>{result}</span>}
   {locked ? <button type="button" className="pick-score-bug-button" onClick={onPreview}><span className="pick-score-bug-placeholder">GameTracker</span></button>
    : <button type="button" className="matchup-preview-trigger" onClick={onChange}><span>Change Pick</span></button>}
  </>}
 />;
}

export default function BowlChallengeApp(){
 const router=useRouter(),params=useSearchParams();
 const fromUrl=params.get("view") as Tab|null;
 const [tab,setTab]=useState<Tab>(fromUrl&&TABS.includes(fromUrl)?fromUrl:"picks");
 const [board,setBoard]=useState<Board|null>(null);
 const [saveError,setError]=useState(""),[savingTiebreak,setSavingTiebreak]=useState(false),[filter,setFilter]=useState<Phase|"all">("all");
 const [loadError, setLoadError] = useState("");
 const error = saveError || loadError;
 const [expanded,setExpanded]=useState<string|null>(null);
 const [preview,setPreview]=useState<BowlGame|null>(null);
 const [tiebreak,setTiebreak]=useState("");
 const [pendingPicks, setPendingPicks] = useState<Record<string, BowlPick>>({});
 const savingGames = useRef(new Set<string>());
 const pickRevision = useRef(0);
 const refresh=useCallback(async()=>{
   const revision = pickRevision.current;
   const token=getClientSessionToken();
   if(!token){router.push("/bowl-challenge/login");return;}
   try{
    const res=await fetch("/api/bowl-challenge",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    const payload=await res.json();
    if(!res.ok)throw Error(payload.error||"Unable to load Bowl Challenge.");
    if (revision !== pickRevision.current) return;
    setLoadError("");
    setBoard(payload);setTiebreak(value=>value||String(payload.myTiebreak??""));
   }catch(e){if (revision === pickRevision.current) setLoadError(e instanceof Error?e.message:"Unable to load Bowl Challenge.");}
 },[router]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const interval=window.setInterval(()=>{void refresh();},60000);
  return()=>clearInterval(interval);
 },[refresh]);

 async function post(action: object) {
  const response = await fetch("/api/bowl-challenge", {
   method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + getClientSessionToken() },
   body: JSON.stringify(action),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Save failed");
  return data;
 }

 async function savePick(game: BowlGame, choice: Choice) {
  if (!board || savingGames.current.has(game.id)) return;
  savingGames.current.add(game.id);
  setError("");
  const { market, side, selected_line, spread_at_pick, potential_points } = choice;
  const optimistic: BowlPick = {
   id: myByGame.get(game.id)?.id ?? game.id, game_id: game.id, profile_id: board.profileId,
   market, side, selected_line, spread_at_pick, potential_points, result: "pending", earned_points: 0, graded_at: null,
  };
  setPendingPicks(previous => ({ ...previous, [game.id]: optimistic }));
  try {
   const { pick } = await post({ action: "save", gameId: game.id, market, side }) as { pick?: BowlPick };
   if (!pick) { await refresh(); return; }
   pickRevision.current += 1;
   setBoard(previous => previous && {
    ...previous,
    picks: [...previous.picks.filter(saved => saved.profile_id !== pick.profile_id || saved.game_id !== pick.game_id), pick],
   });
  } catch (e) {
   setError(e instanceof Error ? e.message : "Could not save your pick.");
  } finally {
   savingGames.current.delete(game.id);
   setPendingPicks(previous => {
    const next = { ...previous };
    delete next[game.id];
    return next;
   });
  }
 }

 async function saveTiebreak() {
  setSavingTiebreak(true);
  setError("");
  try {
   await post({ action: "tiebreak", total: Number(tiebreak) });
   await refresh();
  } catch (e) {
   setError(e instanceof Error ? e.message : "Could not save your tiebreaker.");
  } finally {
   setSavingTiebreak(false);
  }
 }
 function selectTab(next:Tab){setTab(next);router.replace("/bowl-challenge?view="+next,{scroll:false});}
 function onLeagueSelect(league:LeagueMembership){if(league.slug!=="bowl-challenge")router.push(league.homePath+"?view="+tab);}
 const myByGame = useMemo(() => {
  const byGame = new Map(board?.picks.filter(pick => pick.profile_id === board.profileId).map(pick => [pick.game_id, pick]));
  for (const pick of Object.values(pendingPicks)) byGame.set(pick.game_id, pick);
  return byGame;
 }, [board, pendingPicks]);
 const games = board?.games ?? [];
 const visiblePhases = PHASES.filter(phase => filter === "all" || filter === phase.id)
  .map(phase => ({ ...phase, games: games.filter(game => game.bowl.phase === phase.id) }))
  .filter(phase => phase.games.length > 0);
 const header=<header className="scoreboard-header bowl-scoreboard-header"><div className="scoreboard-main">
    <HeaderLeaguePicker activeSlug="bowl-challenge" currentTab={tab as LeagueTab} onSelect={onLeagueSelect}/>
    <div className="header-actions"><div className="header-slate">Bowl Challenge</div></div>
  </div></header>;
 const nav=<PrimaryBottomNav activeTab={tab} counts={{}} onSelect={selectTab}/>;
 return <div className="app-shell bowl-app">
   <AppChrome header={header} nav={nav}/>
   <main className={tab === "picks" || tab === "card" ? "container" : "bowl-main"}>
     {(tab === "standings" || tab === "settings") && <div className="bowl-heading"><h1>{tab === "standings" ? "Standings" : "Bowl Challenge"}</h1></div>}
     {tab !== "picks" && error && <div className="error-card" role="alert">{error}</div>}
     {tab !== "picks" && !board && !error && <div className="bowl-empty">Loading postseason games…</div>}
     {tab === "picks" && <section className="panel picks-panel board-view">
      <div className="section-tabs bowl-board-title">
       <h1>Pick Board</h1>
      </div>
      {error && <div className="error-card" role="alert">{error}</div>}
      {!board && !error && <div className="empty-state board-empty-state" role="status">Loading postseason games…</div>}
      {board && <>
       <div className="picks-top-controls board-sticky-controls">
        <div className="board-day-selector bowl-phase-tabs" role="tablist" aria-label="Filter postseason games by round">
         {PHASE_FILTER.map(phase => <button type="button" key={phase.id} role="tab" aria-selected={filter === phase.id}
          className={filter === phase.id ? "active" : ""} onClick={() => setFilter(phase.id)}><span>{phase.name}</span></button>)}
        </div>
       </div>
       <div className="pick-board-content-surface">
        {visiblePhases.length === 0 ? <div className="empty-state board-empty-state bowl-board-empty">
         Games will appear when the official matchups are scheduled.
        </div> : <div className="game-days board-league-days">
         {visiblePhases.map(phase => <BoardLeagueSection key={phase.id} league={phase.tag} label={phase.name}>
           {phase.games.map(game => <BowlMatchup key={game.id} game={game} pick={myByGame.get(game.id)} saving={Boolean(pendingPicks[game.id])}
            onPreview={() => setPreview(game)}
            onChoice={choice => void savePick(game, choice)} />)}
         </BoardLeagueSection>)}
        </div>}
       </div>
      </>}
     </section>}
     {tab === "card" && <section className="panel card-panel">
      <div className="section-tabs bowl-board-title"><h1>My Card</h1></div>
      {board && <div className="pick-section">
       <h3>Picks</h3>
       {myByGame.size === 0 && <p className="muted card-empty-picks">No selections yet. Choose a game on the Pick Board.</p>}
       {games.map(game => {
        const pick = myByGame.get(game.id);
        return pick && <BowlCardPick key={game.id} game={game} pick={pick} onPreview={() => setPreview(game)}
         onChange={() => { setFilter(game.bowl.phase); selectTab("picks"); }} />;
       })}
      </div>}
     </section>}
     {board&&tab==="standings"&&<section className="bowl-section"><h2>Cumulative Standings</h2>
       {board.standings.map(player=><div className="bowl-standing" key={player.id}>
         <button onClick={()=>setExpanded(value=>value===player.id?null:player.id)} aria-expanded={expanded===player.id}>
           <span>{player.rank}. {player.name}</span><b>{player.total.toFixed(2)} pts</b></button>
         {expanded===player.id&&<div className="bowl-standing-history">{board.picks.filter(p=>p.profile_id===player.id).map(p=>{
           const game=games.find(g=>g.id===p.game_id);if(!game)return null;
           return <div key={p.id}><strong>{game.away_team} at {game.home_team}</strong>
             <span>{pickLabel(game,p)} · {p.result} · {Number(p.earned_points).toFixed(2)} pts</span></div>})}
           {board.picks.filter(p=>p.profile_id===player.id).length===0&&<p>No visible picks yet. Picks unlock at kickoff.</p>}
         </div>}</div>)}
       <p className="bowl-footnote">Ties are decided by the closest predicted national championship combined score.</p>
     </section>}
     {board&&tab==="settings"&&<section className="bowl-section"><h2>My Leagues</h2><LeagueSwitcher activeSlug="bowl-challenge" selectedSlug="bowl-challenge" onSelect={onLeagueSelect}/><h2>Rules & Settings</h2>
       {ruleSections("bowl-challenge").map(section=><div className="bowl-rule" key={section.title}><h3>{section.title}</h3>
         {section.items.map(item=><p key={item}>{item}</p>)}</div>)}
       <div className="bowl-rule"><h3>National Championship Tiebreaker</h3><label htmlFor="bowl-tiebreak">Predicted combined final score</label>
         <div className="bowl-tiebreak"><input id="bowl-tiebreak" type="number" min="0" max="250"
           value={tiebreak} onChange={e=>setTiebreak(e.target.value)}/>
           <button disabled={savingTiebreak||tiebreak===""} onClick={()=>void saveTiebreak()}>Save</button></div>
       </div></section>}
   </main>
   {preview&&(Date.now()>=new Date(preview.commence_time).getTime()?
     <GameTracker game={preview} appSlug="friends" onClose={()=>setPreview(null)}/>:
     <MatchupPreview game={preview} onClose={()=>setPreview(null)} modelGroup="friends"/>)}
 </div>;
}
