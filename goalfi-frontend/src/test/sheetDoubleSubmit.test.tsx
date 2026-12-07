import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";
import { WithdrawUsdcSheet } from "@/components/sheets/WithdrawUsdcSheet";

/**
 * Both handlers await several RPC reads (asset, balance, allowance) before the wallet hook reports
 * `isPending`, so for a second or two the Confirm button stayed live. Two quick taps sent two
 * deposits / two withdrawals. The guard must be synchronous, and must release on a failure so the
 * user can retry.
 */
const deposit = vi.fn();
const withdraw = vi.fn();

vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultLPDeposit: () => ({ deposit, isPending: false, error: null, receipt: { isSuccess: false, isLoading: false, isError: false }, reset: vi.fn() }),
  useWithdrawUsdc: () => ({ withdraw, isPending: false, error: null, receipt: { isSuccess: false, isLoading: false, isError: false } }),
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));
vi.mock("@/services/riskEngine", () => ({
  getEsGoalPosition: vi.fn(),
  getLine3Status: vi.fn(),
  getEsGoalParams: vi.fn(),
}));

const DEST = "0x2222222222222222222222222222222222222222";
let release: () => void = () => {};
const slow = () => new Promise<void>((resolve) => { release = resolve; });

beforeEach(() => {
  deposit.mockReset();
  withdraw.mockReset();
});

describe("AddLiquiditySheet", () => {
  it("sends one deposit for two rapid taps", async () => {
    deposit.mockImplementation(slow);
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={1} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    const confirm = screen.getByRole("button", { name: /Confirm & Mint/ });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(deposit).toHaveBeenCalledTimes(1);
  });

  it("lets the user retry after a failure", async () => {
    deposit.mockRejectedValueOnce(new Error("rejected")).mockResolvedValue(undefined);
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={1} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Mint/ }));
    await waitFor(() => expect(screen.getByText("rejected")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Mint/ }));
    expect(deposit).toHaveBeenCalledTimes(2);
  });
});

describe("WithdrawUsdcSheet", () => {
  it("sends one withdrawal for two rapid taps", async () => {
    withdraw.mockImplementation(slow);
    render(<WithdrawUsdcSheet onClose={() => {}} available={500} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.change(screen.getByPlaceholderText("0x..."), { target: { value: DEST } });
    const confirm = screen.getByRole("button", { name: /Confirm|Withdraw/i, hidden: false });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(withdraw).toHaveBeenCalledTimes(1);
    release();
  });

  it("locks the amount, Max and destination while the withdrawal is in flight", async () => {
    withdraw.mockImplementation(slow);
    render(<WithdrawUsdcSheet onClose={() => {}} available={500} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.change(screen.getByPlaceholderText("0x..."), { target: { value: DEST } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm|Withdraw/i }));
    await waitFor(() => expect(screen.getByPlaceholderText("0x...")).toBeDisabled());
    expect(screen.getByPlaceholderText("0.00")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Max" })).toBeDisabled();
    release();
  });

  it("unlocks the fields after a failure so the user can correct and retry", async () => {
    withdraw.mockRejectedValueOnce(new Error("rejected"));
    render(<WithdrawUsdcSheet onClose={() => {}} available={500} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.change(screen.getByPlaceholderText("0x..."), { target: { value: DEST } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm|Withdraw/i }));
    await waitFor(() => expect(screen.getByText("rejected")).toBeInTheDocument());
    expect(screen.getByPlaceholderText("0x...")).not.toBeDisabled();
    expect(screen.getByPlaceholderText("0.00")).not.toBeDisabled();
  });
});
