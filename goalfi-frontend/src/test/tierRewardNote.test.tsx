import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const getEsGoalPosition = vi.fn();
const getLine3Status = vi.fn();
const getEsGoalParams = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getEsGoalPosition: (...a: unknown[]) => getEsGoalPosition(...a),
  getLine3Status: (...a: unknown[]) => getLine3Status(...a),
  getEsGoalParams: (...a: unknown[]) => getEsGoalParams(...a),
}));

import { TierRewardNote } from "@/components/TierRewardNote";

const WALLET = "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" as const;

const POSITION = {
  wallet: WALLET.toLowerCase(),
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
};

const STATUS = (tier1Remaining: number) => ({
  line: 3,
  label: "Token incentive",
  isRealYield: false,
  pools: {
    totalTokens: 300_000_000,
    tier1: { capTokens: 15_000_000, paidTokens: 0, remainingTokens: tier1Remaining },
    tier2: { capTokens: 30_000_000, paidTokens: 0, remainingTokens: 30_000_000 },
    tier3: { capTokens: 255_000_000, distributedTokens: 0, remainingTokens: 255_000_000 },
  },
  distributedTokens: 0,
  remainingTokens: 300_000_000,
  progressPercent: 0,
  rate: { dailyTargetTokens: 1, carriedTokens: 0, apyCeilingPercent: 20 },
  cadence: { accrual: "daily", payout: "weekly", unlockDays: 365 },
  currentEpoch: 5,
});

/** The live /esgoal/params payload. */
const PARAMS = {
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

beforeEach(() => {
  vi.clearAllMocks();
  getEsGoalPosition.mockResolvedValue(POSITION);
  getLine3Status.mockResolvedValue(STATUS(15_000_000));
  getEsGoalParams.mockResolvedValue(PARAMS);
});

/**
 * The reward moment on the deposit and lock sheets (U2). U2's requirement is to avoid promises
 * "when the reward pool may already be exhausted", and the note's job is therefore mostly to
 * stay silent — an award note beside a Confirm button is read as a commitment.
 */
describe("TierRewardNote", () => {
  it("fetches nothing at all without a wallet", () => {
    render(<TierRewardNote wallet={undefined} tier="tier1" />);
    expect(getEsGoalPosition).not.toHaveBeenCalled();
    // Opening a sheet signed out must not pull programme state it cannot render.
    expect(getLine3Status).not.toHaveBeenCalled();
    expect(getEsGoalParams).not.toHaveBeenCalled();
  });

  /** The anti-churn rule: the award lands at the batch, and only if the position is still there. */
  it("states the batch condition", async () => {
    render(<TierRewardNote wallet={WALLET} tier="tier1" />);
    const note = await screen.findByText(/one-time esGOAL reward/i);
    expect(note.textContent).toMatch(/weekly batch/i);
    expect(note.textContent).toMatch(/still in place when the batch runs/i);
  });

  /**
   * QA case 18: before the weekly batch no amount may be promised, even though /esgoal/params
   * serves a rate, an example and a cap. Neither tier quotes a figure.
   */
  it.each(["tier1", "tier2"] as const)("promises no amount for %s even when params are live", async (tier) => {
    render(<TierRewardNote wallet={WALLET} tier={tier} />);
    const note = await screen.findByText(/one-time esGOAL reward/i);
    expect(note.textContent).not.toMatch(/\$\d/);
    expect(note.textContent).not.toMatch(/\d\s*%/);
    expect(screen.queryByText(/still being calibrated/i)).toBeNull();
  });

  /** Params are no longer needed for this note, so it must not fetch them. */
  it("does not fetch the programme params", async () => {
    render(<TierRewardNote wallet={WALLET} tier="tier1" />);
    await screen.findByText(/one-time esGOAL reward/i);
    expect(getEsGoalParams).not.toHaveBeenCalled();
  });

  it("says nothing when the tier's pool is spent", async () => {
    getLine3Status.mockResolvedValue(STATUS(0));
    render(<TierRewardNote wallet={WALLET} tier="tier1" />);
    await vi.waitFor(() => expect(getLine3Status).toHaveBeenCalled());
    expect(screen.queryByText(/esGOAL reward/i)).toBeNull();
    expect(screen.queryByText(/fully distributed/i)).toBeNull();
  });

  /**
   * A dormant programme returns a `nextBatchAt` regardless — it is clock-derived — so silence
   * here is the only honest option beside a Confirm button.
   */
  it("says nothing while the programme has never accrued", async () => {
    getEsGoalPosition.mockResolvedValue({
      ...POSITION,
      tier3: { ...POSITION.tier3, networkWeightAsOf: null, sharePercent: null },
    });
    render(<TierRewardNote wallet={WALLET} tier="tier1" />);
    await vi.waitFor(() => expect(getEsGoalPosition).toHaveBeenCalled());
    expect(screen.queryByText(/esGOAL reward/i)).toBeNull();
  });

  it("tells an LP who already earned it that it does not repeat", async () => {
    getEsGoalPosition.mockResolvedValue({
      ...POSITION,
      tier1: {
        awardedAt: 1_787_000_000,
        amountWei: (120n * 10n ** 18n).toString(),
        amountTokens: 120,
        rewardUsd: 12,
        basisUsd: 1200,
        termYears: 0,
      },
    });
    render(<TierRewardNote wallet={WALLET} tier="tier1" />);
    expect(await screen.findByText(/Already earned/i)).toBeTruthy();
    expect(screen.getByText(/does not earn it again/i)).toBeTruthy();
  });

  /** Tier 2A reads its own tier, not Tier 1's — the two states are independent. */
  it("reads the tier it was asked for", async () => {
    getEsGoalPosition.mockResolvedValue({
      ...POSITION,
      tier1: {
        awardedAt: 1_787_000_000,
        amountWei: (120n * 10n ** 18n).toString(),
        amountTokens: 120,
        rewardUsd: 12,
        basisUsd: 1200,
        termYears: 0,
      },
    });
    render(<TierRewardNote wallet={WALLET} tier="tier2" />);
    expect(await screen.findByText(/one-time esGOAL reward/i)).toBeTruthy();
    expect(screen.queryByText(/Already earned/i)).toBeNull();
  });
});
