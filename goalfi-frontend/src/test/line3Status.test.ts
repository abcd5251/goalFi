import { describe, expect, it } from "vitest";
import { formatPoolTokens, line3View } from "@/lib/line3Status";
import type { Line3StatusResponse } from "@/services/riskEngine";

/**
 * Line ③'s phases. Every interesting one of them shows a zero somewhere, which is exactly why
 * the phase is derived rather than inferred by the reader from the numbers.
 */

const status = (over: Partial<Line3StatusResponse> = {}): Line3StatusResponse => ({
  line: 3,
  label: "Token incentive",
  isRealYield: false,
  pools: {
    totalTokens: 300_000_000,
    tier1: { capTokens: 15_000_000, paidTokens: 0, remainingTokens: 15_000_000 },
    tier2: { capTokens: 30_000_000, paidTokens: 0, remainingTokens: 30_000_000 },
    tier3: { capTokens: 255_000_000, distributedTokens: 0, remainingTokens: 255_000_000 },
  },
  distributedTokens: 0,
  remainingTokens: 300_000_000,
  progressPercent: 0,
  rate: { dailyTargetTokens: 174_657.53, carriedTokens: 0, apyCeilingPercent: 20 },
  cadence: { accrual: "daily", payout: "weekly", unlockDays: 365 },
  currentEpoch: 5,
  ...over,
});

describe("line3View phases", () => {
  it("reads the live cold-start state as accruing, not broken", () => {
    // The deployed engine today: weeks of accrual, every day clipped by the 20% ceiling.
    const view = line3View(
      status({ rate: { dailyTargetTokens: 174_657.53, carriedTokens: 523_269.75, apyCeilingPercent: 20 } }),
    );

    expect(view.phase).toBe("accruing");
    expect(view.note).toMatch(/carried forward, not lost/i);
  });

  it("separates a programme producing nothing at all from one that is accruing", () => {
    expect(line3View(status()).phase).toBe("idle");
  });

  it("calls it throttled once distribution has started but the ceiling still bites", () => {
    const view = line3View(
      status({
        distributedTokens: 1_000_000,
        remainingTokens: 299_000_000,
        rate: { dailyTargetTokens: 174_657.53, carriedTokens: 4_000, apyCeilingPercent: 20 },
      }),
    );
    expect(view.phase).toBe("throttled");
  });

  it("calls it distributing when nothing is carried", () => {
    const view = line3View(status({ distributedTokens: 1_000_000, remainingTokens: 299_000_000 }));
    expect(view.phase).toBe("distributing");
  });

  it("calls the pool exhausted, and says Line ③ has ended", () => {
    const view = line3View(
      status({ distributedTokens: 300_000_000, remainingTokens: 0, progressPercent: 100 }),
    );
    expect(view.phase).toBe("exhausted");
    expect(view.note).toMatch(/Lines ① and ②/);
  });
});

describe("line3View presentation", () => {
  it("turns the progress bar amber only as the pool nears its end", () => {
    expect(line3View(status({ progressPercent: 12 })).progressTone).toBe("green");
    expect(line3View(status({ progressPercent: 74.9 })).progressTone).toBe("green");
    expect(line3View(status({ progressPercent: 75 })).progressTone).toBe("amber");
  });

  it("clamps a progress figure that arrives out of range", () => {
    expect(line3View(status({ progressPercent: 140 })).progressPercent).toBe(100);
    expect(line3View(status({ progressPercent: -3 })).progressPercent).toBe(0);
    expect(line3View(status({ progressPercent: Number.NaN })).progressPercent).toBe(0);
  });

  it("reads consumption from paidTokens or distributedTokens, whichever the tier reports", () => {
    const view = line3View(
      status({
        pools: {
          totalTokens: 300_000_000,
          tier1: { capTokens: 15_000_000, paidTokens: 4_200_000, remainingTokens: 10_800_000 },
          tier2: { capTokens: 30_000_000, paidTokens: 1_000_000, remainingTokens: 29_000_000 },
          tier3: { capTokens: 255_000_000, distributedTokens: 2_500_000, remainingTokens: 252_500_000 },
        },
      }),
    );
    expect(view.tiers.map((t) => t.consumed)).toEqual([4_200_000, 1_000_000, 2_500_000]);
  });

  it("passes a wallet's pending accrual through, and null when no wallet was queried", () => {
    expect(line3View(status()).pendingTokens).toBeNull();
    const view = line3View(
      status({ wallet: { address: "0xabc", pendingWei: "1000", pendingTokens: 12.5 } }),
    );
    expect(view.pendingTokens).toBe(12.5);
  });
});

describe("formatPoolTokens", () => {
  it("abbreviates pool-scale figures", () => {
    expect(formatPoolTokens(300_000_000)).toBe("300M");
    expect(formatPoolTokens(4_200_000)).toBe("4.2M");
    expect(formatPoolTokens(523_269.75)).toBe("523.3K");
    expect(formatPoolTokens(174_657.53)).toBe("174.7K");
    expect(formatPoolTokens(0)).toBe("0");
  });
});
