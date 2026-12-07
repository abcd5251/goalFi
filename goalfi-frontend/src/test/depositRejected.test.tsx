import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { UserRejectedRequestError } from "viem";
import { renderWithClient as render } from "./renderWithClient";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";

/**
 * QA #69. Rejecting the approval (approve + deposit go out as one batch) surfaced viem's
 * multi-line "User rejected the request. Request Arguments: … Version: viem@…" verbatim.
 */
const deposit = vi.fn();

vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultLPDeposit: () => ({ deposit, isPending: false, error: null, receipt: { isSuccess: false, isLoading: false, isError: false }, reset: vi.fn() }),
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));
vi.mock("@/services/riskEngine", () => ({
  getEsGoalPosition: vi.fn(),
  getLine3Status: vi.fn(),
  getEsGoalParams: vi.fn(),
}));

beforeEach(() => deposit.mockReset());

const rejection = () =>
  new UserRejectedRequestError(
    new Error("User rejected the request.\n\nRequest Arguments:\n  from: 0x1111\n  to: 0x3eCA\n\nVersion: viem@2.47.6"),
  );

describe("Deposit when the approval is rejected (QA #69)", () => {
  it("says the request was cancelled and nothing was spent, without viem's dump", async () => {
    deposit.mockRejectedValueOnce(rejection());
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={1} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Mint/ }));

    expect(await screen.findByText(/cancelled the request in your wallet\. Nothing was spent/i)).toBeInTheDocument();
    expect(screen.queryByText(/Request Arguments|viem@/)).toBeNull();
  });

  it("lets the user retry after rejecting", async () => {
    deposit.mockRejectedValueOnce(rejection()).mockResolvedValue(undefined);
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={1} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Mint/ }));
    await screen.findByText(/cancelled the request/i);
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Mint/ }));
    await waitFor(() => expect(deposit).toHaveBeenCalledTimes(2));
  });
});
