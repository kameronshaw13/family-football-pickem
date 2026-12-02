export const BOWL_CHALLENGE_START = "2026-12-04";
export const BOWL_CHALLENGE_PLAYERS = ["kameron", "caleb", "caden", "jack", "mason"] as const;
export type BowlMarket = "spread" | "total" | "moneyline";
export type BowlResult = "win" | "loss" | "push" | "pending" | "canceled";

/** December 2 scoring revision: higher underdog rewards, same six-point cap; CFP doubles base awards. */
export function bowlPotentialPoints(market: BowlMarket, selectedSpread: number, isCfp = false): number {
  if (!Number.isFinite(selectedSpread)) throw new Error("Invalid spread");
  const magnitude = Math.abs(selectedSpread);
  const tier = magnitude < 5 ? 0 : magnitude < 10 ? 1 : magnitude < 15 ? 2 : magnitude < 20 ? 3 : 4;
  const base = market !== "moneyline" || selectedSpread === 0 ? 1
    : selectedSpread > 0 ? [1.4, 2, 3, 5.25, 6][tier]
    : [0.85, 0.7, 0.6, 0.55, 0.5][tier];
  return base * (isCfp ? 2 : 1);
}

/** Push earns half the normal spread/total award (1.0 during CFP). */
export function bowlEarnedPoints(market: BowlMarket, result: BowlResult, potential: number): number {
  if (!Number.isFinite(potential) || potential < 0) throw new Error("Invalid potential points");
  return result === "win" ? potential : result === "push" && market !== "moneyline"
    ? potential / 2 : 0;
}

/** Lowest absolute difference to the national championship's combined final score wins the tiebreak. */
export function bowlChampionshipTiebreakDistance(predictedTotal: number, actualTotal: number): number {
  if (!Number.isFinite(predictedTotal) || !Number.isFinite(actualTotal)) throw new Error("Invalid championship total");
  return Math.abs(predictedTotal - actualTotal);
}
