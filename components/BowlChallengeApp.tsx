"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import HeaderLeaguePicker from "@/components/HeaderLeaguePicker";
import LeagueSwitcher from "@/components/LeagueSwitcher";
import PrimaryBottomNav from "@/components/PrimaryBottomNav";
import {AppChrome} from "@/components/PersistentAppChrome";
import BoardLeagueSection from "@/components/BoardLeagueSection";
import MatchupCardFrame from "@/components/MatchupCardFrame";
import MenuSelect from "@/components/MenuSelect";
import NumericText from "@/components/NumericText";
import { BoardTeamIdentity, LivePeriodText, matchupSeparator } from "@/components/PickemPresentationShared";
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
type Choice = { market: BowlPick["market"]; side: BowlPick["side"]; label: string; points: number };
const TIPOFF = new Intl.DateTimeFormat("en-US", {
 timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
});
const TABS:Tab[]=["picks","card","standings","settings"];
const PHASES = [
 { id: "conference", name: "Conference Championships", short: "Championships", tag: "CFB" },
 { id: "bowl", name: "Bowl Games", short: "Bowl Games", tag: "CFB" },
 { id: "cfp", name: "College Football Playoff · 2× Points", short: "Playoff", tag: "CFP" },
] as const;
const PHASE_FILTER = [{ options: [
 { value: "all", label: "All Games" },
 ...PHASES.map(phase => ({ value: phase.id, label: phase.name, selectedLabel: phase.short })),
] }];
function formatLine(n:number){return n>0?"+"+n:String(n);}
function bowlChoice(game: BowlGame, market: Choice["market"], side: Choice["side"], line: number) {
 const label = market === "spread" ? formatLine(line) : market === "moneyline" ? "ML" : side === "over" ? "Over" : "Under";
 return { market, side, label, points: bowlPotentialPoints(market, line, game.bowl.phase === "cfp") };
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
  return <button type="button" className="bowl-market-cell" aria-label={`${label} for ${choice.points.toFixed(2)} points`}
   aria-pressed={chosen} disabled={locked || saving} onClick={() => onChoice(choice)}>
   <strong><NumericText text={choice.label} /></strong>
   <small><NumericText text={`${choice.points.toFixed(2)} pts`} /></small>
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
  {pick && <div className="bowl-selection">
   <NumericText text={`Your pick: ${pickLabel(game, pick)} · ${pick.result === "pending"
    ? `Potential ${Number(pick.potential_points).toFixed(2)} pts`
    : `${pick.result} · ${Number(pick.earned_points).toFixed(2)} pts`}`} />
  </div>}
 </MatchupCardFrame>;
}

export default function BowlChallengeApp(){
 const router=useRouter(),params=useSearchParams();
 const fromUrl=params.get("view") as Tab|null;
 const [tab,setTab]=useState<Tab>(fromUrl&&TABS.includes(fromUrl)?fromUrl:"picks");
 const [board,setBoard]=useState<Board|null>(null);
 const [error,setError]=useState(""),[busy,setBusy]=useState(""),[filter,setFilter]=useState<Phase|"all">("all");
 const [expanded,setExpanded]=useState<string|null>(null);
 const [preview,setPreview]=useState<BowlGame|null>(null);
 const [tiebreak,setTiebreak]=useState("");
 const refresh=useCallback(async()=>{
   const token=getClientSessionToken();
   if(!token){router.push("/bowl-challenge/login");return;}
   try{
    const res=await fetch("/api/bowl-challenge",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    const payload=await res.json();
    if(!res.ok)throw Error(payload.error||"Unable to load Bowl Challenge.");
    setBoard(payload);setError("");setTiebreak(value=>value||String(payload.myTiebreak??""));
   }catch(e){setError(e instanceof Error?e.message:"Unable to load Bowl Challenge.");}
 },[router]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(!board)return;const interval=window.setInterval(()=>{void refresh();},60000);return()=>clearInterval(interval);},[board,refresh]);
 async function save(action:object,id:string){
  setBusy(id);setError("");
  try{
   const res=await fetch("/api/bowl-challenge",{method:"POST",headers:{"Content-Type":"application/json",
    Authorization:"Bearer "+getClientSessionToken()},body:JSON.stringify(action)});
   const data=await res.json();if(!res.ok)throw Error(data.error||"Save failed");
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Save failed");}
  finally{setBusy("");}
 }
 function selectTab(next:Tab){setTab(next);router.replace("/bowl-challenge?view="+next,{scroll:false});}
 function onLeagueSelect(league:LeagueMembership){if(league.slug!=="bowl-challenge")router.push(league.homePath+"?view="+tab);}
 const myPicks=useMemo(()=>board?.picks.filter(p=>p.profile_id===board.profileId)||[],[board]);
 const myByGame=useMemo(()=>new Map(myPicks.map(p=>[p.game_id,p])),[myPicks]);
 const games=board?.games||[];
 const points=board?.standings.find(p=>p.id===board.profileId)?.total||0;
 const header=<header className="scoreboard-header bowl-scoreboard-header"><div className="scoreboard-main">
    <HeaderLeaguePicker activeSlug="bowl-challenge" currentTab={tab as LeagueTab} onSelect={onLeagueSelect}/>
    <div className="header-actions"><div className="header-slate">Bowl Challenge</div></div>
  </div></header>;
 const nav=<PrimaryBottomNav activeTab={tab} counts={{}} onSelect={selectTab}/>;
 return <div className="app-shell bowl-app">
   <AppChrome header={header} nav={nav}/>
   <main className={tab === "picks" ? "container" : "bowl-main"}>
     {tab !== "picks" && <div className="bowl-heading"><h1>{tab==="card"?"My Card":tab==="standings"?"Standings":"Bowl Challenge"}</h1><span>{points.toFixed(2)} pts</span></div>}
     {tab !== "picks" && error && <div className="error-card" role="alert">{error}</div>}
     {tab !== "picks" && !board && !error && <div className="bowl-empty">Loading postseason games…</div>}
     {tab === "picks" && <section className="panel picks-panel board-view">
      <div className="section-tabs bowl-board-title">
       <h1>Pick Board</h1>
       <span><NumericText text={`${points.toFixed(2)} pts`} /></span>
      </div>
      {error && <div className="error-card" role="alert">{error}</div>}
      {!board && !error && <div className="empty-state board-empty-state" role="status">Loading postseason games…</div>}
      {board && <>
       <div className="picks-top-controls">
        <MenuSelect className="compact-select" ariaLabel="Filter postseason games by round" value={filter}
         sections={PHASE_FILTER} onChange={value => setFilter(value as Phase | "all")} />
       </div>
       <div className="pick-board-content-surface">
        <div className="game-days board-league-days">
         {PHASES.filter(phase => filter === "all" || filter === phase.id).map(phase => {
          const phaseGames = games.filter(game => game.bowl.phase === phase.id);
          return <BoardLeagueSection key={phase.id} league={phase.tag} label={phase.name}>
           {phaseGames.length === 0 && <div className="empty-state board-empty-state">Games will appear when the official matchups are scheduled.</div>}
           {phaseGames.map(game => <BowlMatchup key={game.id} game={game} pick={myByGame.get(game.id)} saving={Boolean(busy)}
            onPreview={() => setPreview(game)}
            onChoice={({ market, side }) => void save({ action: "save", gameId: game.id, market, side }, game.id)} />)}
          </BoardLeagueSection>;
         })}
        </div>
       </div>
      </>}
     </section>}
     {board&&tab==="card"&&<><div className="bowl-summary">Total earned: <strong>{points.toFixed(2)} points</strong></div>
       {myPicks.length===0&&<div className="bowl-empty">No selections yet. Choose a game on the Pick Board.</div>}
       {myPicks.map(p=>{const game=games.find(g=>g.id===p.game_id);if(!game)return null;
         return <article className="bowl-history" key={p.id}><b>{game.away_team} at {game.home_team}</b>
           <div>{pickLabel(game,p)} · {p.result}</div><span>{p.result==="pending"?"Potential "+Number(p.potential_points).toFixed(2):Number(p.earned_points).toFixed(2)} pts</span>
           {Date.now()<new Date(game.commence_time).getTime()&&<button onClick={()=>{setFilter(game.bowl.phase);selectTab("picks");}}>Change Pick</button>}
         </article>})}</>}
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
           <button disabled={Boolean(busy)||tiebreak===""} onClick={()=>void save({action:"tiebreak",total:Number(tiebreak)},"tiebreak")}>Save</button></div>
       </div></section>}
   </main>
   {preview&&(Date.now()>=new Date(preview.commence_time).getTime()?
     <GameTracker game={preview} appSlug="friends" onClose={()=>setPreview(null)}/>:
     <MatchupPreview game={preview} onClose={()=>setPreview(null)} modelGroup="friends"/>)}
 </div>;
}
