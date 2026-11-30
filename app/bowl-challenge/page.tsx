import { Suspense } from "react";
import BowlChallengeApp from "@/components/BowlChallengeApp";
import RouteAppBootstrap from "@/components/RouteAppBootstrap";
import "./bowl.css";

export default function BowlChallengePage(){
 return <div className="route-app group-bowl-challenge">
   <RouteAppBootstrap slug="bowl-challenge"/><Suspense fallback={<main className="bowl-main">Loading Bowl Challenge…</main>}><BowlChallengeApp/></Suspense>
 </div>;
}
