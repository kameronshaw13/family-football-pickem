import {test} from "node:test";
import assert from "node:assert/strict";
import {bowlPotentialPoints,bowlEarnedPoints,bowlChampionshipTiebreakDistance} from "../lib/bowlChallengeScoring.ts";

test("all finalized underdog moneyline tiers and boundaries",()=>{
 const tiers:[[number,number],...Array<[number,number]>]=[[0.5,1.25],[4.5,1.25],[5,1.8],[9.5,1.8],[10,2.75],[14.5,2.75],[15,4.75],[19.5,4.75],[20,6],[40,6]];
 for(const [spread,points] of tiers) assert.equal(bowlPotentialPoints("moneyline",spread),points);
});
test("all finalized favorite moneyline tiers",()=>{
 for(const [spread,points] of [[-0.5,0.85],[-4.5,0.85],[-5,0.7],[-9.5,0.7],[-10,0.6],[-14.5,0.6],[-15,0.55],[-19.5,0.55],[-20,0.5],[-40,0.5]])
   assert.equal(bowlPotentialPoints("moneyline",spread),points);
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
