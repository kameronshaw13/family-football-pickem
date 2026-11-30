"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import Image from "next/image";
import {useRouter,useSearchParams} from "next/navigation";
import HeaderLeaguePicker from "@/components/HeaderLeaguePicker";
import LeagueSwitcher from "@/components/LeagueSwitcher";
import PrimaryBottomNav from "@/components/PrimaryBottomNav";
import {AppChrome} from "@/components/PersistentAppChrome";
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
type Choice={market:BowlPick["market"];side:BowlPick["side"];text:string;points:number};
const TABS:Tab[]=["picks","card","standings","settings"];
const PHASES:{id:Phase;name:string}[]=[
 {id:"conference",name:"Conference Championships"},
 {id:"bowl",name:"Bowl Games"},{id:"cfp",name:"College Football Playoff · 2× Points"}];
function formatLine(n:number){return n>0?"+"+n:String(n);}
function options(game:BowlGame):Choice[]{
 const spread=game.bowl.away_spread,total=game.bowl.total,cfp=game.bowl.phase==="cfp";
 const row=(market:Choice["market"],side:Choice["side"],text:string,s:number):Choice=>({
  market,side,text,points:bowlPotentialPoints(market,s,cfp)});
 return [
  ...(spread==null?[]:[
    row("spread","away",game.away_team+" "+formatLine(spread),spread),
    row("spread","home",game.home_team+" "+formatLine(-spread),-spread),
    row("moneyline","away",game.away_team+" ML",spread),
    row("moneyline","home",game.home_team+" ML",-spread)]),
  ...(total==null?[]:[row("total","over","Over "+total,0),row("total","under","Under "+total,0)])
 ];
}
function pickLabel(game:BowlGame,pick:BowlPick){
 if(pick.market==="total")return (pick.side==="over"?"Over ":"Under ")+pick.selected_line;
 const team=pick.side==="away"?game.away_team:game.home_team;
 return team+(pick.market==="moneyline"?" ML (spread "+formatLine(pick.spread_at_pick)+")":" "+formatLine(pick.selected_line));
}
function Team({game,side}:{game:BowlGame;side:"away"|"home"}){
 const name=side==="away"?game.away_team:game.home_team,logo=side==="away"?game.away_logo_url:game.home_logo_url;
 return <div className="bowl-team">{logo&&<Image src={logo} width={27} height={27} alt="" unoptimized/>}<span>{name}</span></div>;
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
 const header=<header className="scoreboard-header"><div className="scoreboard-main">
    <HeaderLeaguePicker activeSlug="bowl-challenge" currentTab={tab as LeagueTab} onSelect={onLeagueSelect}/>
    <div className="header-actions"><div className="header-slate">Bowl Challenge</div></div>
  </div></header>;
 const nav=<PrimaryBottomNav activeTab={tab} counts={{}} onSelect={selectTab}/>;
 return <div className="app-shell bowl-app">
   <AppChrome header={header} nav={nav}/>
   <main className="bowl-main">
     <div className="bowl-heading"><h1>{tab==="picks"?"Pick Board":tab==="card"?"My Card":tab==="standings"?"Standings":"Bowl Challenge"}</h1><span>{points.toFixed(2)} pts</span></div>
     {error&&<div className="bowl-error" role="alert">{error}</div>}
     {!board&&!error&&<div className="bowl-empty">Loading postseason games…</div>}
     {board&&tab==="picks"&&<>
       <div className="bowl-filters">{([{id:"all",name:"All Games"},...PHASES] as const).map(p=><button
         key={p.id} className={filter===p.id?"selected":""} onClick={()=>setFilter(p.id)}>{p.name.replace(" · 2× Points","")}</button>)}</div>
       {PHASES.filter(phase=>filter==="all"||filter===phase.id).map(phase=>{
         const phaseGames=games.filter(game=>game.bowl.phase===phase.id);
         return <section key={phase.id} className="bowl-section"><h2>{phase.name}</h2>
           {phaseGames.length===0&&<div className="bowl-empty">Games will appear when the official matchups are scheduled.</div>}
           {phaseGames.map(game=>{
            const pick=myByGame.get(game.id),locked=Date.now()>=new Date(game.commence_time).getTime();
            const all=options(game);
            return <article className="bowl-game" key={game.id}>
              <div className="bowl-game-time">
                <span>{new Date(game.commence_time).toLocaleString("en-US",
                  {timeZone:"America/Chicago",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</span>
                {game.bowl.phase==="cfp"&&<strong>2× POINTS</strong>}
                <button type="button" className="bowl-preview" onClick={()=>setPreview(game)}>
                  {locked ? "GameTracker" : "Matchup Preview"}
                </button>
              </div>
              <div className="bowl-pick-market stacked-matchup">
                <div className="bowl-market-head" aria-hidden="true">
                  <span></span><span>SPREAD</span><span>ML</span>
                </div>
                {(["away","home"] as const).map(side=>{
                  const team=side==="away"?game.away_team:game.home_team;
                  const rank=side==="away"?game.away_rank:game.home_rank;
                  return <div className="bowl-market-team" key={side}>
                    <div className="bowl-team">
                      {rank!=null&&Number(rank)>0&&Number(rank)<=25&&<span className="bowl-rank">{rank}</span>}
                      <Team game={game} side={side}/>
                    </div>
                    {(["spread","moneyline"] as const).map(market=>{
                      const choice=all.find(item=>item.market===market&&item.side===side);
                      const chosen=pick?.market===market&&pick?.side===side;
                      return choice?<button type="button" key={market} className={"bowl-market-choice"+(chosen?" chosen":"")}
                        aria-label={team+" "+(market==="spread"?"spread "+choice.text.slice(team.length).trim():"moneyline")+" for "+choice.points.toFixed(2)+" points"}
                        aria-pressed={chosen} disabled={locked||Boolean(busy)}
                        onClick={()=>void save({action:"save",gameId:game.id,market,side},game.id)}>
                        <b>{market==="spread"?choice.text.slice(team.length).trim():"ML"}</b>
                        <small>{choice.points.toFixed(2)} pts</small>
                      </button>:<span key={market} className="bowl-market-unavailable">—</span>;
                    })}
                  </div>;
                })}
                {all.some(choice=>choice.market==="total")&&<div className="bowl-total-row">
                  <div className="bowl-total-label">OVER / UNDER <span>{game.bowl.total}</span></div>
                  {all.filter(choice=>choice.market==="total").map(choice=>{
                    const chosen=pick?.market===choice.market&&pick?.side===choice.side;
                    return <button type="button" key={choice.side} className={"bowl-market-choice"+(chosen?" chosen":"")}
                      aria-label={choice.text+" for "+choice.points.toFixed(2)+" points"}
                      aria-pressed={chosen} disabled={locked||Boolean(busy)}
                      onClick={()=>void save({action:"save",gameId:game.id,market:choice.market,side:choice.side},game.id)}>
                      <b>{choice.side==="over"?"Over":"Under"}</b><small>{choice.points.toFixed(2)} pts</small>
                    </button>;
                  })}
                </div>}
              </div>
              {pick&&<div className="bowl-selection">Your pick: {pickLabel(game,pick)} · {pick.result==="pending"?"Potential "+Number(pick.potential_points).toFixed(2)+" pts":pick.result+" · "+Number(pick.earned_points).toFixed(2)+" pts"}</div>}
            </article>;
           })}
         </section>;
       })}
     </>}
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
