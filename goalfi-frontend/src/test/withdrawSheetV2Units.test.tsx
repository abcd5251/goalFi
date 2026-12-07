import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { delayedWithdrawLP, getInstantExitFee, instantWithdrawLP } from "@/services/riskEngine";

/**
 * LpWithdraw v2: the vault checks the LP's signature, so the signed `amount` is exact gUSDC
 * base units (the field is USDC, priced at the NAV) and `maxFee` is the quoted USDC fee. These
 * pin what actually reaches the signer, because a wrong unit here is rejected on-chain.
 */

const sign = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

vi.mock("@/services/riskEngine", () => {
  class RiskEngineHttpError extends Error {
    constructor(readonly status: number, message: string) {
      super(message);
    }
  }
  return {
    RiskEngineHttpError,
    delayedWithdrawLP: vi.fn().mockResolvedValue({ status: "Queued", id: "w-1" }),
    instantWithdrawLP: vi.fn().mockResolvedValue({}),
    getInstantExitFee: vi.fn().mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.35 }),
    getInstantExitQuote: vi.fn().mockRejectedValue(new Error("not deployed")),
  };
});

vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));
vi.mock("@/hooks/useLpWithdrawAuth", () => ({ useLpWithdrawAuth: () => sign }));

const ADDRESS = "0x1111111111111111111111111111111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  sign.mockImplementation(async (wallet: string, action: string, amount = 0n, maxFee = 0n) => ({
    message: { wallet, action, amount: String(amount), maxFee: String(maxFee), withdrawalId: "", nonce: `0x${"11".repeat(32)}`, deadline: "1" },
    signature: "0x1234",
  }));
});

// 39.5900019 gUSDC at a NAV of 0.894 is worth 35.39 USDC; the profile string truncates to 39.590001.
const renderSheet = () =>
  render(
    <WithdrawLiquiditySheet
      onClose={() => {}}
      availableShares={39.5900019}
      availableSharesUnits={39_590_001n}
      nav={0.894}
      instantFeeRate={0.01}
    />,
  );

// Without a lock or crisis position there is no impact step, so this signs directly.
const confirm = () => fireEvent.click(screen.getByRole("button", { name: /Confirm Withdrawal|Queue Withdrawal/ }));

describe("LpWithdraw v2 amounts", () => {
  it("signs the exact available gUSDC for Max, not a rounded USDC figure", async () => {
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Max" }));
    // The field must not read above the balance: the nearest cent of 35.39... is fine, but a
    // round-up would trip the "exceeds your available balance" guard on Max itself.
    expect(Number((screen.getByPlaceholderText("0.00") as HTMLInputElement).value)).toBeLessThanOrEqual(39.5900019 * 0.894);
    fireEvent.click(screen.getByText("INSTANT"));
    confirm();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(ADDRESS, "instant", 39_590_001n, 350_001n);
    expect(getInstantExitFee).toHaveBeenCalledWith(39.590001);
  });

  it("signs the on-chain balance for Max when the profile's own figure is rounded to cents", async () => {
    // risk-engine reports availableBalance with toFixed(2): 35.375982 arrives as "35.38", which
    // is more than the wallet holds, and the server answers "exceeds available (unfrozen) balance".
    const readAvailableSharesUnits = vi.fn().mockResolvedValue(35_375_982n);
    // 35.375982 gUSDC at 0.8995 is $31.82; 1% of it is the fee the sheet previewed.
    vi.mocked(getInstantExitFee).mockResolvedValueOnce({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.318 });
    render(
      <WithdrawLiquiditySheet
        onClose={() => {}}
        availableShares={35.38}
        availableSharesUnits={35_380_000n}
        readAvailableSharesUnits={readAvailableSharesUnits}
        nav={0.8995}
        instantFeeRate={0.01}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Max" }));
    fireEvent.click(screen.getByText("INSTANT"));
    confirm();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(readAvailableSharesUnits).toHaveBeenCalled();
    expect(sign).toHaveBeenCalledWith(ADDRESS, "instant", 35_375_982n, 318_001n);
  });

  it("never signs more than the on-chain balance for a near-Max typed amount", async () => {
    render(
      <WithdrawLiquiditySheet
        onClose={() => {}}
        availableShares={35.38}
        availableSharesUnits={35_380_000n}
        readAvailableSharesUnits={vi.fn().mockResolvedValue(35_375_982n)}
        nav={1}
        instantFeeRate={0.01}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "35.378" } });
    fireEvent.click(screen.getByText("INSTANT"));
    confirm();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(ADDRESS, "instant", 35_375_982n, 350_001n);
  });

  it("converts a typed USDC amount to shares at the NAV, rounded down", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValueOnce({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.1 });
    renderSheet();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("INSTANT"));
    confirm();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(ADDRESS, "instant", 11_185_682n, 100_001n);
  });

  it("queues a delayed exit in shares with no fee and never quotes one", async () => {
    renderSheet();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("ZERO FEE"));
    confirm();

    await waitFor(() => expect(delayedWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(ADDRESS, "delayed", 11_185_682n);
    expect(getInstantExitFee).not.toHaveBeenCalled();
  });

  it("asks the LP to confirm again when the fee rose above the signed maxFee (409)", async () => {
    const { RiskEngineHttpError } = await import("@/services/riskEngine");
    vi.mocked(instantWithdrawLP).mockRejectedValueOnce(new RiskEngineHttpError(409, "fee changed", undefined));
    vi.mocked(getInstantExitFee).mockResolvedValueOnce({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.1 });
    renderSheet();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("INSTANT"));
    confirm();

    expect(await screen.findByText(/exit fee changed while you confirmed/i)).toBeInTheDocument();
  });
});
