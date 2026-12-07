import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import GoalSection from "@/components/goal/GoalSection";

/**
 * The lock card's two live-position buttons and Manage Lock's two tabs.
 *
 * Both buttons open the same sheet, and the sheet keeps its own tab state defaulting to
 * Re-lock — so "Early Unlock" used to open the *top-up* form. The press appeared to work
 * (a sheet opened) while doing the opposite of what the label said, which is the failure
 * mode worth a test: an LP reaching for the exit landed on a form that adds money to the
 * position they were trying to leave.
 *
 * Also pins the states around those buttons: which pair renders for an expired lock, and
 * that a write in flight disables both.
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

const YEAR = 31_536_000n;
const now = () => BigInt(Math.floor(Date.now() / 1000));

/** A live 4-year lock, a year in: penalty still decaying, MPs still accruing. */
const activeLock = () => ({
  amount: 500n * 10n ** 18n,
  veAmount: 500n * 10n ** 18n,
  start: now() - YEAR,
  end: now() + YEAR * 3n,
  ratioBps: 10_000,
});

const refetchPosition = vi.fn();

/** `LockStatus.Active` / `LockStatus.ExpiredPendingAction` — mirrors the enum below. */
let position: { lock: ReturnType<typeof activeLock> | undefined; status: number } = {
  lock: activeLock(),
  status: 1,
};

vi.mock("@/hooks/useVeGoal", () => ({
  LOCK_YEARS: [1, 2, 3, 4],
  LockStatus: { None: 0, Active: 1, ExpiredPendingAction: 2 },
  useGoalBalance: () => ({ data: 1000n * 10n ** 18n, refetch: vi.fn() }),
  useVeGoalPosition: () => ({ ...position, votingWeight: 0n, refetch: refetchPosition }),
  useLockRatios: () => ({ ratios: { 1: 3500, 2: 6000, 3: 8000, 4: 10000 } }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
  useLockYearSeconds: () => ({ data: YEAR }),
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
  useVestDuration: () => ({ data: YEAR }),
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

/** The sheet's tab strip, addressed by its own `aria-pressed` buttons. */
const tabs = () => ({
  relock: screen.getByRole("button", { name: "Re-lock", pressed: false as boolean | undefined }),
  unlock: screen.getByRole("button", { name: "Unlock" }),
});

beforeEach(() => {
  vi.clearAllMocks();
  writes.isPending = false;
  position = { lock: activeLock(), status: 1 };
});

describe("the lock card's Add to Lock and Early Unlock buttons", () => {
  it("opens Manage Lock on the Re-lock tab from Add to Lock", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));

    expect(screen.getByRole("button", { name: "Unlock" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByLabelText("Add $Goal")).toBeInTheDocument();
  });

  it("opens Manage Lock on the Unlock tab from Early Unlock", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Early Unlock" }));

    // The regression: this used to land on the Re-lock form.
    expect(screen.getByRole("button", { name: "Unlock" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Confirm Early Unlock/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Add \$Goal/)).toBeNull();
  });

  it("sends the early unlock the contract call takes no arguments", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Early Unlock" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Early Unlock/i }));

    expect(writes.earlyUnlock).toHaveBeenCalledTimes(1);
    expect(writes.relockWithAmount).not.toHaveBeenCalled();
  });

  it("sends a top-up as a re-lock carrying the added amount and the new term once a term is picked", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));
    fireEvent.click(screen.getByRole("button", { name: /^4Y/ }));
    fireEvent.change(screen.getByLabelText("Add $Goal (optional)"), {
      target: { value: "100" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Re-Lock/i }));

    expect(writes.relockWithAmount).toHaveBeenCalledWith("100", 4, { expired: false });
    expect(writes.increaseAmount).not.toHaveBeenCalled();
    expect(writes.earlyUnlock).not.toHaveBeenCalled();
  });

  it("still lets the user cross to the other tab once the sheet is open", () => {
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Early Unlock" }));
    fireEvent.click(tabs().relock);

    expect(screen.getByLabelText(/Add \$Goal/)).toBeInTheDocument();
  });
});

/**
 * QA #76: adding to a live lock keeps its end date unless the LP picks a new term. Live E2E
 * found "Add to Lock" opening with 4Y preselected and a new unlock date three years out, and
 * Confirm calling `relock` — a top-up silently extending the lock.
 */
describe("Add to Lock keeps the current end date by default (QA #76)", () => {
  it("preselects Keep current end date and shows the unchanged unlock date", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));

    expect(screen.getByRole("button", { name: /Keep current end date/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^4Y/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Unlock date")).toBeInTheDocument();
    expect(screen.queryByText("New Unlock date")).toBeNull();
  });

  it("adds the amounts up: $GOAL locked 500 → 600", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));
    fireEvent.change(screen.getByLabelText("Add $Goal"), { target: { value: "100" } });

    expect(screen.getByText("$GOAL locked")).toBeInTheDocument();
    expect(screen.getByText(/^500(\.00)? → 600(\.00)?$/)).toBeInTheDocument();
  });

  it("previews increaseAmount's veGOAL: the added $GOAL pro-rated by time left", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));
    fireEvent.change(screen.getByLabelText("Add $Goal"), { target: { value: "100" } });

    // 4-year lock, one year in, ratio 100%: 100 × 3/4 = 75 veGOAL on top of 500 (a second of
    // clock drift between fixture and render can shave the last digit).
    expect(screen.getByText(/^500(\.00)? → 57(5(\.00)?|4\.99)$/)).toBeInTheDocument();
  });

  it("confirms with increaseAmount alone, never relock", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));
    fireEvent.change(screen.getByLabelText("Add $Goal"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Add to Lock/i }));

    expect(writes.increaseAmount).toHaveBeenCalledWith("100");
    expect(writes.relockWithAmount).not.toHaveBeenCalled();
    expect(writes.relock).not.toHaveBeenCalled();
  });

  it("does not warn about an MP reset on the keep path", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));
    fireEvent.change(screen.getByLabelText("Add $Goal"), { target: { value: "100" } });

    expect(screen.queryByText(/restarts Multiplier Point accrual/)).toBeNull();
  });

  it("needs an amount before Confirm Add to Lock is enabled", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add to Lock" }));

    expect(screen.getByRole("button", { name: /Confirm Add to Lock/i })).toBeDisabled();
  });
});

describe("the states around those buttons", () => {
  it("swaps in Re-lock and Withdraw once the lock has expired", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 2 };
    renderTab();

    expect(screen.queryByRole("button", { name: "Add to Lock" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Early Unlock" })).toBeNull();
    expect(screen.getByRole("button", { name: "Withdraw $GOAL" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Re-lock" })).toBeEnabled();
  });

  it("withdraws an expired lock without the penalty sheet", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 2 };
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Withdraw $GOAL" }));

    expect(writes.unlock).toHaveBeenCalledTimes(1);
    expect(writes.earlyUnlock).not.toHaveBeenCalled();
  });

  it("shows neither button to a wallet with nothing locked", () => {
    position = { lock: undefined, status: 0 };
    renderTab();

    expect(screen.queryByRole("button", { name: "Add to Lock" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Early Unlock" })).toBeNull();
    expect(screen.getByRole("button", { name: "Lock $Goal" })).toBeEnabled();
  });

  it("disables both while a write is in flight", () => {
    writes.isPending = true;
    renderTab();

    expect(screen.getByRole("button", { name: "Add to Lock" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Early Unlock" })).toBeDisabled();
  });
});

/**
 * QA #20: the lock ends. "Lock complete" with a neutral note, Re-lock and a penalty-free
 * Withdraw — including when the page was already open as the end passed, which used to keep
 * offering Add to Lock / Early Unlock off a stale `statusOf` that was never re-read.
 */
describe("Lock complete (QA #20)", () => {
  it("says Lock complete with a neutral note, not an error", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 2 };
    renderTab();

    expect(screen.getByLabelText("Lock complete")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lock complete. Withdraw your $GOAL with no penalty, or re-lock to keep earning.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/lock has expired/i)).toBeNull();
  });

  it("treats a lock whose end has passed as complete even while statusOf still says active", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 1 };
    renderTab();

    expect(screen.queryByRole("button", { name: "Add to Lock" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Early Unlock" })).toBeNull();
    expect(screen.getByRole("button", { name: "Withdraw $GOAL" })).toBeEnabled();
    expect(refetchPosition).toHaveBeenCalled();
  });

  it("flips to Lock complete when the end passes with the page open", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      position = { lock: { ...activeLock(), end: now() + 5n }, status: 1 };
      renderTab();
      expect(screen.getByRole("button", { name: "Add to Lock" })).toBeInTheDocument();
      expect(refetchPosition).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(6_000);
      });

      expect(screen.queryByRole("button", { name: "Add to Lock" })).toBeNull();
      expect(screen.getByRole("button", { name: "Withdraw $GOAL" })).toBeInTheDocument();
      expect(screen.getByLabelText("Lock complete")).toBeInTheDocument();
      // And the contract is asked again, so the status the rest of the app reads catches up.
      expect(refetchPosition).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("withdraws with unlock(), not earlyUnlock()", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 1 };
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Withdraw $GOAL" }));

    expect(writes.unlock).toHaveBeenCalledTimes(1);
    expect(writes.earlyUnlock).not.toHaveBeenCalled();
  });

  it("re-locks a completed lock, telling the write the lock has ended", () => {
    position = { lock: { ...activeLock(), end: now() - 1n }, status: 2 };
    renderTab();

    fireEvent.click(screen.getByRole("button", { name: "Re-lock" }));
    // No keep-the-end-date option and no early unlock on an ended lock.
    expect(screen.queryByRole("button", { name: /Keep current end date/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Add $Goal (optional)"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Re-Lock/i }));

    expect(writes.relockWithAmount).toHaveBeenCalledWith("10", 4, { expired: true });
    expect(writes.increaseAmount).not.toHaveBeenCalled();
  });

  it("still shows the renew banner in the last 7 days", () => {
    position = { lock: { ...activeLock(), end: now() + 3n * 86_400n - 60n }, status: 1 };
    renderTab();

    expect(screen.getByText(/Your lock expires in 3 days/)).toBeInTheDocument();
  });
});
