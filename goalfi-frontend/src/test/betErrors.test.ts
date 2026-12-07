import { describe, expect, it } from "vitest";
import { closedMarketMessage, finalBetErrorMessage, signBetClosedKind, signBetRejectionMessage, transportErrorMessage } from "@/lib/betErrors";
import { RiskEngineHttpError } from "@/services/riskEngine";

describe("transportErrorMessage", () => {
  it("explains a network failure instead of showing 'Failed to fetch'", () => {
    expect(transportErrorMessage(new TypeError("Failed to fetch"))).toMatch(/can't reach the betting service/i);
    expect(transportErrorMessage(new Error("Load failed"))).toMatch(/stake was not taken/i);
  });

  it("explains a server error, and leaves client errors to their own handling", () => {
    expect(transportErrorMessage(new RiskEngineHttpError(500, "Internal Server Error"))).toMatch(/having trouble/i);
    expect(transportErrorMessage(new RiskEngineHttpError(502, "Bad Gateway"))).toMatch(/having trouble/i);
    expect(transportErrorMessage(new RiskEngineHttpError(400, "Stake out of range"))).toBeNull();
    expect(transportErrorMessage(new Error("User rejected the request"))).toBeNull();
  });
});

describe("closedMarketMessage", () => {
  it("words the engine's lock message for a player", () => {
    expect(closedMarketMessage("Market locked: kickoff imminent")).toBe("Betting has closed on this match.");
    expect(closedMarketMessage("Insufficient balance")).toBeNull();
  });
});

describe("signBetClosedKind", () => {
  it("reads the closed codes off the 400 body, not the wording", () => {
    expect(signBetClosedKind(new RiskEngineHttpError(400, "x", { code: "MATCH_CLOSED", message: "anything" }))).toBe("match");
    expect(signBetClosedKind(new RiskEngineHttpError(400, "x", { code: "MARKET_CLOSED", reason: "SUSPENDED" }))).toBe("market");
  });

  it("is null for price conflicts, other errors and bodies without a code", () => {
    expect(signBetClosedKind(new RiskEngineHttpError(409, "x", { code: "PRICE_CHANGED", quotedOdds: 2100 }))).toBeNull();
    expect(signBetClosedKind(new RiskEngineHttpError(400, "Market locked: kickoff imminent"))).toBeNull();
    expect(signBetClosedKind(new Error("boom"))).toBeNull();
  });
});

describe("signBetRejectionMessage (QA #35, #53, #59)", () => {
  const refused = (code: string, message = "GoalFi Risk: Risk limit exceeded for match 123 (exposure 9000/8000)") =>
    new RiskEngineHttpError(409, message, { code, message });

  it("words a full match in our own text, naming Back", () => {
    for (const code of ["RISK_LIMIT_EXCEEDED", "FORWARD_BOOKING_FULL"]) {
      const text = signBetRejectionMessage(refused(code));
      expect(text).toBe("Not enough room on this match right now. Tap Back and lower your stake.");
    }
  });

  it.each(["INSUFFICIENT_LIQUIDITY", "UTILIZATION_TOO_HIGH", "VAULT_CAPACITY_EXCEEDED"])(
    "explains the pool limit for %s",
    (code) => {
      expect(signBetRejectionMessage(refused(code))).toMatch(/betting pool.*Your stake was not taken.*Tap Back/);
    },
  );

  it("points at Use suggested stake when the engine offered one", () => {
    expect(signBetRejectionMessage(refused("RISK_LIMIT_EXCEEDED"), { hasSuggestedStake: true })).toMatch(/Tap Use suggested stake/);
  });

  it("says betting is paused and nothing was charged for the engine's paused codes", () => {
    for (const code of ["VAULT_PAUSED", "BETTING_PAUSED"]) {
      expect(signBetRejectionMessage(refused(code, "Vault paused"))).toBe("Betting is paused. Nothing was charged. Tap Back and try again shortly.");
    }
  });

  it("replaces the engine's stake-range text with ours", () => {
    const text = signBetRejectionMessage(new RiskEngineHttpError(400, "GoalFi Risk: stake must be at most 500", { code: "STAKE_OUT_OF_RANGE" }));
    expect(text).toBe("Your stake is outside the allowed range. Tap Back and change your stake.");
  });

  it("leaves other errors to their own handling", () => {
    expect(signBetRejectionMessage(new RiskEngineHttpError(400, "x", { code: "MATCH_CLOSED" }))).toBeNull();
    expect(signBetRejectionMessage(new Error("boom"))).toBeNull();
  });
});

describe("finalBetErrorMessage", () => {
  it("never shows an engine 4xx's own text", () => {
    const e = new RiskEngineHttpError(422, "GoalFi Risk: something internal", { code: "SOMETHING_NEW" });
    expect(finalBetErrorMessage(e, e.message)).toBe("Your bet couldn't be placed. Tap Sign & Place Bet to try again.");
  });

  it("keeps a line the earlier mapping already wrote, and our own thrown text", () => {
    const e = new RiskEngineHttpError(400, "raw");
    expect(finalBetErrorMessage(e, "Betting has closed on this match.")).toBe("Betting has closed on this match.");
    const own = new Error('"A vs B" is in progress — betting is closed');
    expect(finalBetErrorMessage(own, own.message)).toBe(own.message);
  });

  it("never shows a selector", () => {
    expect(finalBetErrorMessage(new Error("x"), "reverted 0xdeadbeef")).toMatch(/Tap Sign & Place Bet/);
  });
});
