import {test} from "node:test";
import assert from "node:assert/strict";
import {bowlPotentialPoints,bowlEarnedPoints,bowlChampionshipTiebreakDistance} from "../lib/bowlChallengeScoring.ts";

test("sliding moneyline rewards change on every half-point until the cap/floor",()=>{
 let dog=1, favorite=1;
 for(let tick=1;tick<=40;tick++){
  const nextDog=bowlPotentialPoints("moneyline",tick/2);
  const nextFavorite=bowlPotentialPoints("moneyline",-tick/2);
  assert.ok(nextDog>dog);
  assert.ok(nextFavorite<favorite);
  assert.ok(nextDog+nextFavorite>2);
  assert.equal(bowlPotentialPoints("moneyline",tick/2,true),Math.round(nextDog*200)/100);
  dog=nextDog; favorite=nextFavorite;
 }
 assert.equal(dog,6); assert.equal(favorite,0.5);
 assert.equal(bowlPotentialPoints("moneyline",40),6);
 assert.equal(bowlPotentialPoints("moneyline",-40),0.5);
});
test("sliding anchors and historic scoring",()=>{
 for(const [spread,points] of [[1.5,1.15],[4.5,1.47],[9.5,2.18],[14.5,3.55],[19.5,5.75],[-1.5,0.91],[-4.5,0.81],[-9.5,0.71],[-14.5,0.61],[-19.5,0.51]])
  assert.equal(bowlPotentialPoints("moneyline",spread),points);
 assert.equal(bowlPotentialPoints("moneyline",4.5,false,true),1.4);
 assert.equal(bowlPotentialPoints("moneyline",-4.5,false,true),0.85);
});
test("spreads totals pickems and CFP multiplier",()=>{
 for(const market of ["spread","total"] as const){
  assert.equal(bowlPotentialPoints(market,17),1);
  assert.equal(bowlPotentialPoints(market,-17,true),2);
  assert.equal(bowlEarnedPoints(market,"push",1),0.5);
  assert.equal(bowlEarnedPoints(market,"push",2),1);
 }
 assert.equal(bowlPotentialPoints("moneyline",0),1);
 assert.equal(bowlPotentialPoints("moneyline",20,true),12);
 assert.equal(bowlPotentialPoints("moneyline",-20,true),1);
});
test("no awards for missing or wrong picks; moneyline draws earn no push points",()=>{
 for(const result of ["loss","pending","canceled"] as const)assert.equal(bowlEarnedPoints("moneyline",result,6),0);
 assert.equal(bowlEarnedPoints("moneyline","push",6),0);
 assert.equal(bowlEarnedPoints("spread","win",1),1);
});
test("national championship tiebreak uses absolute combined score distance",()=>{
 assert.equal(bowlChampionshipTiebreakDistance(48,51),3);
 assert.equal(bowlChampionshipTiebreakDistance(54,51),3);
 assert.equal(bowlChampionshipTiebreakDistance(51,51),0);
});
