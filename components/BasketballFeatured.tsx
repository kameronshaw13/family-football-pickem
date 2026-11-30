"use client";
import {useState} from "react";
import {getClientSessionToken} from "@/lib/clientSession";
import type {Game,Pick} from "@/lib/types";
import {normalizeSpreadForSelectedTeam,spreadText} from "@/lib/spreads";
type Candidate={id:string;away_team:string;home_team:string;commence_time:string;league:string};
type Ballot={week:number;closes:string;games:Candidate[];votes:string[]};
export type FeaturedData={week:number;ballots:Ballot[];requiredGames:Game[]};
export async function loadFeatured():Promise<FeaturedData>{
 const r=await fetch("/api/basketball-featured",{headers:{Authorization:"Bearer "+getClientSessionToken()},cache:"no-store"});
 const d=await r.json();if(!r.ok)throw Error(d.error||"Could not load voting.");return d;
}
export default function BasketballFeatured({data,week,picks,games,onPick,onRefresh}:{data:FeaturedData|null;week:number;picks:Pick[];games:Game[];onPick:(game:Game,team:string)=>void;onRefresh:()=>void}){
 const [drafts,setDrafts]=useState<Record<number,string[]>>({});
 const [search,setSearch]=useState<Record<number,string>>({});
 const [busy,setBusy]=useState<number|null>(null);
 const [error,setError]=useState("");
 async function submit(ballot:Ballot){
  setBusy(ballot.week);setError("");
  try{const res=await fetch("/api/basketball-featured",{method:"POST",headers:{Authorization:"Bearer "+getClientSessionToken(),"Content-Type":"application/json"},body:JSON.stringify({week:ballot.week,gameIds:drafts[ballot.week]??ballot.votes})});const d=await res.json();if(!res.ok)throw Error(d.error);onRefresh();}
  catch(e){setError(e instanceof Error?e.message:"Vote failed");}finally{setBusy(null);}
 }
 if(!data)return null;
 return <div className="basketball-featured" style={{padding:"10px 12px",borderBottom:"1px solid #b9bfc4"}}>
 {error&&<p role="alert">{error}</p>}
 {data.ballots.map(ballot=>{
 const selected=drafts[ballot.week]??ballot.votes;
 const query=(search[ballot.week]||"").toLowerCase();
 const candidates=ballot.games.filter(g=>(g.away_team+" "+g.home_team+" "+g.league).toLowerCase().includes(query));
 return <details key={ballot.week} style={{padding:"8px 0",borderBottom:"1px solid #d5d8da"}}>
 <summary style={{fontWeight:700}}>Vote: Week {ballot.week} Games of the Week ({selected.length}/2)</summary>
 <p>Choose two matchups. Closes {new Date(ballot.closes).toLocaleString("en-US",{timeZone:"America/Chicago",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})} CT.</p>
 <input aria-label="Search matchups" placeholder="Search teams" value={search[ballot.week]||""} onChange={e=>setSearch(s=>({...s,[ballot.week]:e.target.value}))} style={{width:"100%",padding:8}}/>
 <div style={{maxHeight:280,overflowY:"auto"}}>
 {candidates.map(g=><label key={g.id} style={{display:"flex",gap:8,alignItems:"center",padding:"8px 0",borderBottom:"1px solid #d5d8da"}}><input type="checkbox" checked={selected.includes(g.id)} disabled={!selected.includes(g.id)&&selected.length>=2} onChange={()=>setDrafts(s=>({...s,[ballot.week]:selected.includes(g.id)?selected.filter(id=>id!==g.id):[...selected,g.id]}))}/><span>{g.away_team} at {g.home_team}<small style={{display:"block"}}>{g.league} · {new Date(g.commence_time).toLocaleString("en-US",{timeZone:"America/Chicago",weekday:"short",hour:"numeric",minute:"2-digit"})}</small></span></label>)}
 </div><button type="button" disabled={busy!==null} onClick={()=>void submit(ballot)} style={{width:"100%",padding:9,marginTop:8}}>{busy===ballot.week?"Saving…":"Save votes"}</button>
 </details>;
 })}
 {data.week===week&&data.requiredGames.length>0&&<section><h3 style={{textAlign:"center"}}>Games of the Week</h3>{data.requiredGames.map(stored=>{
 const game=games.find(g=>g.id===stored.id)||stored;
 const pick=picks.find(p=>p.game_id===game.id);
 return <div key={game.id} style={{padding:"8px 0",borderBottom:"1px solid #d5d8da"}}>{[game.away_team,game.home_team].map(team=><button type="button" key={team} disabled={Date.now()>=new Date(game.commence_time).getTime()||game.current_spread==null||pick?.status==="locked"} aria-pressed={pick?.selected_team===team} onClick={()=>onPick(game,team)} style={{display:"block",width:"100%",padding:9,textAlign:"left",fontWeight:pick?.selected_team===team?700:400,background:pick?.selected_team===team?"#deedf7":undefined}}>{team} {spreadText(normalizeSpreadForSelectedTeam(team,game.current_spread_team,game.current_spread))}</button>)}</div>;
 })}</section>}
 </div>;
}
