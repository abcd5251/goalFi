import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import GoalSection from "@/components/goal/GoalSection";

/**
 * A wallet that has claimed from the esGOAL vester holds a non-round balance —
 * mid-stream linear accrual leaves dust well below two decimals. The "Available:" readout
 * must not round that away while Max fills the truthful figure, which reads as a frontend
 * rounding bug. Both views must agree.
 *
 * Ported from the old Staking tab when Staking and Rewards merged into $Goal; the two
 * views now live inside the Lock $Goal sheet.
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

/** 1400.000042731 GOAL — 1400 locked-in plus vester dust. */
const DUSTY_BALANCE = 1400000042731000000000n;

vi.mock("@/hooks/useVeGoal", () => ({
  LOCK_YEARS: [1, 2, 3, 4],
  LockStatus: { None: 0, Active: 1, ExpiredPendingAction: 2 },
  useGoalBalance: () => ({ data: DUSTY_BALANCE, refetch: vi.fn() }),
  useVeGoalPosition: () => ({ lock: undefined, status: 0, votingWeight: 0n, refetch: vi.fn() }),
  useLockRatios: () => ({ ratios: { 1: 3500, 2: 6000, 3: 8000, 4: 10000 } }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
  useLockYearSeconds: () => ({ data: 31_536_000n }),
  useLockEligibility: () => ({ gateActive: true, isLp: true, canLock: true, isLoading: false }),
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

const openLockSheet = () => {
  render(
    <GoalSection
      privacyMode={false}
      onOpenHistory={noop}
      onAddLiquidity={noop}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Lock $Goal" }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the lock sheet's balance precision", () => {
  it("reports the same available balance that Max fills in", () => {
    openLockSheet();

    fireEvent.click(screen.getByRole("button", { name: "Max" }));
    const filled = (screen.getByLabelText("Amount") as HTMLInputElement).value;

    expect(filled).toBe("1400.000042");
    expect(screen.getByText("1,400.000042 $Goal")).toBeInTheDocument();
  });

  it("groups thousands and pads no trailing zeros onto the fraction", () => {
    openLockSheet();

    // Scoped to the "Available:" readout — the balance card and the unit suffix also
    // render "$Goal", and this assertion is about the readout's formatting only.
    const available = screen.getByText("Available:").parentElement;
    expect(available).toHaveTextContent("1,400.000042 $Goal");
    // Guard the common case: a round balance must not grow ".000000".
    expect(available?.textContent).not.toMatch(/\.\d*0+\s/);
  });
});
