import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { instantWithdrawLP } from "@/services/riskEngine";

/**
 * Token doc §10.3 "golden handcuffs": while a crisis-rescue esGOAL position is still
 * vesting, withdrawing ANY USDC principal burns 100% of its remaining balance —
 * `GoalFiVault_V6_1_LpEquity.executeSecureWithdraw` calls
 * `EsGoalVester.onPrincipalWithdrawn`, which closes every crisis position and burns the
 * unclaimed remainder. It is a total loss, identical for a $1 withdrawal and a full exit,
 * and nothing downstream can reverse it. The sheet must quote it, and the withdrawal must
 * not fire until the LP acknowledges the figure on the "Before you withdraw" step.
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
  // The instant tile quotes its slippage floor off this read. It 404s on the live engine
  // too, so a rejection is the honest stub — the sheet em-dashes the floor either way.
  getInstantExitQuote: vi.fn().mockRejectedValue(new Error("not deployed")),
}));

vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));

const GOAL = 10n ** 18n;

type Position = {
  id: bigint;
  owner: `0x${string}`;
  esAmount: bigint;
  claimed: bigint;
  start: bigint;
  crisis: boolean;
  closed: boolean;
  claimable: bigint;
};

const position = (over: Partial<Position>): Position => ({
  id: 1n,
  owner: "0x1111111111111111111111111111111111111111",
  esAmount: 400n * GOAL,
  claimed: 0n,
  start: 0n,
  crisis: true,
  closed: false,
  claimable: 0n,
  ...over,
});

let positions: Position[] = [];

vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions, isLoading: false, error: null, refetch: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  positions = [];
});

const renderSheet = () =>
  render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} />);

describe("crisis-subsidy burn warning", () => {
  it("stays hidden when the wallet has no crisis position", () => {
    positions = [position({ crisis: false })];
    renderSheet();

    expect(screen.queryByText(/Crisis subsidy wipe/)).not.toBeInTheDocument();
  });

  it("quotes the unclaimed remainder of every open crisis position", () => {
    positions = [
      // 400 granted, 150 already claimed → 250 still burnable.
      position({ id: 1n, esAmount: 400n * GOAL, claimed: 150n * GOAL }),
      position({ id: 2n, esAmount: 100n * GOAL }),
      // Closed and non-crisis positions cannot be burned by a withdrawal.
      position({ id: 3n, esAmount: 900n * GOAL, closed: true }),
      position({ id: 4n, esAmount: 900n * GOAL, crisis: false }),
    ];
    renderSheet();

    expect(screen.getByText(/Crisis subsidy wipe/)).toBeInTheDocument();
    // 250 still burnable on the partly-claimed position + 100 on the second one.
    expect(screen.getByText("350 esGOAL")).toBeInTheDocument();
  });

  it("blocks the withdrawal until the burn is acknowledged", async () => {
    positions = [position({})];
    renderSheet();

    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("INSTANT"));

    // Confirm opens the "Before you withdraw" step rather than signing, and the step
    // quotes the whole unclaimed balance — the wipe is 100% regardless of the amount.
    fireEvent.click(screen.getByRole("button", { name: /Confirm Withdrawal/ }));
    expect(screen.getByText("Rescue esGOAL forfeited:").parentElement).toHaveTextContent("400");

    const proceed = screen.getByRole("button", { name: /^Continue$/ });
    expect(proceed).toBeDisabled();
    expect(instantWithdrawLP).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: /I understand the impact/i }));
    expect(proceed).toBeEnabled();

    fireEvent.click(proceed);
    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));
