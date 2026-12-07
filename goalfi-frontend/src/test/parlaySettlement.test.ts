import { describe, expect, it } from "vitest";
import {
  parlayDisplayPayout,
  parlaySettlementNote,
  parseParlayLegResult,
  settledParlayPayout,
  summarizeParlaySettlement,
} from "@/lib/parlaySettlement";
import { parseParlayLegDetails } from "@/lib/parlayLegDetails";
import { buildBetHistoryEntries } from "@/lib/betHistory";
import type { ProfileBetsResponse } from "@/lib/api";
import { normalizeRiskEngineBets } from "@/lib/profileBets";

/**
 * Parlay spec §5 / §6, against risk-engine ADR-006. Per-leg results and the paid /
 * repriced payouts are served by `/profile/bets` since risk-engine #105.
 */
const usdc = (value: number) => BigInt(Math.round(value * 1_000_000));

describe("summarizeParlaySettlement — the spec's three scenarios", () => {
  it("§5.1: settles lost as soon as one leg loses, with a leg still unplayed", () => {
    const summary = summarizeParlaySettlement(
      [
        { odds: 1650, result: "won" },
        { odds: 1800, result: "lost" },
        { odds: 1200, result: "pending" },
      ],
    );
    expect(summary.kind).toBe("lost-early");
    expect(parlaySettlementNote(summary)).toMatch(/without waiting/);
  });

  it("§5.2: drops a cancelled leg and reprices on the rest", () => {
    const summary = summarizeParlaySettlement(
      [
        { odds: 1850, result: "won" },
        { odds: 1600, result: "void" },
        { odds: 1750, result: "won" },
      ],
    );
    expect(summary).toMatchObject({ kind: "repriced-won", droppedLegIndexes: [1], validLegCount: 2 });
    expect(summary.originalOdds).toBe(5180);
    // 1.85 × 1.75 = 3.2375. The app truncates displayed odds (see lib/odds.ts); the spec
    // mock rounds to 3.24. The payout itself is not rounded at all — see below.
    expect(summary.repricedOdds).toBe(3230);
  });

  it("§5.3 / V3.2 §1.1: below the minimum after drops is a repriced win on what remains — no force-settle", () => {
    const summary = summarizeParlaySettlement(
      [
        { odds: 1450, result: "won" },
        { odds: 1650, result: "void" },
        { odds: 2100, result: "void" },
      ],
    );
    expect(summary).toMatchObject({ kind: "repriced-won", validLegCount: 1, repricedOdds: 1450 });
    expect(parlaySettlementNote(summary)).toMatch(/repriced on the remaining leg\./);
  });
});

describe("summarizeParlaySettlement — edge cases", () => {
  it("a lost leg alongside a cancelled one is still lost (Kami's required case)", () => {
    const summary = summarizeParlaySettlement(
      [
        { odds: 1500, result: "lost" },
        { odds: 1600, result: "void" },
        { odds: 1700, result: "won" },
      ],
    );
    expect(summary.kind).toBe("lost");
  });

  it("every leg cancelled is a full refund of the stake, not a settlement", () => {
    const summary = summarizeParlaySettlement(
      [
        { odds: 1500, result: "void" },
        { odds: 1600, result: "void" },
        { odds: 1700, result: "void" },
      ],
    );
    expect(summary.kind).toBe("all-void");
  });

  it("is unknown — so nothing new renders — while any leg has no result", () => {
    expect(summarizeParlaySettlement([{ odds: 1500, result: "won" }, { odds: 1600 }]).kind).toBe("unknown");
    expect(parlaySettlementNote(summarizeParlaySettlement([{ odds: 1500 }]))).toBeNull();
  });

  it("is still pending when some legs won and the rest are unplayed", () => {
    expect(
      summarizeParlaySettlement([{ odds: 1500, result: "won" }, { odds: 1600, result: "pending" }]).kind,
    ).toBe("pending");
  });
});

describe("settled payout", () => {
  it("prefers what the engine paid, then the engine's repriced figure, then the bare slip — never computes one", () => {
    expect(settledParlayPayout({ potentialPayout: usdc(51.8), paid: usdc(32.37), repriced: usdc(32.375) })).toEqual({
      amount: usdc(32.37),
      source: "engine",
    });
    expect(settledParlayPayout({ potentialPayout: usdc(51.8), repriced: usdc(32.375) })).toEqual({
      amount: usdc(32.375),
      source: "repriced",
    });
    expect(settledParlayPayout({ potentialPayout: usdc(51.8) })).toEqual({ amount: usdc(51.8), source: "slip" });
  });
});

describe("reading per-leg results off the wire", () => {
  it("accepts the likely field names and vocabularies", () => {
    expect(["won", "WIN", "lost", "dropped", "Cancelled", "postponed", "waiting"].map(parseParlayLegResult)).toEqual([
      "won",
      "won",
      "lost",
      "void",
      "void",
      "void",
      "pending",
    ]);
    expect(parseParlayLegResult("settled")).toBeUndefined();
  });

  it("keeps the recorded picks when a leg has no result, rather than dropping the list", () => {
    const legs = parseParlayLegDetails([
      { matchId: 1, match: "A vs B", selection: "Home Win", odds: 1650, status: "won" },
      { matchId: 2, match: "C vs D", selection: "Over 2.5", odds: 1800 },
    ]);
    expect(legs?.map((leg) => leg.result)).toEqual(["won", undefined]);
  });
});

describe("bet history payout on a repriced win", () => {
  const history = (paidPayout?: bigint, repricedPayout?: bigint): ProfileBetsResponse => ({
    active: { singles: [], parlays: [] },
    finished: {
      singles: [],
      parlays: [
        {
          ticketId: "950000000002",
          match: "",
          legs: 3,
          odds: 5180,
          stake: usdc(10),
          potentialPayout: usdc(51.8),
          status: "won",
          matchIds: ["1", "2", "3"],
          legDetails: [
            { matchId: "1", match: "Man United vs X", selection: "Man United Win", odds: 1850, result: "won" },
            { matchId: "2", match: "Arsenal vs Y", selection: "Arsenal Win", odds: 1600, result: "void" },
            { matchId: "3", match: "Real Madrid vs Z", selection: "Over 2.5", odds: 1750, result: "won" },
          ],
          ...(paidPayout !== undefined ? { paidPayout } : {}),
          ...(repricedPayout !== undefined ? { repricedPayout } : {}),
        },
      ],
    },
  });

  it("shows what the engine paid when it is served", () => {
    expect(buildBetHistoryEntries(history(usdc(32.37)))[0].payout).toBe(usdc(32.37));
  });

  it("otherwise shows the engine's repriced figure instead of the full slip", () => {
    expect(buildBetHistoryEntries(history(undefined, usdc(32.375)))[0].payout).toBe(usdc(32.375));
  });

  it("never computes a repriced payout itself: with neither figure served it shows the slip", () => {
    expect(buildBetHistoryEntries(history())[0].payout).toBe(usdc(51.8));
  });
});

/**
 * risk-engine #105 (2026-09-30): `paidOut` (what settlement paid, human USDC),
 * `repricedPayout` (open ticket with a void leg) and `legDetails[].status`.
 * The payload below is the engine's own shape, not a hand-normalised one.
 */
describe("the #105 /profile/bets fields", () => {
  const wire = {
    active: {
      singles: [],
      parlays: [
        {
          ticketId: "950000000003",
          amount: 10_000_000,
          odds: 5180,
          potentialPayout: 51.8,
          repricedPayout: 32.375,
          status: "active",
          isParlay: true,
          matchIds: [1, 2, 3],
          legDetails: [
            { matchId: 1, match: "A vs B", selection: "A Win", odds: 1850, status: "won" },
            { matchId: 2, match: "C vs D", selection: "C Win", odds: 1600, status: "void" },
            { matchId: 3, match: "E vs F", selection: "Over 2.5", odds: 1750, status: "pending" },
          ],
        },
      ],
    },
    finished: {
      singles: [],
      parlays: [
        { ticketId: "950000000001", amount: 10_000_000, odds: 5180, potentialPayout: 51.8, paidOut: 0, status: "lost", isParlay: true, matchIds: [1, 2, 3] },
        { ticketId: "950000000002", amount: 10_000_000, odds: 5180, potentialPayout: 51.8, paidOut: 32.37, status: "won", isParlay: true, matchIds: [1, 2, 3] },
      ],
    },
  } as unknown as Parameters<typeof normalizeRiskEngineBets>[0];

  const bets = normalizeRiskEngineBets(wire);

  it("reads each leg's status", () => {
    expect(bets.active.parlays[0].legDetails?.map((leg) => leg.result)).toEqual(["won", "void", "pending"]);
  });

  it("shows what an open ticket with a void leg can now pay, not the slip", () => {
    expect(parlayDisplayPayout(bets.active.parlays[0])).toBe(usdc(32.375));
  });

  it("shows what settlement paid on a won ticket", () => {
    expect(bets.finished.parlays[1].paidPayout).toBe(usdc(32.37));
    expect(parlayDisplayPayout(bets.finished.parlays[1])).toBe(usdc(32.37));
    expect(buildBetHistoryEntries(bets).find((entry) => entry.id === "950000000002")?.payout).toBe(usdc(32.37));
  });

  it("keeps a lost ticket's paidOut of 0 without treating it as a payout", () => {
    expect(bets.finished.parlays[0].paidPayout).toBe(0n);
    expect(parlayDisplayPayout(bets.finished.parlays[0])).toBe(usdc(51.8));
  });
});
