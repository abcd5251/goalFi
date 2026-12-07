import type { ParlayQuote } from "@/services/riskEngine";
import type { ParlayLeg } from "@/types/domain";

/**
 * The cart with each leg's price replaced by the engine's current one (x1000), or null when
 * nothing moved. The cart's legs keep the price from when they were added; writing the live
 * price back is what makes the stake sheet and the confirmation screen show it too.
 */
export function applyQuoteOddsToCart(
  cart: readonly ParlayLeg[],
  quote: Pick<ParlayQuote, "legs">,
): ParlayLeg[] | null {
  const live = new Map(quote.legs.map((l) => [String(l.matchId), Math.round(l.odds * 1000)]));
  let changed = false;
  const next = cart.map((leg) => {
    const odds = live.get(String(leg.matchId));
    if (odds === undefined || odds === leg.odds) return leg;
    changed = true;
    return { ...leg, odds };
  });
  return changed ? next : null;
}
