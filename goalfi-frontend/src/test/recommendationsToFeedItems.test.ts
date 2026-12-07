import { describe, expect, it } from "vitest";
import { recommendationsToFeedItems } from "@/lib/smartParlay";

const parlay = {
  parlayId: "smp_1",
  title: "3-Leg Parlay",
  legs: [
    { matchId: "1", homeTeam: "A", awayTeam: "B", league: "L", leagueId: 1, kickoffAt: "2026-10-28T19:45:00.000Z", bettingClosesAt: "2026-10-28T19:44:00.000Z", market: "1x2", selection: "home", line: null, selectionLabel: "A win", odds: 1800, tier: "safe" },
  ],
  combinedOdds: 1800,
  generatedAt: "2026-10-28T10:00:00.000Z",
  expiresAt: "2026-10-28T19:44:00.000Z",
};

describe("recommendationsToFeedItems", () => {
  it("turns a smart_parlay recommendation into an ai-combo card", () => {
    const [item] = recommendationsToFeedItems([{ type: "smart_parlay", parlay } as never]);
    expect(item.type).toBe("ai-combo");
    expect(item.id).toBe("smart-parlay-smp_1");
  });

  it("skips unknown types and tolerates absence", () => {
    expect(recommendationsToFeedItems([{ type: "mystery" }])).toEqual([]);
    expect(recommendationsToFeedItems(undefined)).toEqual([]);
  });
});
