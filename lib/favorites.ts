"use client";
import { useEffect, useState } from "react";
import { favoriteGameKey, legacyFavoriteGameKey } from "@/lib/boardCalendar";
import { logoKeyFromSource } from "@/lib/logoStudio";
import { normalizeTeamNameKey, teamDisplayName } from "@/lib/teamNames";
import type { Game } from "@/lib/types";

export type FavoriteTeam = { key: string; name: string; league: string; logo?: string };
const EVENT = "pickem-favorites-changed";
const group = (league: string) => league === "CFB" || league === "CBB" ? "College" : league;
function keyFor(league: string, name: string, logo?: string | null) {
 return logoKeyFromSource(logo) || group(league) + ":" + normalizeTeamNameKey(teamDisplayName(league === "College" ? "CBB" : league, name));
}
export function favoriteTeamForGame(game: Game, side: "home" | "away"): FavoriteTeam {
 const name = game[`${side}_team`], logo = game[`${side}_logo_url`] || undefined;
 return { key: keyFor(game.league, name, logo), league: group(game.league), name, logo };
}
function read<T>(key: string): T[] {
 try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
function write(key: string, value: unknown[]) {
 try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
 window.dispatchEvent(new Event(EVENT));
}
export function useFavorites(profileId?: string) {
 const [games,setGames] = useState<string[]>([]);
 const [teams,setTeams] = useState<FavoriteTeam[]>([]);
 const gameKey = `pickem_favorite_games:${profileId}`, teamKey = `pickem_favorite_teams:${profileId}`;
 useEffect(() => {
  const refresh = () => {
   setGames(profileId ? read<string>(gameKey).filter(x => typeof x === "string") : []);
   setTeams(profileId ? read<FavoriteTeam>(teamKey).filter(x => x && typeof x.key === "string" && typeof x.name === "string") : []);
  };
  refresh(); window.addEventListener(EVENT, refresh); window.addEventListener("storage", refresh);
  return () => { window.removeEventListener(EVENT, refresh); window.removeEventListener("storage", refresh); };
 }, [profileId, gameKey, teamKey]);
 function teamFavorite(game: Game) {
  return (["home","away"] as const).some(side => {
   const entry = favoriteTeamForGame(game,side);
   return teams.some(t => t.key === entry.key || (t.league === entry.league && normalizeTeamNameKey(teamDisplayName(t.league === "College" ? "CBB" : t.league,t.name)) === normalizeTeamNameKey(teamDisplayName(game.league,entry.name))));
  });
 }
 function isFavorite(game: Game, picked = false) {
  const key = favoriteGameKey(game);
  return teamFavorite(game) || games.includes(key) || games.includes(legacyFavoriteGameKey(game)) || (picked && !games.includes("!" + key));
 }
 function toggleGame(game: Game, picked = false) {
  if (!profileId || teamFavorite(game)) return;
  const key = favoriteGameKey(game), legacy = legacyFavoriteGameKey(game);
  const next = games.filter(x => x !== key && x !== legacy && x !== "!" + key);
  if (isFavorite(game,picked)) { if (picked) next.push("!" + key); } else next.push(key);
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
 return { teams, teamFavorite, isFavorite, toggleGame, autoStar, toggleTeam };
}
