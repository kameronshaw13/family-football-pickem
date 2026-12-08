export const BOWL_CHALLENGE_START = "2026-12-04";
export const BOWL_CHALLENGE_PLAYERS = ["kameron", "caleb", "caden", "jack", "mason"] as const;
export type BowlMarket = "spread" | "total" | "moneyline";
export type BowlResult = "win" | "loss" | "push" | "pending" | "canceled";

/** Sliding moneyline scale, in integer cents of points at half-point spread increments. */
const DOG_ANCHORS = [[0,100],[3,115],[5,125],[9,147],[15,180],[19,218],[25,275],[29,355],[35,475],[39,575],[40,600]] as const;
export function bowlPotentialPoints(market: BowlMarket, selectedSpread: number, isCfp = false, legacy = false): number {
  if (!Number.isFinite(selectedSpread)) throw new Error("Invalid spread");
  const magnitude = Math.abs(selectedSpread);
  let cents = 100;
  if (market === "moneyline" && selectedSpread !== 0) {
    if (legacy) {
      const tier = magnitude < 5 ? 0 : magnitude < 10 ? 1 : magnitude < 15 ? 2 : magnitude < 20 ? 3 : 4;
      cents = (selectedSpread > 0 ? [140,200,300,525,600] : [85,70,60,55,50])[tier];
    } else {
      const ticks = Math.min(40, magnitude * 2);
      if (selectedSpread < 0) {
        cents = Math.round(ticks <= 5 ? 100 - 3 * ticks : 85 - (ticks - 5));
      } else {
        for (let i = 1; i < DOG_ANCHORS.length; i++) {
          const [hi, high] = DOG_ANCHORS[i];
          const [lo, low] = DOG_ANCHORS[i - 1];
          if (ticks <= hi) {
            cents = Math.round(low + (high - low) * (ticks - lo) / (hi - lo));
            break;
          }
        }
      }
    }
  }
  return cents * (isCfp ? 2 : 1) / 100;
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
