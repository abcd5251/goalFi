import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { delayedWithdrawLP, getInstantExitFee, instantWithdrawLP } from "@/services/riskEngine";

/**
 * QA items 4 and 7 on the LP withdraw sheet:
 *  - two quick taps on Confirm create one withdrawal, on either channel;
 *  - a busy pool's high fee is what the preview shows, and "You Receive" is that fee applied;
 *  - the preview is never older than the fee that gets signed. Profile used to read
 *    `/vault/instant-exit-fee` once on mount, so a pool that got busy after the page loaded
 *    showed the old low fee, and submit then signed the fresh, higher one without a word.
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
    delayedWithdrawLP: vi.fn(),
    instantWithdrawLP: vi.fn(),
    getInstantExitFee: vi.fn(),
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

beforeEach(() => {
  vi.clearAllMocks();
  sign.mockImplementation(async (wallet: string, action: string, amount = 0n, maxFee = 0n) => ({
    message: { wallet, action, amount: String(amount), maxFee: String(maxFee), withdrawalId: "", nonce: `0x${"11".repeat(32)}`, deadline: "1" },
    signature: "0x1234",
  }));
  vi.mocked(instantWithdrawLP).mockResolvedValue({} as never);
  vi.mocked(delayedWithdrawLP).mockResolvedValue({ status: "Queued", id: "w-1" } as never);
});

const confirmButton = () => screen.getByRole("button", { name: /Confirm Withdrawal|Queue Withdrawal/ });

describe("LP withdraw double tap (QA #4)", () => {
  it.each([
    ["INSTANT", instantWithdrawLP],
    ["ZERO FEE", delayedWithdrawLP],
  ] as const)("sends one %s withdrawal for two rapid taps", async (channel, call) => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.1 } as never);
    let release: () => void = () => {};
    vi.mocked(call as typeof instantWithdrawLP).mockImplementation(() => new Promise<never>((resolve) => { release = () => resolve({} as never); }));
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} availableSharesUnits={100_000_000n} nav={1} instantFeeRate={0.01} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText(channel));

    const button = confirmButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    fireEvent.click(button);
    release();
    await waitFor(() => expect(sign).toHaveBeenCalledTimes(1));
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("Instant withdraw when the pool is busy (QA #7)", () => {
  it("previews the high fee and the amount it leaves", () => {
    render(
      <WithdrawLiquiditySheet onClose={() => {}} availableShares={200} nav={1} instantFeeRate={0.15} utilizationBps={9_500} />,
    );
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("INSTANT"));

    expect(screen.getByText("15%")).toBeInTheDocument();
    expect(screen.getByText("95%")).toBeInTheDocument();
    expect(screen.getByText("$ 85.00")).toBeInTheDocument();
  });

  it("re-reads the live fee when the sheet opens, so the preview is not the page-load figure", () => {
    const onRefreshInstantFee = vi.fn();
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={200} nav={1} instantFeeRate={0.01} onRefreshInstantFee={onRefreshInstantFee} />);
    expect(onRefreshInstantFee).toHaveBeenCalledTimes(1);
  });

  it("refuses to sign a fee higher than the one previewed, and refreshes the preview", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 9_500, feeBps: 1_500, feePercent: 15, feeAssets: 15 } as never);
    const onRefreshInstantFee = vi.fn();
    render(
      <WithdrawLiquiditySheet onClose={() => {}} availableShares={200} nav={1} instantFeeRate={0.01} onRefreshInstantFee={onRefreshInstantFee} />,
    );
    onRefreshInstantFee.mockClear();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());

    expect(await screen.findByText(/exit fee rose to 15%/i)).toBeInTheDocument();
    expect(sign).not.toHaveBeenCalled();
    expect(instantWithdrawLP).not.toHaveBeenCalled();
    expect(onRefreshInstantFee).toHaveBeenCalledTimes(1);
  });

  it("signs the fee it previewed when the live fee has not moved", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 9_500, feeBps: 1_500, feePercent: 15, feeAssets: 15 } as never);
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={200} availableSharesUnits={200_000_000n} nav={1} instantFeeRate={0.15} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(expect.any(String), "instant", 100_000_000n, 15_000_001n);
  });

  it("refreshes the preview after a 409 so the next confirm shows the new fee", async () => {
    const { RiskEngineHttpError } = await import("@/services/riskEngine");
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 1 } as never);
    vi.mocked(instantWithdrawLP).mockRejectedValueOnce(new RiskEngineHttpError(409, "fee changed", undefined));
    const onRefreshInstantFee = vi.fn();
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={200} nav={1} instantFeeRate={0.01} onRefreshInstantFee={onRefreshInstantFee} />);
    onRefreshInstantFee.mockClear();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());

    expect(await screen.findByText(/exit fee changed while you confirmed/i)).toBeInTheDocument();
    expect(onRefreshInstantFee).toHaveBeenCalledTimes(1);
  });
});

/**
 * QA #60-62. The risk-engine runs the redeem itself and, when the vault refuses, answers 500
 * with viem's whole revert text behind "Instant withdraw pipeline aborted:". That text named the
 * error but also carried the contract call dump, and the sheet printed it verbatim.
 */
describe("Instant withdraw refused by the vault (QA #60-62)", () => {
  const engineRevert = (error: string) =>
    `Instant withdraw pipeline aborted: The contract function "executeSecureRedeem" reverted.\n\nError: ${error}\n\nContract Call:\n  address:   0x638cD4968CF8C97Af542b04cF56245b296B35F20\n  function:  executeSecureRedeem(address user, uint256 shares, uint256 fee, bytes auth)\n  args:      (0x1111111111111111111111111111111111111111, 10000000, 100000, 0x1234)\n  sender:    0x738b3E69AB9303b6803a2D8Ba5e6B824B966B9C0\n\nVersion: viem@2.47.6`;

  it.each([
    ["OutflowLimitReached(uint256 requested, uint256 remaining)\n                      (10000000, 0)", /daily withdrawal limit/i],
    ["BufferActive()", /withdrawals are on hold/i],
    ["EnforcedPause()", /paused for a moment/i],
  ])("names %s in plain words, with no contract dump", async (error, expected) => {
    const { RiskEngineHttpError } = await import("@/services/riskEngine");
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.1 } as never);
    vi.mocked(instantWithdrawLP).mockRejectedValueOnce(new RiskEngineHttpError(500, engineRevert(error), undefined));
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());

    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.queryByText(/Contract Call|executeSecureRedeem|viem@/)).toBeNull();
  });

  it("never shows the raw dump for a revert it cannot name", async () => {
    const { RiskEngineHttpError } = await import("@/services/riskEngine");
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.1 } as never);
    vi.mocked(instantWithdrawLP).mockRejectedValueOnce(new RiskEngineHttpError(500, engineRevert("SomethingNew()"), undefined));
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());

    expect(await screen.findByText(/couldn't be completed/i)).toBeInTheDocument();
    expect(screen.queryByText(/Contract Call|executeSecureRedeem|viem@/)).toBeNull();
  });
});

/**
 * QA #66: the exit fee rises between the preview and the signature. The guard used to compare
 * bps only, skip itself when the quote had no `feeBps`, and sign whatever `feeAssets` the fresh
 * quote carried — so the dollar fee could exceed the one "You Receive" was built on.
 */
describe("Exit fee rises while confirming an instant withdraw (QA #66)", () => {
  const start = () => {
    const onRefreshInstantFee = vi.fn();
    render(
      <WithdrawLiquiditySheet
        onClose={() => {}}
        availableShares={200}
        availableSharesUnits={200_000_000n}
        nav={1}
        instantFeeRate={0.01}
        onRefreshInstantFee={onRefreshInstantFee}
      />,
    );
    onRefreshInstantFee.mockClear();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(confirmButton());
    return onRefreshInstantFee;
  };

  it("refuses a quote with no feeBps instead of skipping the check", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeAssets: 1 } as never);
    const refresh = start();

    expect(await screen.findByText(/exit fee rose while you confirmed/i)).toBeInTheDocument();
    expect(sign).not.toHaveBeenCalled();
    expect(instantWithdrawLP).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refuses a dollar fee above the preview even when the rate reads the same", async () => {
    // Previewed: 1% of $100 = $1.00. Quoted: $1.50 at a feeBps that still says 1%.
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 1.5 } as never);
    const refresh = start();

    expect(await screen.findByText(/exit fee rose while you confirmed/i)).toBeInTheDocument();
    expect(sign).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("names the new rate when the rate itself rose", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 250, feePercent: 2.5, feeAssets: 2.5 } as never);
    start();

    expect(await screen.findByText(/exit fee rose to 2.5%/i)).toBeInTheDocument();
    expect(sign).not.toHaveBeenCalled();
  });

  it("signs the lower quoted fee when the fee fell", async () => {
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 50, feePercent: 0.5, feeAssets: 0.5 } as never);
    start();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    expect(sign).toHaveBeenCalledWith(expect.any(String), "instant", 100_000_000n, 500_001n);
  });

  it("never signs a maxFee above the previewed fee, even inside the rounding tolerance", async () => {
    // Previewed fee: $1.000000, so at most 1_000_001 units with the one-unit tolerance. The
    // quote's own +1 padding would make it 1_000_002; the signed ceiling is held to the preview.
    vi.mocked(getInstantExitFee).mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 1.000001 } as never);
    start();

    await waitFor(() => expect(instantWithdrawLP).toHaveBeenCalled());
    const maxFee = sign.mock.calls[0][3] as bigint;
    expect(maxFee).toBe(1_000_001n);
    // So what arrives is never below the preview's $99.00 by more than one base unit.
    expect(100_000_000n - maxFee).toBeGreaterThanOrEqual(99_000_000n - 1n);
  });
});

/**
 * QA #86: deposit above the Tier 1 threshold, then withdraw before the weekly batch. The engine
 * grants Tier 1 only if the wallet still holds vault shares at the batch, so taking everything
 * out costs it and a partial withdrawal does not. The flow says so, and never names an amount.
 */
describe("Tier 1 pending at withdrawal (QA #86)", () => {
  const NOTE =
    "Your first-deposit reward is decided at the next weekly batch, and only if you still have liquidity in the vault then. Withdrawing everything now means it won't be granted.";

  it("shows the note when the whole position is withdrawn, with no esGOAL amount", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} tier1AwaitingBatch />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });

    const note = screen.getByText(NOTE);
    expect(note).toBeInTheDocument();
    expect(note.textContent).not.toMatch(/\d[\d.,]*\s*esGOAL/i);
  });

  it("says nothing on a partial withdrawal, which keeps the award", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} tier1AwaitingBatch />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "10" } });
    expect(screen.queryByText(/first-deposit reward/i)).toBeNull();
  });

  it("stops at Before you withdraw and repeats the note there before signing", async () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} tier1AwaitingBatch />);
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
    fireEvent.click(screen.getByText("ZERO FEE"));
    fireEvent.click(confirmButton());

    const dialog = await screen.findByRole("dialog", { name: "Before you withdraw" });
    expect(dialog).toHaveTextContent(NOTE);
    expect(dialog.textContent).not.toMatch(/\d[\d.,]*\s*esGOAL/i);
    expect(sign).not.toHaveBeenCalled();
  });

  it("says nothing about Tier 1 when no award is waiting", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1} instantFeeRate={0.01} />);
    expect(screen.queryByText(/first-deposit reward/i)).toBeNull();
  });
});
