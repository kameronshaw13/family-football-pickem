"use client";

import { SettingsDetailSummary } from "@/components/SettingsPresentation";
import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { getClientSessionToken } from "@/lib/clientSession";
import MenuSelect from "@/components/MenuSelect";
import TeamImage from "@/components/TeamImage";
import { favoriteTeamForGame, sportFavoriteTeam, type FavoriteTeam } from "@/lib/favorites";
import type { Game } from "@/lib/types";
export default function FavoriteTeamsSettings({ teams, games, onToggle }: { teams: FavoriteTeam[]; games: Game[]; onToggle: (team: FavoriteTeam)=>void }) {
 const [directory,setDirectory] = useState<FavoriteTeam[]>([]);
 const [search,setSearch] = useState("");
 const [group,setGroup] = useState("All");
 const [loading,setLoading] = useState(false);
 const [loaded,setLoaded] = useState(false);
 const [error,setError] = useState("");
 async function load() {
  if (loaded || loading) return;
  setLoading(true);
  try {
   const response = await fetch("/api/logo-studio?favorites=1", { headers: { Authorization: "Bearer " + getClientSessionToken() } });
   const data = await response.json();
   if (!response.ok || !Array.isArray(data.teams)) throw Error("Directory unavailable");
   setDirectory(data.teams.map((t: FavoriteTeam) => sportFavoriteTeam(t,t.league === "College" ? "CBB" : t.league))); setLoaded(true);
   setError(data.collegeAvailable === false ? "Full college directory unavailable. Showing available teams." : "");
  } catch { setError("Full directory unavailable. Showing teams from the current schedule."); }
  finally { setLoading(false); }
 }
 const options = useMemo(() => {
  const map = new Map<string,FavoriteTeam>();
  for(const game of games) for(const side of ["away","home"] as const) { const team = favoriteTeamForGame(game,side); map.set(team.key,team); }
  for(const team of directory) map.set(team.key,team);
  for(const team of teams) if(!map.has(team.key)) map.set(team.key,team);
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name));
 },[games,directory,teams]);
 const selected = new Set(teams.map(t=>t.key));
 const shown = options.filter(t=>(group==="All"||t.league===group)&&t.name.toLowerCase().includes(search.trim().toLowerCase()));
 function row(t:FavoriteTeam) { return <button type="button" className="favorite-team-option" key={t.key} aria-pressed={selected.has(t.key)} onClick={()=>onToggle(t)}><span className="favorite-team-logo" aria-hidden="true">{t.logo && <TeamImage src={t.logo} width={24} height={24} alt="" loading="lazy" unoptimized />}</span><span className="favorite-team-name">{t.name}<small className="favorite-team-sport">{t.league}</small></span><Star size={17} fill={selected.has(t.key)?"#D4A72C":"none"} /></button>; }
 return <details className="settings-card settings-detail favorite-teams-settings" onToggle={e=>{if(e.currentTarget.open)void load();}}>
  <SettingsDetailSummary icon={<Star size={17} />} title="Favorite Teams" description={`${teams.length} selected`} />
  <div className="settings-detail-body favorite-teams-body">
   {teams.length>0&&<div className="favorite-team-selected">{teams.map(row)}</div>}
   <div className="favorite-team-filters"><input className="input" type="search" placeholder="Search teams" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search favorite teams"/><MenuSelect value={group} onChange={setGroup} ariaLabel="Filter favorite teams by sport" sections={[{options:["All","CFB","CBB","NFL","NBA"].map(value=>({value,label:value}))}]} /></div>
   {loading&&<p className="muted" role="status">Loading teams…</p>}{error&&<p className="muted" role="status">{error}</p>}
   <div className="favorite-team-options">{shown.length?shown.map(row):<p className="muted">No matching teams.</p>}</div>
  </div>
 </details>;
}
