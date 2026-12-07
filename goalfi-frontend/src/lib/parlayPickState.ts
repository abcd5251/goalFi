import { encodeBetMarket, type BetMarketContext } from "@/lib/betMarketEncoding";
import type { ParlayLeg } from "@/types/domain";

/**
 * How one odds button renders while a parlay is being built — parlay spec §3 and §8
 * ("anti-correlation"). A parlay takes one pick per match, so once a match has a leg in
 * the cart that leg's option is SELECTED and every other option on the same match, in
 * every market, is DISABLED. Tapping the selected option again removes it.
 */
export type ParlayPickState = "normal" | "selected" | "disabled";

/**
 * Two labels name the same pick when they encode to the same market, side and line —
 * "Barcelona Win" and "Home Win" are one pick on Barcelona's home match, and "Over 2.5"
 * and "Over 3.5" are two. Without team context a team-named label cannot be attributed,
 * so it only matches itself verbatim rather than being guessed.
 */
function isSamePick(a: string, b: string, context?: BetMarketContext): boolean {
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  const left = encodeBetMarket(a, context);
  const right = encodeBetMarket(b, context);
  if (left.ambiguous || right.ambiguous) return false;
  return (
    left.marketTypeKey === right.marketTypeKey &&
    left.selectionIndex === right.selectionIndex &&
    left.lineValue === right.lineValue
  );
}

/** The cart's leg on this match, if there is one. */
export function cartLegForMatch(cart: readonly ParlayLeg[], matchId: string): ParlayLeg | undefined {
  return cart.find((leg) => String(leg.matchId) === String(matchId));
}

/** The spec §8 pseudocode, for one option: selected, blocked by another pick, or free. */
export function parlayPickState(
  cart: readonly ParlayLeg[],
  matchId: string,
  selection: string,
  context?: BetMarketContext,
): ParlayPickState {
  const leg = cartLegForMatch(cart, matchId);
  if (!leg) return "normal";
  return isSamePick(leg.selection, selection, context) ? "selected" : "disabled";
}

export type ParlayPickToggle =
  | { kind: "added"; legs: ParlayLeg[] }
  | { kind: "removed"; legs: ParlayLeg[]; removed: ParlayLeg }
  | { kind: "conflict"; existing: ParlayLeg };

/**
 * The cart after tapping `leg`: the same pick again deselects it, a different pick on a
 * match that already has one is refused (the UI greys those out, so this is the guard,
 * not the interaction), and anything else is added. Leg-count limits are the caller's —
 * see `canAddLeg`.
 */
export function toggleParlayPick(
  cart: readonly ParlayLeg[],
  leg: ParlayLeg,
  context?: BetMarketContext,
): ParlayPickToggle {
  const existing = cartLegForMatch(cart, leg.matchId);
  if (!existing) return { kind: "added", legs: [...cart, leg] };
  if (isSamePick(existing.selection, leg.selection, context)) {
    return { kind: "removed", legs: cart.filter((candidate) => candidate.id !== existing.id), removed: existing };
  }
  return { kind: "conflict", existing };
}
