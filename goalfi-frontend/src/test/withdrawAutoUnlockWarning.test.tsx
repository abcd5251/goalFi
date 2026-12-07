import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";

/**
 * Withdrawing LP principal auto-unlocks a proportional slice of the wallet's veGOAL lock
 * and burns the early-unlock penalty on it — with no separate user action. The sheet must
 * quote that cost, and the withdrawal must never fire without an acknowledgement.
 *
 * The acknowledgement itself now lives on the "Before you withdraw" step (Figma
 * 2458-10799) rather than on a checkbox per consequence: pressing Confirm in the sheet
 * opens that step, and only its Continue signs. The sheet keeps the inline preview so the
 * numbers are visible while the amount is still being typed.
 */
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

vi.mock("@/services/riskEngine", () => ({
  delayedWithdrawLP: vi.fn(),
  instantWithdrawLP: vi.fn().mockResolvedValue({}),
  // The instant exit signs the quoted fee as its maxFee, so the sheet reads it at submit.
  getInstantExitFee: vi.fn().mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.01 }),
  RiskEngineHttpError: class extends Error {
    status = 0;
  },
}));

// 1000 $GOAL / 1000 veGOAL locked for a fresh 4-year term, so the 10% early-unlock cap
// has not decayed yet — a 25% slice burns the full 10% of the 250 $GOAL it releases.
const YEAR = 365 * 24 * 3600;
// The penalty decays every second, so pin the clock — otherwise the seconds between
// building the fixture and rendering turn an exact 25 $GOAL into 24.99.
const NOW = 1_800_000_000;
const now = () => NOW;
const lock = {
  amount: 1000n * 10n ** 18n,
  veAmount: 1000n * 10n ** 18n,
  start: BigInt(NOW),
  end: BigInt(NOW + 4 * YEAR),
};
let mockLock: typeof lock | undefined = lock;

vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: mockLock }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));

// No crisis-rescue esGOAL on these wallets, so §10.3's wipe warning stays hidden — see
// withdrawCrisisSubsidyBurn.
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // Only Date is faked; timers stay real so React's scheduling is untouched.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  mockLock = lock;
});

afterEach(() => {
  vi.useRealTimers();
});

/** The value shown next to a label in the preview breakdown. */
const previewRow = (label: RegExp) =>
  screen.getByText(label).parentElement?.lastElementChild?.textContent;

const openSheetWith = (shares: string) => {
  render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={1000} nav={1} />);
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: shares } });
  fireEvent.click(screen.getByText("ZERO FEE"));
};

describe("veGOAL auto-unlock warning in the withdraw sheet", () => {
  it("quotes the real unlock, penalty and voting weight for the amount entered", () => {
    openSheetWith("250");

    expect(screen.getByText(/This also unlocks your veGOAL/i)).toBeInTheDocument();
    // 25% of equity → 25% of the lock: 250 unlocked, 25 burned, 225 kept, 250 veGOAL gone.
    expect(screen.getByText(/Withdrawing 25% of your LP equity/)).toBeInTheDocument();
    expect(previewRow(/^\$GOAL unlocked$/)).toBe("250 $GOAL");
    expect(previewRow(/^Early-unlock penalty \(10%\)$/)).toBe("− 25 $GOAL");
    expect(previewRow(/^You keep$/)).toBe("225 $GOAL");
    expect(previewRow(/^Voting weight lost$/)).toBe("− 250 veGOAL");
    // And the impact step restates the penalty the user is agreeing to forfeit.
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));
    expect(screen.getByText("Unlock penalty:").parentElement).toHaveTextContent("-25");
  });

  it("routes Confirm into the impact step instead of signing", () => {
    openSheetWith("250");

    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));

    // The step restates the same slice, and its Continue is dead until acknowledged.
    expect(screen.getByRole("heading", { name: /Before you withdraw/i })).toBeInTheDocument();
    expect(screen.getByText("$GOAL auto-unlocked:").parentElement).toHaveTextContent("250");
    expect(screen.getByRole("button", { name: /^Continue$/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: /I understand the impact/i }));
    expect(screen.getByRole("button", { name: /^Continue$/ })).toBeEnabled();
  });

  it("re-arms the acknowledgement when the amount changes", () => {
    openSheetWith("250");
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /I understand the impact/i }));

    // The user agreed to a 25 $GOAL penalty — a bigger withdrawal is a different deal,
    // so Back-and-edit drops them onto the sheet with the acknowledgement gone.
    fireEvent.click(screen.getByRole("button", { name: /Back to the withdraw sheet/i }));
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "1000" } });

    expect(screen.queryByRole("heading", { name: /Before you withdraw/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));
    expect(screen.getByRole("checkbox", { name: /I understand the impact/i })).not.toBeChecked();
    expect(screen.getByRole("button", { name: /^Continue$/ })).toBeDisabled();
  });

  it("says the whole lock unwinds on a full withdrawal", () => {
    openSheetWith("1000");

    expect(screen.getByText(/unlocks your entire veGOAL lock/i)).toBeInTheDocument();
    expect(previewRow(/^You keep$/)).toBe("900 $GOAL");
  });

  it("drops the penalty language once the lock has expired", () => {
    mockLock = { ...lock, start: BigInt(now() - 4 * YEAR), end: BigInt(now() - 1) };
    openSheetWith("250");

    // An expired lock unlocks free, so quoting an "early-unlock" cost would be wrong.
    expect(previewRow(/^Early-unlock penalty \(0%\)$/)).toBe("− 0 $GOAL");
    expect(previewRow(/^You keep$/)).toBe("250 $GOAL");
    // An expired lock still unlocks 250 $GOAL, so the step quotes it at a 0% penalty.
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));
    expect(screen.getByText("Unlock penalty:").parentElement).toHaveTextContent("(0%)");
  });

  it("stays out of the way for a wallet with no lock", () => {
    mockLock = undefined;
    openSheetWith("250");

    expect(screen.queryByText(/This also unlocks your veGOAL/i)).toBeNull();
    // Nothing to acknowledge, so the press signs directly rather than opening the step.
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));
    expect(screen.queryByRole("heading", { name: /Before you withdraw/i })).toBeNull();
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));
