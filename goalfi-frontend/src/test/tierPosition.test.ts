import { describe, expect, it } from "vitest";
import { formatBatchTime, tier1AwaitingBatch, tierNote, tierPositionView } from "@/lib/tierPosition";
import type {
  EsGoalPositionResponse,
  EsGoalTierAward,
  Line3StatusResponse,
} from "@/services/riskEngine";

/**
 * Token doc §9.1.2–9.1.4. Every case here is about what the UI is NOT allowed to claim.
 *
 * This module decides the STATE, never the amount — `tierParams.ts` owns the figures, read
 * from `/esgoal/params` so they follow the engine when §VII's values are tuned. What stays
 * true here is that an unearned tier carries no award: the pool can be exhausted, in which
 * case `awardOneTime` silently pays nothing, so only a granted award is ever a number.
 */

const award = (over: Partial<EsGoalTierAward> = {}): EsGoalTierAward => ({
  awardedAt: 1_787_693_762,
  amountWei: (120n * 10n ** 18n).toString(),
  amountTokens: 120,
  rewardUsd: 12,
  basisUsd: 1200,
  termYears: 0,
  ...over,
});

const position = (over: Partial<EsGoalPositionResponse> = {}): EsGoalPositionResponse => ({
  wallet: "0xabc0000000000000000000000000000000000001",
  tier1: null,
  tier2: null,
  tier3: {
    weightUsd: 1500,
    principalUsd: 1000,
    veGoalUsd: 500,
    m: 1,
    networkWeightUsd: 150_000,
    sharePercent: 1,
    networkWeightAsOf: 1_787_693_762,
  },
  pending: { accruedWei: "0", accruedTokens: 0 },
  nextBatchAt: 1_788_000_000,
  currentEpoch: 5,
  ...over,
});

const status = (
  tier1Remaining: number,
  tier2Remaining: number,
): Line3StatusResponse =>
  ({
    line: 3,
    label: "Token incentive",
    isRealYield: false,
    pools: {
      totalTokens: 300_000_000,
      tier1: { capTokens: 15_000_000, paidTokens: 0, remainingTokens: tier1Remaining },
      tier2: { capTokens: 30_000_000, paidTokens: 0, remainingTokens: tier2Remaining },
      tier3: { capTokens: 255_000_000, distributedTokens: 0, remainingTokens: 255_000_000 },
    },
    distributedTokens: 0,
    remainingTokens: 300_000_000,
    progressPercent: 0,
    rate: { dailyTargetTokens: 174_657.5, carriedTokens: 0, apyCeilingPercent: 20 },
    cadence: { accrual: "daily", payout: "weekly", unlockDays: 365 },
    currentEpoch: 5,
  }) as unknown as Line3StatusResponse;

describe("tierPositionView tier states", () => {
  it("is available when the pool has room and nothing was awarded", () => {
    const view = tierPositionView(position(), status(15_000_000, 30_000_000));
    expect(view.tiers.map((t) => t.state)).toEqual(["available", "available"]);
    // Availability must not carry an amount — there is no honest one to carry.
    expect(view.tiers.every((t) => t.award === null)).toBe(true);
  });

  it("is earned, with the amount, once the batch has granted it", () => {
    const view = tierPositionView(
      position({ tier1: award() }),
      status(15_000_000, 30_000_000),
    );
    expect(view.tiers[0].state).toBe("earned");
    expect(view.tiers[0].award?.amountTokens).toBe(120);
    // The other tier is untouched by the first one being earned.
    expect(view.tiers[1].state).toBe("available");
  });

  it("is pool-empty when the tier's cap is consumed", () => {
    const view = tierPositionView(position(), status(0, 30_000_000));
    expect(view.tiers[0].state).toBe("pool-empty");
    expect(view.tiers[1].state).toBe("available");
  });

  /**
   * An exhausted cap must not erase someone's record: the award was paid out of that pool, so
   * it stands whatever is left.
   */
  it("keeps an earned award visible even after the pool empties", () => {
    const view = tierPositionView(position({ tier1: award() }), status(0, 0));
    expect(view.tiers[0].state).toBe("earned");
    expect(view.tiers[0].award?.amountTokens).toBe(120);
  });

  /** An unreadable pool is not an empty one, and it is not an available one either. */
  it("is unknown when the pool figures are unreadable", () => {
    expect(tierPositionView(position(), null).tiers[0].state).toBe("unknown");
  });

  /** A zero-amount record is not an award — the engine writes nothing when it pays nothing. */
  it("does not treat a zero-amount record as earned", () => {
    const view = tierPositionView(
      position({ tier1: award({ amountWei: "0", amountTokens: 0 }) }),
      status(15_000_000, 30_000_000),
    );
    expect(view.tiers[0].state).toBe("available");
  });
});

/**
 * `nextBatchAt` is derived from the clock alone, so the engine returns a Tuesday whether or not
 * the programme was ever started. Presenting it on a dormant programme would promise a payout
 * date. `networkWeightAsOf` is the last accrual, so it is the honest liveness signal.
 */
describe("tierPositionView liveness", () => {
  it("suppresses the batch date until an accrual has actually run", () => {
    const view = tierPositionView(
      position({
        tier3: { ...position().tier3, networkWeightAsOf: null, sharePercent: null },
      }),
      status(15_000_000, 30_000_000),
    );
    expect(view.producing).toBe(false);
    expect(view.nextBatchAt).toBeNull();
  });

  it("reports the batch date once the programme is producing", () => {
    const view = tierPositionView(position(), status(15_000_000, 30_000_000));
    expect(view.producing).toBe(true);
    expect(view.nextBatchAt).toBe(1_788_000_000);
  });

  it("flags a wallet with no Tier 3 weight, so nothing accruing is explained", () => {
    const view = tierPositionView(
      position({ tier3: { ...position().tier3, weightUsd: 0 } }),
      status(15_000_000, 30_000_000),
    );
    expect(view.noWeight).toBe(true);
  });

  it("does not call a weighted wallet weightless", () => {
    expect(tierPositionView(position(), status(1, 1)).noWeight).toBe(false);
  });

  /** `sharePercent` is null until an accrual caches a network figure — not zero. */
  it("keeps an uncached share null rather than reading it as 0%", () => {
    const view = tierPositionView(
      position({ tier3: { ...position().tier3, sharePercent: null } }),
      status(1, 1),
    );
    expect(view.sharePercent).toBeNull();
  });
});

describe("tierNote", () => {
  const noteFor = (state: string) => {
    const view = tierPositionView(
      state === "earned" ? position({ tier1: award() }) : position(),
      state === "pool-empty" ? status(0, 0) : state === "unknown" ? null : status(1, 1),
    );
    return tierNote(view.tiers[0]);
  };

  /** The anti-churn rule is the one thing an LP must hear BEFORE depositing. */
  it("states the batch condition on an available tier", () => {
    expect(noteFor("available")).toMatch(/still in place when it runs/i);
  });

  it("makes no promise once the pool is spent", () => {
    const note = noteFor("pool-empty");
    expect(note).toMatch(/fully distributed/i);
    expect(note).not.toMatch(/can earn|will earn|awarded at/i);
  });

  it("promises nothing while the pool is unreadable", () => {
    expect(noteFor("unknown")).toMatch(/cannot be confirmed/i);
  });
});

describe("formatBatchTime", () => {
  it("renders nothing for a suppressed batch date", () => {
    expect(formatBatchTime(null)).toBeNull();
  });

  it("renders a date for a real one", () => {
    expect(formatBatchTime(1_788_000_000)).toBeTruthy();
  });
});

/** QA #86: when a withdrawal now could cost the wallet its pending Tier 1 award. */
describe("tier1AwaitingBatch", () => {
  const room = status(15_000_000, 30_000_000);

  it("is true for a depositor with Tier 1 still available while the programme produces", () => {
    expect(tier1AwaitingBatch(position(), room)).toBe(true);
  });

  it("is false once Tier 1 has been granted", () => {
    expect(tier1AwaitingBatch(position({ tier1: award() }), room)).toBe(false);
  });

  it("is false when the wallet has no principal deposited", () => {
    const base = position();
    expect(tier1AwaitingBatch(position({ tier3: { ...base.tier3, principalUsd: 0 } }), room)).toBe(false);
  });

  it("is false while the programme is dormant", () => {
    const base = position();
    expect(
      tier1AwaitingBatch(position({ tier3: { ...base.tier3, networkWeightAsOf: null } }), room),
    ).toBe(false);
  });

  it("is false when the Tier 1 pool is empty or unreadable, or there is no position", () => {
    expect(tier1AwaitingBatch(position(), status(0, 30_000_000))).toBe(false);
    expect(tier1AwaitingBatch(position(), null)).toBe(false);
    expect(tier1AwaitingBatch(null, room)).toBe(false);
  });
});
