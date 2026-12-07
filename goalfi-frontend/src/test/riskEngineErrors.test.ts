import { afterEach, describe, expect, it, vi } from "vitest";
import { RiskEngineHttpError, claimGoalFaucet, parseSignBetConflict, parseStakeCounterOffer, signBet } from "@/services/riskEngine";

function stubResponse(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: false,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("risk-engine error surfacing", () => {
  it("joins the array of field errors NestJS class-validator returns", async () => {
    // The DTO validation pipe answers with `message: string[]`; assigning that straight
    // to an Error rendered "a,b,c" in the bet error banner.
    stubResponse(400, {
      statusCode: 400,
      error: "Bad Request",
      message: [
        'Invalid marketType "TOTAL_GOALS". Expected one of: MATCH_ODDS_1X2, OVER_UNDER, HANDICAP, CUSTOM (or enum 0–3)',
        "lineValue is required for OVER_UNDER markets",
      ],
    });

    await expect(
      signBet({
        ticketId: "1",
        user: "0x1111111111111111111111111111111111111111",
        matchIds: ["101"],
        amount: "50",
        odds: "2.5",
        marketType: "OVER_UNDER",
        selectionIndex: "0",
        lineValue: "0",
        kickoffTimes: ["1779475440"],
        isParlay: false,
      }),
    ).rejects.toThrow(/Invalid marketType "TOTAL_GOALS".*; lineValue is required for OVER_UNDER markets/);
  });

  it("keeps a plain string message untouched", async () => {
    stubResponse(400, { statusCode: 400, message: "Parlay bets require exactly 3 or 5 matches" });

    await expect(claimGoalFaucet("0x1111111111111111111111111111111111111111")).rejects.toThrow(
      "Parlay bets require exactly 3 or 5 matches",
    );
  });

  it("exposes the faucet cooldown from a 429 so the button can count down", async () => {
    stubResponse(429, {
      statusCode: 429,
      message: "Already claimed. Try again in 7h.",
      retryAfterSeconds: 25_200,
    });

    const error = await claimGoalFaucet("0x1111111111111111111111111111111111111111").catch((e) => e);

    expect(error).toBeInstanceOf(RiskEngineHttpError);
    expect((error as RiskEngineHttpError).status).toBe(429);
    expect((error as RiskEngineHttpError).retryAfterSeconds).toBe(25_200);
  });

  it("falls back to a status-based message when the body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 502,
        json: async () => {
          throw new Error("not json");
        },
      })),
    );

    await expect(claimGoalFaucet("0x1111111111111111111111111111111111111111")).rejects.toThrow(
      "Risk engine error (502)",
    );
  });
});

describe("parseSignBetConflict", () => {
  const conflict = (body: unknown) => new RiskEngineHttpError(409, "conflict", body);

  it("reads ODDS_CHANGED from the engine's latest quote", () => {
    expect(
      parseSignBetConflict(
        conflict({
          code: "ODDS_CHANGED",
          message: "odds moved",
          latest: {
            combinedOddsScaled: 5200,
            legs: [
              { matchId: 101, odds: 2 },
              { matchId: 102, odds: 2.6 },
            ],
          },
        }),
      ),
    ).toEqual({
      code: "ODDS_CHANGED",
      totalOdds: 5200,
      legOdds: [
        { matchId: "101", odds: 2000 },
        { matchId: "102", odds: 2600 },
      ],
    });
  });

  it("drops the per-leg list unless every leg has a usable price", () => {
    expect(
      parseSignBetConflict(
        conflict({ code: "ODDS_CHANGED", latest: { combinedOddsScaled: 5200, legs: [{ matchId: 1, odds: 2 }, { matchId: 2 }] } }),
      ),
    ).toEqual({ code: "ODDS_CHANGED", totalOdds: 5200 });
  });

  it("reads PAYOUT_CAPPED amounts as human USDC without float drift", () => {
    expect(
      parseSignBetConflict(
        conflict({ code: "PAYOUT_CAPPED", latest: { estimatedPayout: 50000, maxEffectiveStake: 92.6574 } }),
      ),
    ).toEqual({ code: "PAYOUT_CAPPED", cappedPayout: 50_000_000_000n, maxEffectiveStake: 92_657_400n });
  });

  it("reads a single bet's PRICE_CHANGED with the price the engine would sign now", () => {
    expect(parseSignBetConflict(conflict({ code: "PRICE_CHANGED", message: "moved", quotedOdds: 2100 }))).toEqual({
      code: "PRICE_CHANGED",
      quotedOdds: 2100,
    });
  });

  it("keeps PRICE_CHANGED without a usable price as a conflict with no price", () => {
    expect(parseSignBetConflict(conflict({ code: "PRICE_CHANGED", quotedOdds: null }))).toEqual({ code: "PRICE_CHANGED" });
    expect(parseSignBetConflict(conflict({ code: "PRICE_CHANGED" }))).toEqual({ code: "PRICE_CHANGED" });
  });

  it("does not treat the new 400 closed codes as price conflicts", () => {
    expect(parseSignBetConflict(new RiskEngineHttpError(400, "x", { code: "MATCH_CLOSED" }))).toBeNull();
    expect(parseSignBetConflict(new RiskEngineHttpError(400, "x", { code: "MARKET_CLOSED", reason: "suspended" }))).toBeNull();
  });

  it("ignores other statuses, other codes and non-engine errors", () => {
    expect(parseSignBetConflict(new RiskEngineHttpError(400, "x", { code: "ODDS_CHANGED" }))).toBeNull();
    expect(parseSignBetConflict(conflict({ code: "SAME_MATCH" }))).toBeNull();
    expect(parseSignBetConflict(new Error("boom"))).toBeNull();
  });
});


describe("stake counter offers", () => {
  it.each(["FORWARD_BOOKING_FULL", "RISK_LIMIT_EXCEEDED", "PAYOUT_CAPPED"])("reads %s in human USDC", (code) => {
    expect(parseStakeCounterOffer(new RiskEngineHttpError(409, "Capacity full", {
      code, counterOffer: { maxStake: "47.92" },
    }))).toBe(47_920_000n);
  });

  it.each([null, { maxStake: "0" }, { maxStake: "0.009" }, { maxStake: "invalid" }])("rejects unusable offers %j", (counterOffer) => {
    expect(parseStakeCounterOffer(new RiskEngineHttpError(409, "Capacity full", {
      code: "FORWARD_BOOKING_FULL", counterOffer,
    }))).toBeNull();
  });

  it("reads a single's PAYOUT_CAPPED as both a cap conflict and a stake offer", () => {
    const error = new RiskEngineHttpError(409, "Max payout reached", {
      code: "PAYOUT_CAPPED", message: "Max payout reached", counterOffer: { maxStake: "3127.41" },
    });
    expect(parseSignBetConflict(error)).toEqual({ code: "PAYOUT_CAPPED" });
    expect(parseStakeCounterOffer(error)).toBe(3_127_410_000n);
  });

  it("ignores unrelated conflicts", () => {
    expect(parseStakeCounterOffer(new RiskEngineHttpError(409, "Other", {
      code: "ODDS_CHANGED", counterOffer: { maxStake: "20" },
    }))).toBeNull();
  });
});
