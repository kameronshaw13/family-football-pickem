import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { fetchActionNetworkMarkets } from "@/lib/actionNetworkMarkets";
import { bowlEarnedPoints, bowlPotentialPoints, type BowlMarket, type BowlResult } from "@/lib/bowlChallengeScoring";
import type { Game } from "@/lib/types";

export const BOWL_SLUG = "bowl-challenge";
export const BOWL_GROUP_YEAR = 2026;
export const BOWL_START = "2026-12-04T00:00:00-06:00";
export const BOWL_END = "2027-02-01T00:00:00-06:00";
type Phase = "conference" | "bowl" | "cfp";
const db = () => getSupabaseAdmin();

export async function bowlContext(profileId: string) {
  const { data: group, error: groupError } = await db().from("pickem_groups")
    .select("id,slug,name").eq("slug",BOWL_SLUG).eq("is_active",true).single();
  if (groupError || !group) throw new Error("Bowl Challenge is not available.");
  const { data: member } = await db().from("group_members")
    .select("profile_id").eq("group_id",group.id).eq("profile_id",profileId)
    .eq("status","active").maybeSingle();
  if (!member) throw new Error("You are not a member of Bowl Challenge.");
  return group as {id:string;slug:string;name:string};
}

function isArmyNavy(game: Game) {
  const teams = [game.home_team, game.away_team];
  return teams.some(team => /^army\b/i.test(team)) && teams.some(team => /^navy\b/i.test(team));
}

/** Uses ESPN's event metadata rather than assuming a neutral-site stadium identifies a CFP game. */
async function phaseFromEspn(game: Game): Promise<{phase:Phase;label:string|null}|null> {
  const kickoff=new Date(game.commence_time);
  if (isArmyNavy(game)) return {phase:"bowl",label:"Army-Navy Game"};
  if (kickoff < new Date("2026-12-07T00:00:00-06:00")) return {phase:"conference",label:"Conference Championships"};
  // Bowl games can share dates with CFP games. Use event-specific metadata,
  // never a date alone, to determine whether playoff bonus points apply.
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(kickoff);
  const possiblePlayoff = new Set(["2026-12-18","2026-12-19","2026-12-30","2027-01-01","2027-01-14","2027-01-15","2027-01-25"]).has(date);
  // Don't assign ordinary bowl points to a possible playoff matchup when the
  // provider hasn't published the event metadata yet. Retry on the next sync.
  const unknown = (): {phase:Phase;label:string|null}|null => possiblePlayoff ? null : {phase:"bowl",label:null};
  try {
    if (!game.espn_event_id) return unknown();
    const url = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event=" + encodeURIComponent(game.espn_event_id);
    const res = await fetch(url,{signal:AbortSignal.timeout(4500),next:{revalidate:86400}});
    if (!res.ok) return unknown();
    const data = await res.json();
    const competition = data.header?.competitions?.[0] || {};
    const text = [competition.notes?.map((n:{headline?:string}) => n.headline).join(" "),competition.type?.text,
      data.header?.gameNote,data.header?.name,data.header?.events?.[0]?.name,
      data.header?.competitions?.[0]?.conferenceCompetition?.displayName].filter(Boolean).join(" ");
    const headlines = (competition.notes || []).map((n:{headline?:string}) => n.headline).filter(Boolean) as string[];
    const playoffPattern = /college football playoff|CFP (first|quarter|semi|national)|playoff (first|quarter|semi|national)/i;
    const label = headlines.find(headline => playoffPattern.test(headline)) || headlines[0] || null;
    if (playoffPattern.test(text)) return {phase:"cfp",label:label || text};
    if (possiblePlayoff && !label) return null;
    return {phase:"bowl",label};
  } catch {return unknown();}
}

export async function syncBowlGames() {
  const {data,error} = await db().from("games").select("*").eq("league","CFB")
    .gte("commence_time",BOWL_START).lt("commence_time",BOWL_END)
    .order("commence_time",{ascending:true});
  if (error) throw new Error(error.message);
  // Only actual football events belong in the contest. The main league
  // generates administrative game rows for missing picks.
  const candidates = (data || []).filter((g:Game) =>
    !g.id.startsWith("admin-") && g.current_bookmaker !== "Administrative" &&
    (new Date(g.commence_time) < new Date("2026-12-07T00:00:00-06:00") ||
      new Date(g.commence_time) >= new Date("2026-12-13T00:00:00-06:00") ||
      isArmyNavy(g))) as Game[];
  const {data:existing,error:existingError} = await db().from("bowl_challenge_games").select("*");
  if (existingError) throw new Error(existingError.message);
  const byId = new Map((existing || []).map((row:any)=>[row.game_id,row]));
  // Prefer the already-enrolled event to keep picks attached to their original
  // game ID; otherwise prefer the canonical ESPN row. Some schedule sources
  // publish two IDs for the same matchup (notably Army-Navy).
  const gameIdentity = (g: Game) => g.espn_event_id || ( /^\d+$/.test(g.id) ? g.id : null );
  const matchupIdentity = (g: Game) => [g.away_team, g.home_team].map(t => t.toLowerCase().trim()).sort().join("|") + "|" + new Date(g.commence_time).toISOString().slice(0,10);
  const games: Game[] = [];
  const ranked = [...candidates].sort((a,b) => Number(byId.has(b.id)) - Number(byId.has(a.id)) ||
    Number(b.id === gameIdentity(b)) - Number(a.id === gameIdentity(a)) ||
    Number(Boolean(gameIdentity(b))) - Number(Boolean(gameIdentity(a))));
  for (const game of ranked) {
    if (games.some(prior => (gameIdentity(game) && gameIdentity(game) === gameIdentity(prior)) ||
      matchupIdentity(game) === matchupIdentity(prior))) continue;
    games.push(game);
  }
  games.sort((a,b) => Date.parse(a.commence_time) - Date.parse(b.commence_time));
  const newGames = games.filter(g=>!byId.has(g.id));
  const phases = await Promise.all(newGames.map(phaseFromEspn));
  const rowsToEnroll = newGames.flatMap((game,index) => {
    const phase = phases[index];
    return phase ? [{game_id:game.id,...phase}] : [];
  });
  if(rowsToEnroll.length) {
    const rows = rowsToEnroll;
    const {error:e}=await db().from("bowl_challenge_games").upsert(rows,{onConflict:"game_id",ignoreDuplicates:true});
    if(e) throw new Error(e.message);
  }
  const cutoff = (g:Game) => new Date(g.commence_time).getTime() - 60 * 60 * 1000;
  const enrolledIds = new Set([...byId.keys(), ...rowsToEnroll.map(row=>row.game_id)]);
  const upcoming = games.filter(g=>enrolledIds.has(g.id) && Date.now()<cutoff(g) && !byId.get(g.id)?.frozen_at);
  if(upcoming.length) {
    const quotedAt = new Date().toISOString();
    const quotes=await fetchActionNetworkMarkets(upcoming.slice(0,80));
    for(const quote of quotes) {
      if(quote.phase!=="pregame") continue;
      const game=games.find(g=>g.id===quote.gameId);
      if(!game || Date.now()>=cutoff(game)) continue;
      const awayPoint=quote.spread && !quote.spread.suspended ? quote.spread.awayPoint : null;
      const total=quote.total && !quote.total.suspended ? quote.total.points : null;
      // Only accept two-sided, well-formed markets with consistent away/home orientation.
      const validSpread=awayPoint!=null && Number.isFinite(awayPoint) && quote.spread && Math.abs(quote.spread.homePoint+awayPoint)<0.001;
      const updates:Record<string,unknown>={};
      if(validSpread && Math.abs(awayPoint!)<=99.5) updates.away_spread=awayPoint;
      if(total!=null && Number.isFinite(total) && total>=0.5 && total<=199.5) updates.total=total;
      if(Object.keys(updates).length) {
        updates.quote_source="DraftKings";
        updates.quoted_at=quotedAt;
        // Ignore stale overlapping requests; the database enforces the cutoff.
        const {error:e}=await db().from("bowl_challenge_games").update(updates)
          .eq("game_id",game.id)
          .is("frozen_at",null)
          .or(`quoted_at.is.null,quoted_at.lt.${quotedAt}`);
        if(e && !e.message.includes("Competition odds are frozen one hour before kickoff")) throw new Error(e.message);
      }
    }
  }
  for(const game of games.filter(g=>enrolledIds.has(g.id) && Date.now()>=cutoff(g) && !byId.get(g.id)?.frozen_at)) {
    const {error:e}=await db().from("bowl_challenge_games")
      .update({frozen_at:new Date(cutoff(game)).toISOString()})
      .eq("game_id",game.id).is("frozen_at",null);
    if(e) throw new Error(e.message);
  }
  const {data:rows,error:rowsError}=await db().from("bowl_challenge_games").select("*");
  if(rowsError) throw new Error(rowsError.message);
  return games.map(game=>({...game,bowl:rows?.find((r:any)=>r.game_id===game.id)||null}))
    .filter(game=>game.bowl!=null);
}

export async function gradeBowlPicks() {
  const {data:rows,error}=await db().from("bowl_challenge_picks")
    .select("id,game_id,market,side,selected_line,potential_points,graded_at")
    .is("graded_at",null);
  if(error) throw new Error(error.message);
  const gameIds=Array.from(new Set((rows||[]).map((p:any)=>p.game_id)));
  const {data:finished,error:gameError}=gameIds.length
    ? await db().from("games").select("id,final_home_score,final_away_score,event_status,commence_time").in("id",gameIds)
    : {data:[],error:null};
  if(gameError) throw new Error(gameError.message);
  const gamesById=new Map((finished||[]).map((g:any)=>[g.id,g]));
  let graded=0;
  for(const pick of rows || []) {
    const game:any=gamesById.get(pick.game_id);
    const home=game?.final_home_score,away=game?.final_away_score;
    // Final scores are written only after the existing ESPN confirmation.
    if(home==null || away==null) continue;
    const diff=Number(home)-Number(away), total=Number(home)+Number(away), line=Number(pick.selected_line);
    let outcome:number;
    if(pick.market==="total") outcome=pick.side==="over" ? total-line : line-total;
    else if(pick.market==="moneyline") outcome=pick.side==="home" ? diff : -diff;
    else outcome=pick.side==="home" ? diff+line : -diff+line;
    const result:BowlResult=outcome>0 ? "win" : outcome<0 ? "loss" : "push";
    const points=bowlEarnedPoints(pick.market as BowlMarket,result,Number(pick.potential_points));
    const {error:e,data:updated}=await db().from("bowl_challenge_picks")
      .update({result,earned_points:points,graded_at:new Date().toISOString()})
      .eq("id",pick.id).is("graded_at",null).select("id");
    if(e) throw new Error(e.message);
    if(updated?.length) graded++;
  }
  return graded;
}

export function selectionQuote(game:{home_team:string;away_team:string;bowl:{away_spread:number|null;total:number|null;phase:Phase}},
market:BowlMarket,side:"away"|"home"|"over"|"under") {
  if (market==="total") {
    if(!["over","under"].includes(side)||game.bowl.total==null) throw new Error("Total is not available.");
    return {line:Number(game.bowl.total),spread:0,points:bowlPotentialPoints("total",0,game.bowl.phase==="cfp")};
  }
  if(!["away","home"].includes(side)||game.bowl.away_spread==null) throw new Error("Spread is not available.");
  const spread=side==="away"?Number(game.bowl.away_spread):-Number(game.bowl.away_spread);
  return {line:market==="spread"?spread:0,spread,points:bowlPotentialPoints(market,spread,game.bowl.phase==="cfp")};
}
