import { describe, it, expect } from "vitest";
import { buildBetHistoryEntries, inferMarketLabel } from "@/lib/betHistory";
import type { ProfileBetsResponse } from "@/lib/api";

/**
 * Shape mirrors a live `GET /vault/v6/risk-engine/profile/bets/:wallet` response
 * (verified Aug 3 2026) after `normalizeRiskEngineBets`.
 */
const response: ProfileBetsResponse = {
  active: {
    singles: [
      { ticketId: "1", match: "Match #101", selection: "Home Win", odds: 2750, stake: 49500000n, potentialPayout: 136125000n, status: "pending" },
    ],
    parlays: [
      { ticketId: "2", match: "3-Leg Parlay", legs: 3, legsWon: 1, odds: 16780, stake: 9900000n, potentialPayout: 166122000n, status: "pending", matchIds: ["1589423", "1589424", "1591937"] },
    ],
  },
  finished: {
    singles: [
      { ticketId: "999608684844", match: "Ferencvarosi TC vs Vojvodina", selection: "Ferencvarosi TC Win", odds: 1390, stake: 9900000n, potentialPayout: 13761000n, status: "won" },
      { ticketId: "923926217373", match: "Vestri vs Qarabag", selection: "Vestri Win", odds: 15500, stake: 9900000n, potentialPayout: 153450000n, status: "lost" },
    ],
    parlays: [
      { ticketId: "555", match: "Combined Odds", legs: 3, odds: 8000, stake: 10000000n, potentialPayout: 80000000n, status: "refunded", matchIds: ["1", "2", "3"] },
    ],
  },
};

describe("buildBetHistoryEntries", () => {
  it("only includes settled bets", () => {
    const entries = buildBetHistoryEntries(response);
    expect(entries.map((entry) => entry.id)).toEqual(["999608684844", "923926217373", "555"]);
  });

  it("reports profit, not payout, on a win", () => {
    const [won] = buildBetHistoryEntries(response);
    expect(won.outcome).toBe("won");
    expect(won.amount).toBe(3861000n); // 13.761 payout − 9.9 stake, in USDC base units
    expect(won.payout).toBe(13761000n);
    expect(won.stake).toBe(9900000n);
  });

  it("reports the lost stake as a negative amount with no payout", () => {
    const lost = buildBetHistoryEntries(response)[1];
    expect(lost.outcome).toBe("lost");
    expect(lost.amount).toBe(-9900000n);
    expect(lost.payout).toBe(0n);
  });

  it("returns the stake on a refund and badges it REFUNDED", () => {
    const refunded = buildBetHistoryEntries(response)[2];
    expect(refunded.outcome).toBe("refunded");
    expect(refunded.amount).toBe(10000000n);
    expect(refunded.payout).toBe(10000000n);
    expect(refunded.typeLabel).toBe("REFUNDED");
    expect(refunded.isParlay).toBe(true);
  });

  it("labels parlays by leg count", () => {
    const entries = buildBetHistoryEntries({
      ...response,
      finished: {
        singles: [],
        parlays: [{ ...response.finished.parlays[0], status: "won", potentialPayout: 80000000n }],
      },
    });
    expect(entries[0].typeLabel).toBe("3-Leg");
  });

  it("omits placedAt — the endpoint carries no placement timestamp", () => {
    expect(buildBetHistoryEntries(response).every((entry) => entry.placedAt === undefined)).toBe(true);
  });

  it("returns an empty list when bets haven't loaded", () => {
    expect(buildBetHistoryEntries(null)).toEqual([]);
  });
});

describe("inferMarketLabel", () => {
  it("recognises over/under selections", () => {
    expect(inferMarketLabel("Over 2.5 Goals")).toBe("O/U");
    expect(inferMarketLabel("Under 1.5")).toBe("O/U");
  });

  it("recognises handicap selections", () => {
    expect(inferMarketLabel("Barcelona -1.5")).toBe("HANDICAP");
    expect(inferMarketLabel("Asian Handicap +0.25")).toBe("HANDICAP");
  });

  it("falls back to 1x2 for match-result selections", () => {
    expect(inferMarketLabel("Vestri Win")).toBe("1x2");
    expect(inferMarketLabel("Draw")).toBe("1x2");
  });

  it("returns a neutral badge for a missing selection", () => {
    expect(inferMarketLabel("")).toBe("BET");
  });

  it("carries a single's selection and odds so its detail screen can show them", () => {
    const [won, lost] = buildBetHistoryEntries(response);
    expect(won.selection).toBe("Ferencvarosi TC Win");
    expect(won.odds).toBe(1390);
    expect(lost.selection).toBe("Vestri Win");
    expect(lost.odds).toBe(15500);
  });
});
