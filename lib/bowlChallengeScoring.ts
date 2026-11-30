export const BOWL_CHALLENGE_START = "2026-12-04";
export const BOWL_CHALLENGE_PLAYERS = ["kameron", "caleb", "caden", "jack", "mason"] as const;
export type BowlMarket = "spread" | "total" | "moneyline";
export type BowlResult = "win" | "loss" | "push" | "pending" | "canceled";

export function bowlPotentialPoints(market: BowlMarket, selectedSpread: number, isCfp = false): number {
  if (!Number.isFinite(selectedSpread)) throw new Error("Invalid spread");
  const magnitude = Math.abs(selectedSpread);
  const tier = magnitude < 5 ? 0 : magnitude < 10 ? 1 : magnitude < 15 ? 2 : magnitude < 20 ? 3 : 4;
  const base = market !== "moneyline" || selectedSpread === 0 ? 1
    : selectedSpread > 0 ? [1.25, 1.8, 2.75, 4.75, 6][tier]
    : [0.85, 0.7, 0.6, 0.55, 0.5][tier];
  return base * (isCfp ? 2 : 1);
}

export function bowlEarnedPoints(market: BowlMarket, result: BowlResult, potential: number): number {
  return result === "win" ? potential : result === "push" && market !== "moneyline" ? potential / 2 : 0;
}
