import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";

/**
 * Multiplier Points burn on BOTH withdrawal channels now — the delayed channel used to leave
 * them untouched, so an LP could take principal out and keep every point. The burn is
 * proportional to the equity withdrawn, so the sheet must not keep threatening the whole
 * balance: "withdrawing ANY amount burns your accumulated MPs" overstated a partial exit.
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

// No lock: this suite is about the MP warning alone, not the veGOAL auto-unlock preview.
vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));

// No crisis-rescue esGOAL on these wallets, so §10.3's wipe warning stays hidden — see
// withdrawCrisisSubsidyBurn.
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

const loyaltyWarning = () => screen.getByText(/Loyalty Penalty:/).parentElement;

const openSheetWith = (shares: string, channel: "ZERO FEE" | "INSTANT") => {
  render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={1000} nav={1} />);
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: shares } });
  fireEvent.click(screen.getByText(channel));
};

describe("Multiplier Point burn warning in the withdraw sheet", () => {
  it("quotes the proportional share for a partial withdrawal", () => {
    openSheetWith("250", "ZERO FEE");

    // 250 of 1000 equity → a quarter of the points, not all of them.
    expect(loyaltyWarning()).toHaveTextContent("burns 25% of your accumulated Multiplier Points");
  });

  it("says all points burn only on a full withdrawal", () => {
    openSheetWith("1000", "ZERO FEE");

    expect(loyaltyWarning()).toHaveTextContent(/burns all of your accumulated Multiplier Points/);
  });

  // The gap the contract fix closed: the delayed exit used to burn nothing, so the warning
  // has to name both channels rather than reading as an instant-exit-only cost.
  it.each(["ZERO FEE", "INSTANT"] as const)("warns on the %s channel", (channel) => {
    openSheetWith("250", channel);

    expect(loyaltyWarning()).toHaveTextContent("burns 25% of your accumulated Multiplier Points");
    expect(loyaltyWarning()).toHaveTextContent(
      "This applies to both instant and zero-fee withdrawals",
    );
  });

  it("explains the rule generically before an amount is entered", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={1000} nav={1} />);

    expect(loyaltyWarning()).toHaveTextContent(
      "withdraw half your equity, lose half your points",
    );
  });

  it("does not promise a partial burn when the amount exceeds the balance", () => {
    // An over-balance amount can't be ratioed, so fall back to the generic rule.
    openSheetWith("5000", "ZERO FEE");

    expect(loyaltyWarning()).toHaveTextContent("proportional share");
    expect(loyaltyWarning()).not.toHaveTextContent("500%");
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));
