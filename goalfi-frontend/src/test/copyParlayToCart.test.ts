import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/store/useAppStore";
import type { ParlayLeg } from "@/types/domain";

/** Parlay spec F-P1: "Copy Bet" puts the bundle in the cart and lands on Trade's Parlay segment. */
const leg = (matchId: string, selection = "Home Win"): ParlayLeg => ({
  id: `leg-${matchId}-${selection}`,
  matchId,
  matchLabel: `Match ${matchId}`,
  selection,
  odds: 1500,
});

describe("copyParlayToCart", () => {
  beforeEach(() => {
    useAppStore.setState({ parlayCart: [leg("99")], activeTab: 0, requestedTradeSegment: null });
  });

  it("replaces the cart with the bundle and asks Trade for the Parlay segment", () => {
    useAppStore.getState().copyParlayToCart([leg("1"), leg("2"), leg("3")]);
    const state = useAppStore.getState();

    expect(state.parlayCart.map((l) => l.matchId)).toEqual(["1", "2", "3"]);
    expect(state.activeTab).toBe(2);
    expect(state.requestedTradeSegment).toBe("Parlay");
  });

  it("keeps one pick per match and stops at the largest allowed leg count", () => {
    useAppStore.getState().copyParlayToCart([
      leg("1"),
      leg("1", "Over 2.5"),
      leg("2"),
      leg("3"),
      leg("4"),
      leg("5"),
      leg("6"),
    ]);

    expect(useAppStore.getState().parlayCart.map((l) => l.matchId)).toEqual(["1", "2", "3", "4", "5"]);
  });
});
