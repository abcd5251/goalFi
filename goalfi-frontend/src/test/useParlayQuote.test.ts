import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useParlayQuote } from "@/hooks/useParlayQuote";
import * as riskEngine from "@/services/riskEngine";
import type { ParlayQuote } from "@/services/riskEngine";
import type { ParlayLeg } from "@/types/domain";

// A plain function behind the mock, not a vi.fn: the spy would keep its own copy of every
// rejected promise and report it as unhandled, failing a test that handled the error.
const stub = vi.hoisted(() => ({
  calls: [] as unknown[][],
  responses: [] as Array<() => Promise<unknown>>,
  fallback: undefined as undefined | (() => Promise<unknown>),
}));

vi.mock("@/services/riskEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/riskEngine")>()),
  postParlayQuote: (...args: unknown[]) => {
    stub.calls.push(args);
    const next = stub.responses.shift() ?? stub.fallback;
    return next ? next() : Promise.resolve(undefined);
  },
}));

const post = {
  get mock() {
    return { calls: stub.calls };
  },
  reset() {
    stub.calls.length = 0;
    stub.responses.length = 0;
    stub.fallback = undefined;
  },
  resolveOnce: (value: unknown) => void stub.responses.push(() => Promise.resolve(value)),
  rejectOnce: (error: unknown) => void stub.responses.push(() => Promise.reject(error)),
  resolveAlways: (value: unknown) => void (stub.fallback = () => Promise.resolve(value)),
  rejectAlways: (error: unknown) => void (stub.fallback = () => Promise.reject(error)),
};

// Captured from dev.goalfi.io/vault/v6/risk-engine/parlay/quote on 2026-10-12.
const quote = (overrides: Partial<ParlayQuote> = {}): ParlayQuote => ({
  legs: [
    { matchId: 1556099, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0, odds: 2.22 },
    { matchId: 1556092, marketType: "MATCH_ODDS_1X2", selectionIndex: 2, lineValue: 0, odds: 1.97 },
    { matchId: 1556100, marketType: "MATCH_ODDS_1X2", selectionIndex: 2, lineValue: 0, odds: 1.7 },
  ],
  combinedOddsScaled: 7434,
  displayOdds: 7.43,
  stake: 10,
  theoreticalPayout: 74.34,
  maxPayout: 4144.771039,
  capped: false,
  estimatedPayout: 74.34,
  estimatedNetProfit: 64.34,
  maxEffectiveStake: 557.542512,
  expiresAt: 1_791_821_408,
  ...overrides,
});

const legs: ParlayLeg[] = [
  { id: "a", matchId: "1556099", matchLabel: "Shimizu S-pulse vs Gamba Osaka", selection: "Shimizu S-pulse Win", odds: 2220 },
  { id: "b", matchId: "1556092", matchLabel: "JEF United Chiba vs Yokohama F. Marinos", selection: "Yokohama F. Marinos Win", odds: 1970 },
  { id: "c", matchId: "1556100", matchLabel: "Tokyo Verdy vs FC Tokyo", selection: "FC Tokyo Win", odds: 1700 },
];
const matches = [
  { id: "1556099", homeTeam: "Shimizu S-pulse", awayTeam: "Gamba Osaka" },
  { id: "1556092", homeTeam: "JEF United Chiba", awayTeam: "Yokohama F. Marinos" },
  { id: "1556100", homeTeam: "Tokyo Verdy", awayTeam: "FC Tokyo" },
] as never;

const render = (stake: bigint) =>
  renderHook(
    ({ stakeBaseUnits }) =>
      useParlayQuote({ legs, stakeBaseUnits, matches, enabled: true, refreshSeconds: 12 }),
    { initialProps: { stakeBaseUnits: stake } },
  );

beforeEach(() => post.reset());

describe("useParlayQuote", () => {
  it("stays idle without a stake and asks nothing", async () => {
    const { result } = render(0n);
    expect(result.current.status).toBe("idle");
    await new Promise((r) => setTimeout(r, 450));
    expect(post.mock.calls).toHaveLength(0);
  });

  it("sends each leg's pick and the stake, and exposes the engine's figures", async () => {
    post.resolveAlways(quote());
    const { result } = render(10_000_000n);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(post.mock.calls[0][0]).toMatchObject({
      stake: 10,
      selections: [
        { matchId: 1556099, marketType: "MATCH_ODDS_1X2", selectionIndex: 0 },
        { matchId: 1556092, marketType: "MATCH_ODDS_1X2", selectionIndex: 2 },
        { matchId: 1556100, marketType: "MATCH_ODDS_1X2", selectionIndex: 2 },
      ],
    });
    expect(result.current.status === "ready" && result.current.quote.estimatedPayout).toBe(74.34);
  });

  it("holds the old figures behind pendingQuote when the engine says ODDS_CHANGED", async () => {
    post.resolveOnce(quote());
    const { result, rerender } = render(10_000_000n);
    await waitFor(() => expect(result.current.status).toBe("ready"));

    const moved = quote({
      combinedOddsScaled: 6900,
      legs: quote().legs.map((leg, i) => (i === 0 ? { ...leg, odds: 2.06 } : leg)),
    });
    post.rejectOnce(
      new riskEngine.RiskEngineHttpError(409, "odds moved", { code: "ODDS_CHANGED", message: "odds moved", latest: moved }),
    );
    // A new stake asks again, carrying the odds the player last saw.
    rerender({ stakeBaseUnits: 11_000_000n });

    await waitFor(() => {
      const s = result.current;
      expect(s.status === "ready" && s.pendingQuote?.combinedOddsScaled).toBe(6900);
    });
    expect(post.mock.calls[1][0]).toMatchObject({ quotedCombinedOdds: 7434 });
    // The price the player agreed to is untouched until they accept.
    expect(result.current.status === "ready" && result.current.quote.combinedOddsScaled).toBe(7434);

    act(() => result.current.acceptPending());
    expect(result.current.status === "ready" && result.current.quote.combinedOddsScaled).toBe(6900);
    expect(result.current.status === "ready" && result.current.legChanges).toEqual({ "1556099": "down" });
  });

  it("counts the quote down from its arrival: at 0 it is expired and asked for again (#31)", async () => {
    post.resolveOnce(quote());
    // The re-quote hangs, so the expired state is what the player sees meanwhile.
    stub.fallback = () => new Promise(() => {});
    const { result } = renderHook(() =>
      useParlayQuote({ legs, stakeBaseUnits: 10_000_000n, matches, enabled: true, refreshSeconds: 12, ttlSeconds: 0.3 }),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.expired).toBe(false);

    await waitFor(() => expect(result.current.expired).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(post.mock.calls.length).toBeGreaterThanOrEqual(2), { timeout: 3000 });
  });

  it("a fresh quote clears the expiry", async () => {
    post.resolveOnce(quote());
    post.resolveOnce(quote({ combinedOddsScaled: 7500 }));
    stub.fallback = () => new Promise(() => {});
    const { result } = renderHook(() =>
      useParlayQuote({ legs, stakeBaseUnits: 10_000_000n, matches, enabled: true, refreshSeconds: 12, ttlSeconds: 0.3 }),
    );
    await waitFor(() => expect(result.current.status === "ready" && result.current.quote.combinedOddsScaled).toBe(7500), { timeout: 3000 });
    expect(result.current.expired).toBe(false);
  });

  it("ODDS_STALE says the odds are updating and can be retried", async () => {
    post.rejectOnce(new riskEngine.RiskEngineHttpError(409, "stale", { code: "ODDS_STALE", message: "stale" }));
    post.resolveOnce(quote());
    const { result } = render(10_000_000n);
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.status === "error" && result.current.code).toBe("ODDS_STALE");
    expect(result.current.status === "error" && result.current.message).toBe("Odds are updating, please try again shortly.");

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("turns an engine error code into a player message", async () => {
    post.rejectAlways(
      new riskEngine.RiskEngineHttpError(400, "match 1: FIXTURE_NOT_PRICED", { code: "MARKET_CLOSED", message: "match 1: FIXTURE_NOT_PRICED" }),
    );
    const { result } = render(10_000_000n);
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.status === "error" && result.current.message).toMatch(/market.*suspended/i);
  });

  it("reports unavailable on a 404 so the caller can fall back", async () => {
    post.rejectAlways(new riskEngine.RiskEngineHttpError(404, "not found", {}));
    const { result } = render(10_000_000n);
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
  });
});
