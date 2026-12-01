import type { SupabaseClient } from "@supabase/supabase-js";
import { basketballWeekBounds, basketballWeek, basketballFinalWeek, isInactiveBasketballEvent } from "@/lib/basketballRules";
import { fetchEspnDivisionOneTeamIds, isDivisionOneStoredMatchup } from "@/lib/espnDivisionOne";
import type { GroupContext } from "@/lib/groupContext";

export function featuredWindow(context: GroupContext, week: number) {
 const bounds=basketballWeekBounds(week,context.rules,context.group.timezone);
 const prior=basketballWeekBounds(week-1,context.rules,context.group.timezone);
 return {start:week===5?bounds.start:prior.start, close:week===5?new Date("2026-12-01T06:00:00Z"):bounds.start, end:bounds.end};
}
export function featuredEnabled(context: GroupContext, week: number) {
 return context.group.slug==="friends-basketball" && context.seasonYear===2026 && week>=5 && week<=basketballFinalWeek(context.rules);
}
export async function featuredCandidates(supabase: SupabaseClient,context: GroupContext,week:number) {
 const {close,end}=featuredWindow(context,week);
 const {data,error}=await supabase.from("games").select("*").eq("week",week).eq("league","CBB").gte("commence_time",close.toISOString()).lt("commence_time",end.toISOString()).order("commence_time").order("id").limit(1000);
 if(error) throw Error(error.message);
 const ids=await fetchEspnDivisionOneTeamIds();
 return (data||[]).filter(g=>!isInactiveBasketballEvent(g.event_status)&&!String(g.id).startsWith("admin-")&&ids!==null&&isDivisionOneStoredMatchup(g,ids));
}
function scope(supabase:SupabaseClient,table:string,context:GroupContext,week:number){
 return supabase.from(table).select("*").eq("group_id",context.group.id).eq("season_year",context.seasonYear).eq("week",week);
}
export async function getFeaturedIds(supabase:SupabaseClient,context:GroupContext,week:number,now=new Date()):Promise<string[]>{
 if(!featuredEnabled(context,week)||now<featuredWindow(context,week).close)return [];
 const prior=await scope(supabase,"basketball_week_featured",context,week).maybeSingle();
 if(prior.error)throw Error(prior.error.message);
 if(prior.data)return prior.data.game_ids;
 const [games,ballots]=await Promise.all([featuredCandidates(supabase,context,week),scope(supabase,"basketball_week_ballots",context,week)]);
 if(ballots.error)throw Error(ballots.error.message);
 const counts=new Map<string,number>();
 for(const ballot of ballots.data||[])if(context.members.some(m=>m.id===ballot.profile_id))for(const id of new Set<string>(ballot.game_ids))counts.set(id,(counts.get(id)||0)+1);
 const selected=games.sort((a,b)=>(counts.get(b.id)||0)-(counts.get(a.id)||0)||a.commence_time.localeCompare(b.commence_time)||a.id.localeCompare(b.id)).slice(0,2).map(g=>g.id);
 if(selected.length!==2)return [];
 const write=await supabase.from("basketball_week_featured").upsert({group_id:context.group.id,season_year:context.seasonYear,week,game_ids:selected},{onConflict:"group_id,season_year,week",ignoreDuplicates:true});
 if(write.error)throw Error(write.error.message);
 const saved=await scope(supabase,"basketball_week_featured",context,week).single();
 if(saved.error)throw Error(saved.error.message);
 return saved.data.game_ids;
}
export async function featuredBallot(supabase:SupabaseClient,context:GroupContext,week:number,userId:string,now=new Date()){
 if(!featuredEnabled(context,week))return null;
 const window=featuredWindow(context,week);
 if(now<window.start||now>=window.close)return null;
 const [games,ballot]=await Promise.all([featuredCandidates(supabase,context,week),scope(supabase,"basketball_week_ballots",context,week).eq("profile_id",userId).maybeSingle()]);
 if(ballot.error)throw Error(ballot.error.message);
 const eligibleIds = new Set(games.map(game => game.id));
 const votes = (ballot.data?.game_ids as string[] | undefined)?.filter(id => eligibleIds.has(id)) ?? [];
 return {week,closes:window.close.toISOString(),games:games.map(g=>({id:g.id,away_team:g.away_team,home_team:g.home_team,commence_time:g.commence_time,league:g.league,away_logo_url:g.away_logo_url,home_logo_url:g.home_logo_url,away_rank:g.away_rank,home_rank:g.home_rank,neutral_site:g.neutral_site})),votes};
}
export function ballotWeeks(context:GroupContext,now:Date){
 const current=basketballWeek(now,context.rules,context.group.timezone);
 return [...(current===5?[5]:[]),current+1].filter(w=>featuredEnabled(context,w));
}
