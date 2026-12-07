import { afterEach, describe, expect, it } from "vitest";
import { buildParlayQuoteRequest } from "@/lib/parlayQuoteRequest";
import { parlayErrorMessage } from "@/lib/parlayErrors";
import { DEFAULT_PARLAY_MARKETS, setAllowedParlayMarkets } from "@/lib/parlayUtils";
import type { ParlayLeg } from "@/types/domain";

const leg = (id: string, matchId: string, selection: string): ParlayLeg => ({
  id,
  matchId,
  matchLabel: "Home FC vs Away FC",
  selection,
  odds: 2000,
});

afterEach(() => {
  setAllowedParlayMarkets(DEFAULT_PARLAY_MARKETS);
});

describe("buildParlayQuoteRequest", () => {
  it("sends each leg's own pick and the exact stake", () => {
    const result = buildParlayQuoteRequest(
      [leg("a", "101", "Over 2.5"), leg("b", "102", "Home FC Win"), leg("c", "103", "Under 3.5")],
      12_500_000n,
      [],
      5200,
    );
    expect(result).toEqual({
      ok: true,
      request: {
        selections: [
          { matchId: 101, marketType: "OVER_UNDER", selectionIndex: 0, lineValue: 2.5 },
          { matchId: 102, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0 },
          { matchId: 103, marketType: "OVER_UNDER", selectionIndex: 1, lineValue: 3.5 },
        ],
        stake: 12.5,
        quotedCombinedOdds: 5200,
      },
    });
  });

  it("asks for no quote without a stake", () => {
    expect(buildParlayQuoteRequest([leg("a", "101", "Over 2.5")], 0n, [])).toEqual({ ok: false, reason: "NO_STAKE" });
  });

  it("refuses a leg whose side cannot be told, rather than quoting a guess", () => {
    const result = buildParlayQuoteRequest([leg("a", "101", "Mystery pick")], 1_000_000n, []);
    expect(result).toMatchObject({ ok: false, reason: "AMBIGUOUS_LEG" });
  });

  it("refuses a market the engine has not opened for parlays", () => {
    setAllowedParlayMarkets(["MATCH_ODDS_1X2"]);
    const result = buildParlayQuoteRequest([leg("a", "101", "Over 2.5")], 1_000_000n, []);
    expect(result).toMatchObject({ ok: false, reason: "MARKET_NOT_ALLOWED" });
  });
});

describe("parlayErrorMessage", () => {
  it("passes the engine's stake limits through without its prefix", () => {
    expect(parlayErrorMessage("STAKE_OUT_OF_RANGE", "GoalFi Risk: stake must be at least 1")).toBe(
      "Stake out of range: stake must be at least 1",
    );
  });

  it("has a message for every code", () => {
    for (const code of [
      "LEG_COUNT_INVALID",
      "SAME_MATCH",
      "MARKET_NOT_ALLOWED",
      "MARKET_CLOSED",
      "MATCH_CLOSED",
      "ODDS_STALE",
      "ODDS_INVALID",
      "STAKE_OUT_OF_RANGE",
      "FORWARD_BOOKING_FULL",
      "PARLAY_LEGS_MISMATCH",
    ] as const) {
      expect(parlayErrorMessage(code).length).toBeGreaterThan(10);
    }
  });
});
