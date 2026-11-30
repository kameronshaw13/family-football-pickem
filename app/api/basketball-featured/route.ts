import {NextRequest,NextResponse} from "next/server";
import {getProfileFromRequest} from "@/lib/authServer";
import {resolveGroupContext} from "@/lib/groupContext";
import {getSupabaseAdmin} from "@/lib/supabaseServer";
import {ballotWeeks,featuredBallot,featuredWindow,getFeaturedIds,featuredEnabled} from "@/lib/basketballFeatured";
import {basketballWeek} from "@/lib/basketballRules";
import {z} from "zod";
export const dynamic="force-dynamic";
async function contextFor(req:NextRequest){
 const auth=await getProfileFromRequest(req);
 if(!auth.profile)throw Error("Sign in required.");
 const db=getSupabaseAdmin();
 const context=await resolveGroupContext(db,auth.profile.id,"friends-basketball");
 return {db,context,userId:auth.profile.id};
}
export async function GET(req:NextRequest){
 try{
 const {db,context,userId}=await contextFor(req);
 const now=new Date(),week=basketballWeek(now,context.rules,context.group.timezone);
 const ballots=(await Promise.all(ballotWeeks(context,now).map(w=>featuredBallot(db,context,w,userId,now)))).filter(Boolean);
 const ids=await getFeaturedIds(db,context,week,now);
 const games=ids.length?await db.from("games").select("*").in("id",ids):{data:[],error:null};
 if(games.error)throw Error(games.error.message);
 return NextResponse.json({week,ballots,requiredGames:games.data||[]});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:String(e)},{status:400});}
}
export async function POST(req:NextRequest){
 try{
 const {db,context,userId}=await contextFor(req);
 const body=z.object({week:z.number().int(),gameIds:z.array(z.string()).max(2)}).parse(await req.json());
 const now=new Date();
 if(!ballotWeeks(context,now).includes(body.week)||!featuredEnabled(context,body.week)||now>=featuredWindow(context,body.week).close)throw Error("Voting is closed.");
 const ballot=await featuredBallot(db,context,body.week,userId,now);
 if(!ballot||new Set(body.gameIds).size!==body.gameIds.length||body.gameIds.some(id=>!ballot.games.some(g=>g.id===id)))throw Error("Choose up to two eligible games.");
 const write=await db.from("basketball_week_ballots").upsert({group_id:context.group.id,season_year:context.seasonYear,week:body.week,profile_id:userId,game_ids:body.gameIds},{onConflict:"group_id,season_year,week,profile_id"});
 if(write.error)throw Error(write.error.message);
 return NextResponse.json({ok:true});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:String(e)},{status:400});}
}
