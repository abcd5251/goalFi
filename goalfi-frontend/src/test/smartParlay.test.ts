import { describe, expect, it } from "vitest";
import { isSmartParlayLive, smartParlayBundleLegs, toFeedSmartParlay } from "@/lib/smartParlay";
import type { FeedItem } from "@/types/domain";

const leg = (matchId: string, odds: number) => ({
  match: `Home ${matchId} vs Away ${matchId}`,
  pick: "Under 2.5",
  odds: odds as never,
  matchId,
  kickoffAt: "2026-09-30T18:00:00Z",
});

const item = (legs: ReturnType<typeof leg>[]): FeedItem =>
  ({ id: "smart-parlay-1", type: "ai-combo", parlayLegs: legs }) as FeedItem;

describe("isSmartParlayLive", () => {
  const expiresAt = "2026-09-30T17:00:00Z";

  it("is live before the earliest betting lock and dead from that instant", () => {
    expect(isSmartParlayLive(expiresAt, Date.parse("2026-09-30T16:59:59Z"))).toBe(true);
    expect(isSmartParlayLive(expiresAt, Date.parse(expiresAt))).toBe(false);
    expect(isSmartParlayLive(expiresAt, Date.parse("2026-10-01T00:00:00Z"))).toBe(false);
  });

  it("is not live when there is no usable expiry", () => {
    expect(isSmartParlayLive(undefined, 0)).toBe(false);
    expect(isSmartParlayLive("not a date", 0)).toBe(false);
  });
});

describe("smartParlayBundleLegs", () => {
  it("keeps API order, match IDs and the served x1000 prices untouched", () => {
    const legs = smartParlayBundleLegs(item([leg("11", 1940), leg("22", 2610), leg("33", 2140)]));
    expect(legs?.map((l) => l.matchId)).toEqual(["11", "22", "33"]);
    expect(legs?.map((l) => l.odds)).toEqual([1940, 2610, 2140]);
    expect(legs?.[0].kickoffTime).toBe(Date.parse("2026-09-30T18:00:00Z") / 1000);
  });

  it("refuses a leg count the signer would reject", () => {
    expect(smartParlayBundleLegs(item([leg("11", 1940), leg("22", 2610)]))).toBeNull();
  });

  it("refuses a leg with no match ID or price", () => {
    expect(smartParlayBundleLegs(item([leg("", 1940), leg("22", 2610), leg("33", 2140)]))).toBeNull();
    expect(smartParlayBundleLegs(item([leg("11", 0), leg("22", 2610), leg("33", 2140)]))).toBeNull();
  });
});

describe("toFeedSmartParlay", () => {
  const served = (legs: number) => ({
    parlay: {
      parlayId: "smp_1",
      title: "Multi-League 3-Leg Parlay",
      generatedAt: "2026-10-07T16:00:00Z",
      expiresAt: "2026-10-09T18:44:00Z",
      combinedOdds: 13870,
      estimatedHitProbability: 0.0712,
      riskLevel: "high",
      legs: Array.from({ length: legs }, (_, i) => ({
        matchId: String(100 + i),
        homeTeam: "Lens",
        awayTeam: "Lyon",
        league: "Ligue 1",
        leagueId: 61,
        kickoffAt: "2026-10-09T18:45:00Z",
        bettingClosesAt: "2026-10-09T18:44:00Z",
        market: "ou",
        selection: "under",
        selectionLabel: "Under 2.5",
        line: "2.5",
        odds: 2610,
        tier: "SS",
        valueCoefficient: 1.7,
        pai: 0.65,
      })),
    },
  });

  it("turns the served parlay into a buyable card at the served x1000 prices", () => {
    const [card] = toFeedSmartParlay(served(3) as never);
    expect(card.aiOdds).toBe(13870);
    expect(card.parlayLegs).toHaveLength(3);
    expect(card.parlayHitProbability).toBe(0.0712);
    expect(card.parlayRiskLevel).toBe("high");
    expect(smartParlayBundleLegs(card)).toHaveLength(3);
  });

  it("is empty when no parlay is served", () => {
    expect(toFeedSmartParlay({ parlay: null } as never)).toEqual([]);
  });
});
