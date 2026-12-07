import { describe, expect, it } from "vitest";
import {
  buildSignBetPayloadFromUi,
  parseSignBetPayloadInput,
  resolveBetContextFromResponse,
  type SignBetResponse,
} from "@/services/riskEngine";

/**
 * `odds` on this payload is the quoted integer, scaled x1000 (2750 = 2.75) — the same
 * value `placeBet.odds` takes on-chain. It is forwarded unmodified; the frontend must
 * never rescale it, because the number the user was quoted is the number that settles.
 * `stake` stays a decimal string so it never round-trips through float64.
 */
const overTwoFive = { marketType: "OVER_UNDER", selectionIndex: 0, lineValue: "2.5", odds: 1850 };
const homeWin = { marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0, odds: 1600 };
const awayMinusOneHalf = { marketType: "HANDICAP", selectionIndex: 1, lineValue: "-1.5", odds: 2400 };

describe("sign-bet payload helpers", () => {
  it("maps a single UI bet into the v6 sign-bet payload", () => {
    const payload = buildSignBetPayloadFromUi({
      ticketId: "987654321000000000",
      user: "0x1111111111111111111111111111111111111111",
      legs: [{ matchId: "101", kickoffTime: "1779475440" }],
      stake: "50",
      odds: 2750,
      marketType: "MATCH_ODDS_1X2",
      selectionIndex: 0,
      lineValue: 0,
      isParlay: false,
    });

    expect(payload).toEqual({
      ticketId: "987654321000000000",
      user: "0x1111111111111111111111111111111111111111",
      matchIds: ["101"],
      amount: "50",
      odds: "2750",
      marketType: "MATCH_ODDS_1X2",
      selectionIndex: "0",
      lineValue: "0",
      kickoffTimes: ["1779475440"],
      isParlay: false,
    });
  });

  it("maps a parlay UI bet into the v6 sign-bet payload", () => {
    const payload = buildSignBetPayloadFromUi({
      ticketId: "123456789",
      user: "0x2222222222222222222222222222222222222222",
      legs: [
        { matchId: "101", kickoffTime: "1779475440", pick: overTwoFive },
        { matchId: "102", kickoffTime: "1779476440", pick: homeWin },
      ],
      stake: "12.34",
      odds: 5120,
      marketType: "OVER_UNDER",
      selectionIndex: 1,
      lineValue: 250,
      isParlay: true,
    });

    expect(payload.matchIds).toEqual(["101", "102"]);
    expect(payload.kickoffTimes).toEqual(["1779475440", "1779476440"]);
    expect(payload.amount).toBe("12.34");
    expect(payload.odds).toBe("5120");
    expect(payload.marketType).toBe("OVER_UNDER");
    expect(payload.selectionIndex).toBe("1");
    expect(payload.lineValue).toBe("250");
    expect(payload.isParlay).toBe(true);
  });

  it("sends each parlay leg's own pick as legs[], in matchIds order", () => {
    const payload = buildSignBetPayloadFromUi({
      ticketId: "123456789",
      user: "0x2222222222222222222222222222222222222222",
      legs: [
        { matchId: "101", kickoffTime: "1779475440", pick: overTwoFive },
        { matchId: "102", kickoffTime: "1779476440", pick: homeWin },
        { matchId: "103", kickoffTime: "1779477440", pick: awayMinusOneHalf },
      ],
      stake: "10",
      odds: 7110,
      marketType: "OVER_UNDER",
      selectionIndex: 0,
      lineValue: "2.5",
      isParlay: true,
    });

    expect(payload.legs).toEqual([
      { matchId: "101", marketType: "OVER_UNDER", selectionIndex: "0", lineValue: "2.5", odds: 1850 },
      { matchId: "102", marketType: "MATCH_ODDS_1X2", selectionIndex: "0", lineValue: "0", odds: 1600 },
      { matchId: "103", marketType: "HANDICAP", selectionIndex: "1", lineValue: "-1.5", odds: 2400 },
    ]);
    // The DTO checks legs[].odds with @IsNumber and no transform: a string would 400.
    expect(payload.legs?.every((leg) => typeof leg.odds === "number")).toBe(true);
  });

  it("refuses a parlay leg with no pick, which could only ever go to manual review", () => {
    expect(() =>
      buildSignBetPayloadFromUi({
        ticketId: "123456789",
        user: "0x2222222222222222222222222222222222222222",
        legs: [
          { matchId: "101", kickoffTime: "1779475440", pick: overTwoFive },
          { matchId: "102", kickoffTime: "1779476440" },
          { matchId: "103", kickoffTime: "1779477440", pick: homeWin },
        ],
        stake: "10",
        odds: 5000,
        marketType: "OVER_UNDER",
        isParlay: true,
      }),
    ).toThrow(/legs\[1\] has no pick/);
  });

  it("sends no legs[] for a single — its pick is the ticket's", () => {
    const payload = buildSignBetPayloadFromUi({
      ticketId: "1",
      user: "0x1111111111111111111111111111111111111111",
      legs: [{ matchId: "101", kickoffTime: "1779475440", pick: homeWin }],
      stake: "5",
      odds: 1600,
      marketType: "MATCH_ODDS_1X2",
      isParlay: false,
    });

    expect(payload).not.toHaveProperty("legs");
  });

  it("rejects a zero stake so amount=0 can never reach the chain", () => {
    expect(() =>
      buildSignBetPayloadFromUi({
        ticketId: "123456789",
        user: "0x2222222222222222222222222222222222222222",
        legs: [
          { matchId: "101", kickoffTime: "1779475440" },
          { matchId: "102", kickoffTime: "1779476440" },
        ],
        stake: "0",
        odds: 5120,
        marketType: "OVER_UNDER",
        isParlay: true,
      }),
    ).toThrow(/stake/i);
  });

  it("rejects a non-numeric or negative stake", () => {
    const base = {
      ticketId: "123456789",
      user: "0x2222222222222222222222222222222222222222" as const,
      legs: [{ matchId: "101", kickoffTime: "1779475440" }],
      odds: 2500,
      marketType: "MATCH_ODDS_1X2",
      isParlay: false,
    };

    expect(() => buildSignBetPayloadFromUi({ ...base, stake: "-5" })).toThrow(/stake/i);
    expect(() => buildSignBetPayloadFromUi({ ...base, stake: "abc" })).toThrow(/stake/i);
  });

  it("validates parsed sign-bet payloads", () => {
    const parsed = parseSignBetPayloadInput({
      user: "0x3333333333333333333333333333333333333333",
      matchIds: [101, "102"],
      amount: "50000000",
      odds: "4100",
      marketType: "MATCH_ODDS_1X2",
      kickoffTimes: ["1779475440", 1779476440],
      isParlay: true,
    }, {
      defaultTicketId: "777",
    });

    expect(parsed.ticketId).toBe("777");
    expect(parsed.matchIds).toEqual(["101", "102"]);
    expect(parsed.kickoffTimes).toEqual(["1779475440", "1779476440"]);
  });

  it("rejects non-string marketType payloads", () => {
    expect(() =>
      parseSignBetPayloadInput({
        ticketId: "1",
        user: "0x3333333333333333333333333333333333333333",
        matchIds: [101],
        amount: "50000000",
        odds: "2000",
        marketType: 0,
        kickoffTimes: ["1779475440"],
        isParlay: false,
      }),
    ).toThrow(/marketType must be a string/);
  });

  it("rejects mismatched matchIds and kickoffTimes", () => {
    expect(() =>
      parseSignBetPayloadInput({
        ticketId: "1",
        user: "0x3333333333333333333333333333333333333333",
        matchIds: [101, 102],
        amount: "50000000",
        odds: "2000",
        marketType: "MATCH_ODDS_1X2",
        kickoffTimes: ["1779475440"],
        isParlay: true,
      }),
    ).toThrow(/kickoffTimes length must match matchIds length/);
  });

  it("maps string marketType responses to contract enum values", () => {
    const response: SignBetResponse = {
      signature: "0x111111111111111111111111111111111111111111111111111111111111111111",
      expiration: "1779477440",
      contractParams: {
        ticketId: "42",
        matchIds: ["101"],
        amount: "50000000",
        odds: "2750",
        marketType: "MATCH_ODDS_1X2",
        selectionIndex: "2",
        lineValue: "0",
        expiration: "1779477440",
        isParlay: false,
      },
    };

    const ctx = resolveBetContextFromResponse(response);

    expect(ctx.marketType).toBe(0);
    expect(ctx.selectionIndex).toBe(2);
    expect(ctx.ticketId).toBe(42n);
    expect(ctx.amount).toBe(50000000n);
  });

  it("refuses a signed message whose market differs from the pick the user made", () => {
    // The engine defaults unrecognised market keys to 0 (1X2). Placing that
    // signature would store an Over/Under stake as a match-result ticket.
    const response: SignBetResponse = {
      signature: "0x111111111111111111111111111111111111111111111111111111111111111111",
      expiration: "1779477440",
      contractParams: {
        ticketId: "42",
        matchIds: ["101"],
        amount: "50000000",
        odds: "2882",
        marketType: "0",
        selectionIndex: "0",
        lineValue: "3500",
        expiration: "1779477440",
        isParlay: false,
      },
    };

    expect(() =>
      resolveBetContextFromResponse(response, { marketType: 1, selectionIndex: 0, lineValue: 3500n }),
    ).toThrow(/market/i);
  });

  it("accepts a signed message that matches the requested market", () => {
    const response: SignBetResponse = {
      signature: "0x111111111111111111111111111111111111111111111111111111111111111111",
      expiration: "1779477440",
      contractParams: {
        ticketId: "42",
        matchIds: ["101"],
        amount: "50000000",
        odds: "2882",
        marketType: "1",
        selectionIndex: "0",
        lineValue: "3500",
        expiration: "1779477440",
        isParlay: false,
      },
    };

    const ctx = resolveBetContextFromResponse(response, { marketType: 1, selectionIndex: 0, lineValue: 3500n });

    expect(ctx.marketType).toBe(1);
    expect(ctx.lineValue).toBe(3500n);
  });

  it("sends the human-readable line so the engine's 1000× scaling lands on the right line", () => {
    const payload = buildSignBetPayloadFromUi({
      ticketId: "987654321000000000",
      user: "0x1111111111111111111111111111111111111111",
      legs: [{ matchId: "101", kickoffTime: "1779475440" }],
      stake: "50",
      odds: 2880,
      marketType: "OVER_UNDER",
      selectionIndex: 0,
      lineValue: "3.5",
      isParlay: false,
    });

    expect(payload.marketType).toBe("OVER_UNDER");
    expect(payload.lineValue).toBe("3.5");
  });

  it("rejects market keys the risk engine would silently downgrade to 1X2", () => {
    expect(() =>
      buildSignBetPayloadFromUi({
        ticketId: "1",
        user: "0x1111111111111111111111111111111111111111",
        legs: [{ matchId: "101", kickoffTime: "1779475440" }],
        stake: "50",
        odds: 2500,
        marketType: "TOTAL_GOALS",
        isParlay: false,
      }),
    ).toThrow(/marketType/i);
  });
});

describe("quoted odds pass through /sign-bet unmodified", () => {
  const base = {
    ticketId: "1",
    user: "0x1111111111111111111111111111111111111111" as const,
    legs: [{ matchId: "101", kickoffTime: "1779475440" }],
    stake: "100",
    marketType: "MATCH_ODDS_1X2",
    isParlay: false,
  };

  it("forwards the scaled integer verbatim", () => {
    expect(buildSignBetPayloadFromUi({ ...base, odds: 2780 }).odds).toBe("2780");
    expect(buildSignBetPayloadFromUi({ ...base, odds: 11710 }).odds).toBe("11710");
  });

  it("rejects a value that is neither a quoted integer nor a legal decimal", () => {
    expect(() => buildSignBetPayloadFromUi({ ...base, odds: 0 })).toThrow(/odds/i);
    expect(() => buildSignBetPayloadFromUi({ ...base, odds: 1 })).toThrow(/odds/i);
  });

  it("keeps a fractional stake exact instead of floating it", () => {
    expect(buildSignBetPayloadFromUi({ ...base, stake: "0.07", odds: 2780 }).amount).toBe("0.07");
  });
});
