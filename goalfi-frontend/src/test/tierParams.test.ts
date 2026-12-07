import { describe, expect, it } from "vitest";
import { PROVISIONAL_NOTE, isProvisional, tier1Offer, tier2Offer } from "@/lib/tierParams";
import type { EsGoalTierParams } from "@/services/riskEngine";

/**
 * The live `/esgoal/params` payload (Token doc §9.1.2–9.1.3, §VII).
 *
 * The value that matters here is `termCoefficients["1"] = 0.35`. Tier 2A's headline rate is 5%,
 * but the award is `min(locked × coefficient × rate, cap)` — so at Tier 2A's own minimum, a
 * 1-year lock of $500, the rate is 1.75% and the award is $8.75. Not $25.
 */
const PARAMS: EsGoalTierParams = {
  provisional: true,
  provisionalNote: "still to be calibrated",
  tier1: {
    label: "First deposit bonus",
    poolTokens: 15_000_000,
    oneTime: true,
    minDepositUsd: 100,
    rateBps: 100,
    ratePct: 1,
    capUsd: 100,
    formula: "min(firstDepositUsd × rate, cap)",
    summary: "Deposit $100 or more, earn 1% in esGOAL, up to $100",
    example: { depositUsd: 100, awardUsd: 1 },
  },
  tier2A: {
    label: "First lock bonus",
    poolTokens: 30_000_000,
    oneTime: true,
    minLockUsd: 500,
    minTermYears: 1,
    rateBps: 500,
    ratePct: 5,
    capUsd: 500,
    termCoefficients: { "1": 0.35, "2": 0.6, "3": 0.8, "4": 1 },
    formula: "min(lockedUsd × termCoefficient(termYears) × rate, cap)",
    summary: "Lock $500 or more for 1+ year(s), earn up to 5% in esGOAL, up to $500",
    example: { lockedUsd: 500, termYears: 1, termCoefficient: 0.35, awardUsd: 8.75 },
  },
  tier2B: { label: "Lock weight boost", oneTime: false, uncapped: true, summary: "…" },
  tier3: {
    label: "Ongoing LP rewards",
    poolTokens: 255_000_000,
    oneTime: false,
    years: 4,
    apyCeilingBps: 2000,
    apyCeilingPct: 20,
    summary: "…",
  },
  cadence: {
    accrual: "daily",
    payout: "weekly",
    payoutSchedule: "Tuesday 03:00 UTC",
    nextBatchAt: 1_789_441_200,
    awardCondition: "Awarded at the weekly batch.",
  },
  isRealYield: false,
};

describe("tier1Offer", () => {
  /** A flat rate with no coefficient, so the headline IS achievable at the minimum. */
  it("states the threshold, rate and cap from the engine", () => {
    const offer = tier1Offer(PARAMS);
    expect(offer.headline).toContain("$100 or more");
    expect(offer.headline).toContain("1%");
    expect(offer.headline).toContain("up to $100");
    expect(offer.example).toBe("A $100 first deposit earns $1.");
    // Nothing scales, so there is nothing to caveat.
    expect(offer.scalingNote).toBeNull();
  });

  it("follows the engine when the parameters change", () => {
    const offer = tier1Offer({
      ...PARAMS,
      tier1: {
        ...PARAMS.tier1,
        minDepositUsd: 250,
        ratePct: 2,
        capUsd: 300,
        example: { depositUsd: 250, awardUsd: 5 },
      },
    });
    expect(offer.headline).toContain("$250 or more");
    expect(offer.headline).toContain("2%");
    expect(offer.headline).toContain("up to $300");
    expect(offer.example).toContain("$5");
  });
});

describe("tier2Offer", () => {
  /**
   * The whole reason this module exists. Putting "5%" beside "$500, 1 year" quotes a rate that
   * combination cannot earn — the coefficient makes it 1.75%.
   */
  it("never states the headline rate as achievable", () => {
    const offer = tier2Offer(PARAMS);
    expect(offer.headline).toContain("up to 5%");
    expect(offer.headline).toMatch(/scaled by how long/i);
    expect(offer.headline).not.toMatch(/earn 5% of/);
  });

  it("prices the minimum combination at its real rate", () => {
    const offer = tier2Offer(PARAMS);
    expect(offer.example).toContain("$500 locked for 1 year earns $8.75");
    expect(offer.example).toContain("that's 1.75%, not 5%");
  });

  it("names the term the headline rate actually needs", () => {
    expect(tier2Offer(PARAMS).scalingNote).toBe("The full 5% needs a 4-year lock.");
  });

  /** When the minimum term already earns the full rate there is nothing to scale up to. */
  it("makes no scaling claim when the minimum already earns the headline", () => {
    const offer = tier2Offer({
      ...PARAMS,
      tier2A: {
        ...PARAMS.tier2A,
        minTermYears: 4,
        termCoefficients: { "4": 1 },
        example: { lockedUsd: 500, termYears: 4, termCoefficient: 1, awardUsd: 25 },
      },
    });
    expect(offer.scalingNote).toBeNull();
  });

  /** A coefficient table with no full-rate term must not invent one. */
  it("makes no scaling claim when no term reaches the headline", () => {
    const offer = tier2Offer({
      ...PARAMS,
      tier2A: { ...PARAMS.tier2A, termCoefficients: { "1": 0.35, "2": 0.6 } },
    });
    expect(offer.scalingNote).toBeNull();
  });

  it("omits the example rather than printing a zero award", () => {
    const offer = tier2Offer({
      ...PARAMS,
      tier2A: {
        ...PARAMS.tier2A,
        example: { lockedUsd: 500, termYears: 1, termCoefficient: 0, awardUsd: 0 },
      },
    });
    expect(offer.example).toBeNull();
  });
});

describe("isProvisional", () => {
  it("is true while §VII has not settled the values", () => {
    expect(isProvisional(PARAMS)).toBe(true);
    expect(PROVISIONAL_NOTE).toMatch(/calibrat/i);
  });

  it("is false only when the engine explicitly says so", () => {
    expect(isProvisional({ ...PARAMS, provisional: false })).toBe(false);
  });

  /** An engine that omits the flag is treated as provisional — the safer of the two errors. */
  it("assumes provisional when the flag is missing", () => {
    expect(isProvisional(null)).toBe(true);
    expect(isProvisional(undefined)).toBe(true);
  });
});
