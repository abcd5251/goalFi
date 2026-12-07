import { describe, expect, it } from "vitest";
import { applyQuoteOddsToCart } from "@/lib/parlayCartOdds";
import type { ParlayLeg } from "@/types/domain";

const leg = (matchId: string, odds: number): ParlayLeg => ({
  id: `l${matchId}`, matchId, matchLabel: `M${matchId}`, selection: "Home Win", odds,
});
const q = (odds: Record<number, number>) => ({
  legs: Object.entries(odds).map(([m, o]) => ({ matchId: Number(m), marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0, odds: o })),
});

describe("applyQuoteOddsToCart", () => {
  it("rewrites a leg whose engine price moved (patched 1.90 -> 10.00)", () => {
    const cart = [leg("1", 1900), leg("2", 2950)];
    const next = applyQuoteOddsToCart(cart, q({ 1: 10, 2: 2.95 }));
    expect(next).not.toBe(cart);
    expect(next![0].odds).toBe(10000);
    expect(next![1]).toBe(cart[1]);
  });
  it("returns null when nothing moved, so no store write or re-render loop", () => {
    const cart = [leg("1", 1900)];
    expect(applyQuoteOddsToCart(cart, q({ 1: 1.9 }))).toBeNull();
  });
  it("ignores quote legs that are not in the cart", () => {
    expect(applyQuoteOddsToCart([leg("1", 1900)], q({ 9: 3 }))).toBeNull();
  });
});
