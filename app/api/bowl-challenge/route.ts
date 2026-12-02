import {NextRequest,NextResponse} from "next/server";
import {z} from "zod";
import {getProfileFromRequest} from "@/lib/authServer";
import {getSupabaseAdmin} from "@/lib/supabaseServer";
import {bowlContext,gradeBowlPicks,selectionQuote,syncBowlGames} from "@/lib/bowlChallengeData";
import {bowlChampionshipTiebreakDistance} from "@/lib/bowlChallengeScoring";

export const dynamic="force-dynamic";
export const revalidate=0;
const headers={"Cache-Control":"private, no-store"};
const existingPick = { gameId: z.string().min(1), pickId: z.string().uuid(), updatedAt: z.string().min(1) };
const bodySchema=z.discriminatedUnion("action",[
 z.object({action:z.literal("save"),gameId:z.string().min(1),market:z.enum(["spread","moneyline","total"]),side:z.enum(["away","home","over","under"])}),
 z.object({action:z.literal("lock"), ...existingPick}),
 z.object({action:z.literal("remove"), ...existingPick}),
 z.object({action:z.literal("tiebreak"),total:z.number().int().min(0).max(250)})
]);
async function authenticated(req:NextRequest){
 const auth=await getProfileFromRequest(req);
 if(!auth.profile) throw Object.assign(new Error(auth.error||"Sign in first"),{status:401});
 const group=await bowlContext(auth.profile.id);
 return {profile:auth.profile,group};
}
function fail(error:unknown){
 const status=typeof error==="object"&&error&&"status" in error ? Number(error.status) : 500;
 return NextResponse.json({ok:false,error:error instanceof Error?error.message:"Request failed"},
  {status,headers});
}

export async function GET(req:NextRequest) {
 try{
   const {profile,group}=await authenticated(req);
   await gradeBowlPicks();
   const games=await syncBowlGames();
   const supabase=getSupabaseAdmin();
   const [{data:picks,error:picksError},{data:members,error:membersError},{data:tiebreakers,error:tieError}]=await Promise.all([
     supabase.from("bowl_challenge_picks").select("*").eq("group_id",group.id),
     supabase.from("group_members").select("profile:profiles(id,display_name,username)")
       .eq("group_id",group.id).eq("status","active"),
     supabase.from("bowl_challenge_tiebreakers").select("*").eq("group_id",group.id)
   ]);
   if(picksError||membersError||tieError) throw new Error(picksError?.message||membersError?.message||tieError?.message);
   // All picks are visible to authenticated Bowl Challenge members as soon as they are saved.
   const visible=picks||[];
   const players=(members||[]).map((m:any)=>Array.isArray(m.profile)?m.profile[0]:m.profile).filter(Boolean);
   const completeChampionship=games.find(game=>game.bowl?.phase==="cfp" &&
     /national championship/i.test(String(game.bowl?.label||"")) &&
     game.final_home_score!=null&&game.final_away_score!=null);
   const actualTotal=completeChampionship?Number(completeChampionship.final_home_score)+Number(completeChampionship.final_away_score):null;
   const standings=players.map((player:any)=>{
     const playerPicks=(visible||[]).filter((pick:any)=>pick.profile_id===player.id);
     const total=playerPicks.reduce((n:number,p:any)=>n+Number(p.earned_points||0),0);
     const tie=tiebreakers?.find((t:any)=>t.profile_id===player.id);
     return {id:player.id,name:player.display_name,total,
       tiebreak:actualTotal!=null&&tie?bowlChampionshipTiebreakDistance(Number(tie.predicted_combined_score),actualTotal):null,
       predictedTotal:player.id===profile.id||actualTotal!=null?tie?.predicted_combined_score??null:null};
   }).sort((a:any,b:any)=>b.total-a.total ||
     (a.tiebreak??Infinity)-(b.tiebreak??Infinity)||a.name.localeCompare(b.name));
   return NextResponse.json({ok:true,profileId:profile.id,profile:{id:profile.id,username:profile.username,display_name:profile.display_name},league:"Just Cover Bowl Challenge",games,picks:visible,
     standings:standings.map((row:any,index:number)=>({...row,rank:index+1})),
     myTiebreak:tiebreakers?.find((t:any)=>t.profile_id===profile.id)?.predicted_combined_score??null},
     {headers});
 }catch(error){return fail(error);}
}

export async function POST(req:NextRequest){
 try{
   const {profile,group}=await authenticated(req);
   const body=bodySchema.parse(await req.json());
   const supabase=getSupabaseAdmin();
   if(body.action==="tiebreak"){
     const cutoff=new Date("2027-01-25T18:30:00-06:00");
     if(Date.now()>=cutoff.getTime()) throw Object.assign(new Error("Championship tiebreak is locked."),{status:409});
     const {error}=await supabase.from("bowl_challenge_tiebreakers")
       .upsert({group_id:group.id,profile_id:profile.id,predicted_combined_score:body.total,updated_at:new Date().toISOString()});
     if(error) throw new Error(error.message);
     return NextResponse.json({ok:true},{headers});
   }
   if (body.action === "lock" || body.action === "remove") {
     const table = supabase.from("bowl_challenge_picks");
     const operation = body.action === "lock"
       ? table.update({ locked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
       : table.delete();
     const { data: pick, error } = await operation
       .eq("id", body.pickId).eq("game_id", body.gameId).eq("profile_id", profile.id)
       .eq("group_id", group.id).eq("updated_at", body.updatedAt).is("locked_at", null).is("graded_at", null)
       .select("*").maybeSingle();
     if (error) throw Object.assign(new Error(error.message), { status: 409 });
     if (!pick) throw Object.assign(new Error("This pick changed or is already locked."), { status: 409 });
     return NextResponse.json(body.action === "lock" ? { ok: true, pick } : { ok: true }, { headers });
   }
   const [{data:game,error:gameError},{data:market,error:marketError}]=await Promise.all([
     supabase.from("games").select("*").eq("id",body.gameId).single(),
     supabase.from("bowl_challenge_games").select("*").eq("game_id",body.gameId).single()
   ]);
   if(gameError||marketError||!market||!game) throw Object.assign(new Error("Game is not on the Bowl Challenge board."),{status:404});
   if(Date.now()>=new Date(game.commence_time).getTime()) throw Object.assign(new Error("Picks locked at kickoff."),{status:409});
   const quote=selectionQuote({...game,bowl:market},body.market,body.side);
   // No client-supplied lines, odds, player identity, or potential points are trusted.
   const {data:pick,error}=await supabase.from("bowl_challenge_picks").upsert({
     group_id:group.id,profile_id:profile.id,game_id:body.gameId,market:body.market,side:body.side,
     selected_line:quote.line,spread_at_pick:quote.spread,potential_points:quote.points,
     updated_at:new Date().toISOString()
   },{onConflict:"profile_id,game_id"}).select("*").single();
   if(error) throw Object.assign(new Error(error.message),{status:409});
   return NextResponse.json({ok:true,pick},{headers});
 }catch(error){return fail(error);}
}
