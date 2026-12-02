"use client";
import { useEffect, useState } from "react";
import { favoriteGameKey, legacyFavoriteGameKey } from "@/lib/boardCalendar";
import { logoKeyFromSource } from "@/lib/logoStudio";
import { normalizeTeamNameKey, teamDisplayName } from "@/lib/teamNames";
import type { Game } from "@/lib/types";

export type FavoriteSource = "picks" | "sidebets" | "teams";
export type FavoriteMode = FavoriteSource[];
const DEFAULT_SOURCES: FavoriteMode = ["picks","sidebets","teams"];
function readSources(saved: string | null): FavoriteMode {
 if (saved === "picks") return ["picks","teams"];
 if (saved === "sidebets") return ["sidebets","teams"];
 if (saved === "teams") return ["teams"];
 if (!saved || saved === "all") return DEFAULT_SOURCES;
 try { const value = JSON.parse(saved); if (Array.isArray(value)) return DEFAULT_SOURCES.filter(source => value.includes(source)); } catch {}
 return DEFAULT_SOURCES;
}
export type FavoriteTeam = { key: string; name: string; league: string; logo?: string };
const EVENT = "pickem-favorites-changed";
const group = (league: string) => league;
export function sportFavoriteTeam(team: FavoriteTeam, league = team.league): FavoriteTeam {
 const base = team.key.startsWith(league + ":") ? team.key.slice(league.length + 1) : team.key;
 return {...team, league, key: league + ":" + base};
}
function keyFor(league: string, name: string, logo?: string | null) {
 return logoKeyFromSource(logo) || group(league) + ":" + normalizeTeamNameKey(teamDisplayName(league === "College" ? "CBB" : league, name));
}
export function favoriteTeamForGame(game: Game, side: "home" | "away"): FavoriteTeam {
 const name = game[`${side}_team`], logo = game[`${side}_logo_url`] || undefined;
 return sportFavoriteTeam({ key: keyFor(game.league, name, logo), league: game.league, name, logo });
}
function read<T>(key: string): T[] {
 try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
function write(key: string, value: unknown[]) {
 try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
 window.dispatchEvent(new Event(EVENT));
}
export function useFavorites(profileId?: string, scope = "regular") {
 const [games,setGames] = useState<string[]>([]);
 const [teams,setTeams] = useState<FavoriteTeam[]>([]);
 const [mode,setMode] = useState<FavoriteMode>(DEFAULT_SOURCES);
 const modeKey = `pickem_favorite_mode:${profileId}`;
 const gameKey = `pickem_favorite_games:${profileId}${scope === "bowl" ? ":bowl" : ""}`, teamKey = `pickem_favorite_teams:${profileId}`;
 useEffect(() => {
  const refresh = () => {
   setGames(profileId ? read<string>(gameKey).filter(x => typeof x === "string") : []);
   try { const saved = profileId ? localStorage.getItem(modeKey) : null; setMode(readSources(saved)); } catch { setMode(DEFAULT_SOURCES); }
   const stored = profileId ? read<FavoriteTeam>(teamKey).filter(x => x && typeof x.key === "string" && typeof x.name === "string") : [];
   // Old College favorites applied to both sports. Keep both until the user removes one.
   const migrated = stored.flatMap(t => t.league === "College" ? [sportFavoriteTeam(t,"CFB"),sportFavoriteTeam(t,"CBB")] : [sportFavoriteTeam(t)]);
   setTeams([...new Map(migrated.map(t=>[t.key,t])).values()]);
  };
  refresh(); window.addEventListener(EVENT, refresh); window.addEventListener("storage", refresh);
  return () => { window.removeEventListener(EVENT, refresh); window.removeEventListener("storage", refresh); };
 }, [profileId, gameKey, teamKey, modeKey]);
 function changeMode(next: FavoriteMode) {
  if (!profileId) return;
  setMode(next);
  try { localStorage.setItem(modeKey,JSON.stringify(next)); } catch {}
  window.dispatchEvent(new Event(EVENT));
 }
 function teamFavorite(game: Game) {
  return mode.includes("teams") && (["home","away"] as const).some(side => {
   const entry = favoriteTeamForGame(game,side);
   return teams.some(t => t.league === entry.league && (t.key === entry.key || ( normalizeTeamNameKey(teamDisplayName(t.league === "College" ? "CBB" : t.league,t.name)) === normalizeTeamNameKey(teamDisplayName(game.league,entry.name)))));
  });
 }
 function isFavorite(game: Game, picked = false, sideBet = false) {
  const key = favoriteGameKey(game);
  return teamFavorite(game) || games.includes(key) || games.includes(legacyFavoriteGameKey(game)) || ((scope !== "bowl" && ((picked && mode.includes("picks")) || (sideBet && mode.includes("sidebets")))) && !games.includes("!" + key));
 }
 function toggleGame(game: Game, picked = false, sideBet = false) {
  if (!profileId || teamFavorite(game)) return;
  const key = favoriteGameKey(game), legacy = legacyFavoriteGameKey(game);
  const next = games.filter(x => x !== key && x !== legacy && x !== "!" + key);
  if (isFavorite(game,picked,sideBet)) { if (picked || sideBet) next.push("!" + key); } else next.push(key);
  setGames(next); write(gameKey,next);
 }
 function autoStar(game: Game) {
  if (!profileId) return;
  const key = favoriteGameKey(game);
  const next = [...games.filter(x => x !== "!" + key && x !== key),key];
  setGames(next); write(gameKey,next);
 }
 function toggleTeam(team: FavoriteTeam) {
  if (!profileId) return;
  const next = teams.some(t=>t.key===team.key) ? teams.filter(t=>t.key!==team.key) : [...teams,team];
  setTeams(next); write(teamKey,next);
 }
 return { teams, mode, changeMode, teamFavorite, isFavorite, toggleGame, autoStar, toggleTeam };
}
