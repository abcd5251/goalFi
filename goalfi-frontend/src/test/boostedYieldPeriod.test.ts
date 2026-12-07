import { describe, expect, it } from "vitest";
import {
  boostedYieldPeriod,
  formatPeriodRange,
  proratedExplanation,
} from "@/lib/boostedYieldPeriod";
import type { DividendDistribution } from "@/services/riskEngine";

/**
 * Dashboard v9's "Lock boosted yield · this period" — "$18.60 · 82% paid out · Annualized
 * reference 9.2%", built from one persisted round (B5).
 *
 * §5.6 settles the entitlement and the haircut at distribution time, so every figure here is a
 * fact about that round, frozen. None of it may be recomputed from a live rate: doing so would
 * let a later Line ① move silently rewrite what an LP was told they were paid last week.
 */
const WEEK = 7 * 86_400;
const END = 1_788_604_800;

const round = (over: Partial<DividendDistribution> = {}): DividendDistribution => ({
  amountUsd: 18.6,
  token: "USDC",
  atUnix: END,
  roundId: 4021,
  tx: "0xabc",
  claimed: true,
  entitlementUsd: 22.68,
  haircutApplied: true,
  haircutRatio: 0.82,
  periodStartUnix: END - WEEK,
  periodEndUnix: END,
  ...over,
});

describe("boostedYieldPeriod", () => {
  it("reads the newest round, not the first", () => {
    const period = boostedYieldPeriod([
      round({ atUnix: END - WEEK, amountUsd: 9.1 }),
      round({ atUnix: END, amountUsd: 18.6 }),
    ]);
    expect(period?.paidUsd).toBe(18.6);
  });

  it("surfaces what was paid, what was owed, and the share between them", () => {
    const period = boostedYieldPeriod([round()]);
    expect(period?.paidUsd).toBe(18.6);
    expect(period?.entitlementUsd).toBe(22.68);
    expect(period?.paidOutPercent).toBeCloseTo(82, 6);
    expect(period?.prorated).toBe(true);
    expect(period?.periodDays).toBe(7);
  });

  /** A full payout is 100%, not a missing value — the distinction drives the badge colour. */
  it("keeps a fully-covered round at 100% rather than blanking it", () => {
    const period = boostedYieldPeriod([
      round({ haircutRatio: 1, haircutApplied: false, amountUsd: 22.68 }),
    ]);
    expect(period?.paidOutPercent).toBe(100);
    expect(period?.prorated).toBe(false);
  });

  /**
   * Trust the engine's flag over inferring from the ratio: a rounding tail can leave the ratio
   * a hair under 1 on a round that was actually paid in full.
   */
  it("takes prorated from the engine's flag, not from the ratio", () => {
    const period = boostedYieldPeriod([round({ haircutRatio: 0.9999, haircutApplied: false })]);
    expect(period?.prorated).toBe(false);
  });

  it("annualizes over the round's own bounds against the LP's principal", () => {
    // 18.60 on 1,000 principal over 7 days -> 0.0186 * (365/7) ≈ 0.9698
    const period = boostedYieldPeriod([round()], 1000);
    expect(period?.annualizedReference).toBeCloseTo((18.6 / 1000) * (365 / 7), 6);
  });

  /** A return needs a denominator. Without a principal there is no honest rate to state. */
  it("refuses to annualize without a principal", () => {
    expect(boostedYieldPeriod([round()], null)?.annualizedReference).toBeNull();
    expect(boostedYieldPeriod([round()], 0)?.annualizedReference).toBeNull();
  });

  /** Nor without real bounds — guessing a window would invent precision. */
  it("refuses to annualize without period bounds", () => {
    const period = boostedYieldPeriod(
      [round({ periodStartUnix: null, periodEndUnix: null })],
      1000,
    );
    expect(period?.periodDays).toBeNull();
    expect(period?.annualizedReference).toBeNull();
    // The payout itself still renders — it needs no denominator.
    expect(period?.paidUsd).toBe(18.6);
  });

  /** Rounds distributed before the engine persisted §5.6's audit trail. */
  it("degrades cleanly on a legacy round with no haircut data", () => {
    const period = boostedYieldPeriod([
      round({ entitlementUsd: null, haircutApplied: null, haircutRatio: null }),
    ]);
    expect(period?.paidOutPercent).toBeNull();
    expect(period?.entitlementUsd).toBeNull();
    expect(period?.prorated).toBe(false);
    expect(period?.paidUsd).toBe(18.6);
  });

  it("is null when no round has ever paid", () => {
    expect(boostedYieldPeriod([])).toBeNull();
    expect(boostedYieldPeriod(undefined)).toBeNull();
  });
});

describe("formatPeriodRange", () => {
  it("renders the window a payout covers", () => {
    expect(formatPeriodRange(boostedYieldPeriod([round()])!)).toMatch(/–/);
  });

  it("renders nothing when the round has no bounds", () => {
    const period = boostedYieldPeriod([round({ periodStartUnix: null, periodEndUnix: null })])!;
    expect(formatPeriodRange(period)).toBeNull();
  });
});

describe("proratedExplanation", () => {
  /** v9's "Why 82%, not full" — it must blame network-wide demand, not the LP. */
  it("names the network-wide cause when the pool fell short", () => {
    const note = proratedExplanation(boostedYieldPeriod([round()])!)!;
    expect(note).toMatch(/more than the dividend pool/i);
    expect(note).toMatch(/nobody reached their full entitlement/i);
  });

  it("says nothing when the round paid in full", () => {
    const period = boostedYieldPeriod([round({ haircutApplied: false, haircutRatio: 1 })])!;
    expect(proratedExplanation(period)).toBeNull();
  });
});
