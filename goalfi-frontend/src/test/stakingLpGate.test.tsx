import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import GoalSection from "@/components/goal/GoalSection";

/**
 * `lock()` reverts `NotLp` unless the caller holds vault gUSDC. A tester who has never
 * added liquidity would otherwise press Lock, pay gas and get a bare selector back — so
 * the $Goal tab has to close the CTA and route them to the vault instead.
 *
 * Ported from the old Staking tab when Staking and Rewards merged into $Goal; the gate is
 * the same on-chain rule, now expressed as the design's "deposit liquidity" funnel.
 */
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

const writes = {
  lock: vi.fn(),
  increaseAmount: vi.fn(),
  unlock: vi.fn(),
  earlyUnlock: vi.fn(),
  relock: vi.fn(),
  relockWithAmount: vi.fn(),
  hash: undefined,
  isPending: false,
  error: null,
  receipt: { isSuccess: false },
  reset: vi.fn(),
};

let eligibility = { gateActive: true, isLp: true, canLock: true, isLoading: false };

vi.mock("@/hooks/useVeGoal", () => ({
  LOCK_YEARS: [1, 2, 3, 4],
  LockStatus: { None: 0, Active: 1, ExpiredPendingAction: 2 },
  useGoalBalance: () => ({ data: 1000n * 10n ** 18n, refetch: vi.fn() }),
  useVeGoalPosition: () => ({ lock: undefined, status: 0, votingWeight: 0n, refetch: vi.fn() }),
  useLockRatios: () => ({ ratios: { 1: 3500, 2: 6000, 3: 8000, 4: 10000 } }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
  useLockYearSeconds: () => ({ data: 31_536_000n }),
  useLockEligibility: () => eligibility,
  useVeGoalWrites: () => writes,
}));

vi.mock("@/hooks/useEsGoal", () => ({
  useEsGoalBalance: () => ({ data: 0n, refetch: vi.fn() }),
  useClaimableAllocations: () => ({ data: [], isLoading: false, refetch: vi.fn() }),
  useEsGoalClaim: () => ({
    claim: vi.fn(),
    hash: undefined,
    isPending: false,
    error: null,
    receipt: { isSuccess: false, isLoading: false },
    reset: vi.fn(),
  }),
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
  useInstantPenaltyBps: () => ({ data: 5000n }),
  useVestDuration: () => ({ data: 31_536_000n }),
  useEsGoalVesterWrites: () => ({
    cashOutInstant: vi.fn(),
    startVesting: vi.fn(),
    claimPosition: vi.fn(),
    hash: undefined,
    isPending: false,
    error: null,
    receipt: { isSuccess: false },
    reset: vi.fn(),
  }),
}));

const noop = () => {};
const renderTab = () =>
  render(
    <GoalSection
      privacyMode={false}
      onOpenHistory={noop}
      onAddLiquidity={noop}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  eligibility = { gateActive: true, isLp: true, canLock: true, isLoading: false };
});

describe("the LP-only lock gate on the $Goal tab", () => {
  it("lets an LP open a lock", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Lock $Goal" }));
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "100" } });

    const confirm = screen.getByRole("button", { name: /Confirm Lock for/i });
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);
    expect(writes.lock).toHaveBeenCalledWith("100", 4);
  });

  it("replaces the lock card with the liquidity funnel for a wallet holding no LP shares", () => {
    eligibility = { gateActive: true, isLp: false, canLock: false, isLoading: false };
    renderTab();

    expect(screen.queryByRole("button", { name: "Lock $Goal" })).toBeNull();
    expect(screen.getByRole("button", { name: /Add liquidity/i })).toBeInTheDocument();
    expect(writes.lock).not.toHaveBeenCalled();
  });

  it("tells a non-LP what unlocks the tab", () => {
    eligibility = { gateActive: true, isLp: false, canLock: false, isLoading: false };
    renderTab();

    expect(screen.getByText(/Deposit liquidity to unlock/i)).toBeInTheDocument();
  });

  it("stays out of the way while the LP read is still in flight", () => {
    // Not yet knowable ≠ not an LP: don't flash the funnel at an actual LP.
    eligibility = { gateActive: true, isLp: false, canLock: true, isLoading: true };
    renderTab();

    expect(screen.queryByText(/Deposit liquidity to unlock/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Lock $Goal" })).toBeEnabled();
  });
});
