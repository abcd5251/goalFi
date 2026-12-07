import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GoalTradeSheet } from "@/components/sheets/GoalTradeSheet";

/**
 * The risk engine prices $GOAL swaps linearly and sets `amountOutMinimum` 50 bps under
 * that figure. The pool does not behave linearly: measured 2026-09-17, a $1,000 buy comes
 * in 4.74% below the quote, so the router's floor cannot be met and the swap reverts —
 * after the user has signed and paid gas.
 *
 * The sheet reads the pool itself and refuses to submit a trade it can see will revert,
 * naming the slippage that would clear it — or, when no tolerance the picker offers would,
 * saying so instead of pointing at a control that cannot get there. These figures are the
 * measured ones.
 */

const trade = vi.fn().mockResolvedValue(undefined);
let receipt: { isSuccess: boolean; isLoading: boolean; isError?: boolean } = { isSuccess: false, isLoading: false };
const quotePoolOutput = vi.fn();

/** The engine's linear rate: 9.940345546380994 $GOAL per USDC. */
const RATE = 9.940345546380994;

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F", isSmartAccount: false }),
}));

vi.mock("wagmi", () => ({ usePublicClient: () => ({}) }));

vi.mock("@/hooks/useGoalTrade", () => ({
  useGoalTrade: () => ({
    trade,
    isPending: false,
    error: null,
    receipt,
    reset: vi.fn(),
  }),
}));

vi.mock("@/lib/uniswapQuoter", () => ({ quotePoolOutput: (...args: unknown[]) => quotePoolOutput(...args) }));

vi.mock("@/services/riskEngine", () => ({
  getGoalQuote: vi.fn(),
  getGoalPrice: vi.fn().mockResolvedValue({
    goalUsdPrice: 0.10029832417274268,
    asOf: 1_758_000_000,
    configured: true,
  }),
  // Linear, exactly as the engine answers today.
  getGoalSwapTx: vi.fn().mockImplementation(async (side, amount, _recipient, slippageBps) => ({
    side,
    configured: true,
    goalUsdPrice: 0.10029832417274268,
    expectedOut: RATE * amount,
    slippageBps: slippageBps ?? 50,
    tokenIn: "0x3ecaf8258b41d35f15e8a1eafc690116b011cf1c",
    tokenOut: "0xd95a0C2F9220C5422632161dB814f8D2cD292a47",
    amountInRaw: String(BigInt(Math.round(amount * 1e6))),
    expectedOutRaw: "0",
    amountOutMinimumRaw: String(
      BigInt(Math.round(RATE * amount * (1 - (slippageBps ?? 50) / 10_000) * 1e18)),
    ),
    router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
    poolFee: 3000,
    approval: { token: "0x0", spender: "0x0", amount: "0" },
    swap: { to: "0x0", method: "exactInputSingle", params: {}, callData: "0x" },
  })),
}));

/** $GOAL, 18 decimals, from a plain decimal figure — the quoter's return shape. */
const goalWei = (amount: number) => BigInt(Math.round(amount * 1e6)) * 10n ** 12n;

beforeEach(() => {
  vi.clearAllMocks();
  receipt = { isSuccess: false, isLoading: false };
  // The pool's real answer for a $1,000 buy: 9,469.0175 $GOAL — 4.74% under the quote.
  quotePoolOutput.mockResolvedValue(9_469_017_500_000_000_000_000n);
});

const openBuy = (available = 10_000) =>
  render(<GoalTradeSheet side="buy" available={available} onClose={() => {}} onConfirmed={() => {}} />);

const enterAmount = (value: string) =>
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value } });

/** The picker is collapsed as drawn; the presets only exist once it is opened. */
const openSlippage = () => fireEvent.click(screen.getByRole("button", { name: /slippage tolerance/i }));

describe("GoalTradeSheet price impact", () => {
  it("states the impact the engine's quote does not model", async () => {
    openBuy();
    enterAmount("1000");

    expect(await screen.findByText("4.7%")).toBeInTheDocument();
    expect(screen.getByText(/moves the pool by 4\.74%/)).toBeInTheDocument();
  });

  it("grades the readout on the design's thresholds", async () => {
    // 10.8% — the design's third state (Figma 3052:2826), in brand red (2191:2333).
    quotePoolOutput.mockResolvedValue(goalWei(RATE * 1000 * (1 - 0.108)));
    openBuy();
    enterAmount("1000");

    const value = await screen.findByText("10.8%");
    expect(value.className).toContain("#EA1955");
  });

  it("refuses to submit a trade that would revert, and names the setting that clears it", async () => {
    // 1.5% under the quote: 1.75% clears it, and the picker goes to 2.0%.
    quotePoolOutput.mockResolvedValue(goalWei(RATE * 1000 * (1 - 0.015)));
    openBuy();
    enterAmount("1000");

    const button = await screen.findByRole("button", { name: /raise slippage to continue/i });
    expect(button).toBeDisabled();
    expect(
      screen.getByText((_, element) => /Raise it above 1\.7[56]%/.test(element?.textContent ?? "") && element?.tagName === "P"),
    ).toBeInTheDocument();

    fireEvent.click(button);
    expect(trade).not.toHaveBeenCalled();
  });

  it("lets the trade through once a preset covers the impact", async () => {
    quotePoolOutput.mockResolvedValue(goalWei(RATE * 1000 * (1 - 0.015)));
    openBuy();
    enterAmount("1000");
    await screen.findByText("1.5%");

    openSlippage();
    fireEvent.click(screen.getByRole("radio", { name: "2.0 %" }));

    const button = await screen.findByRole("button", { name: /^buy \$goal$/i });
    await waitFor(() => expect(button).toBeEnabled());

    fireEvent.click(button);
    await waitFor(() => expect(trade).toHaveBeenCalledWith("buy", "1000", 200, expect.any(BigInt)));
  });

  it("says to reduce the amount when no tolerance the picker offers would clear it", async () => {
    // The measured 4.74% needs 5.00% — the picker stops at 2.0 %, so raising it is not a
    // remedy and the sheet must not pretend otherwise.
    openBuy();
    enterAmount("1000");

    const button = await screen.findByRole("button", { name: /reduce the amount/i });
    expect(button).toBeDisabled();
    expect(
      screen.getByText((_, element) =>
        /above the 2\.0 % maximum/.test(element?.textContent ?? "") && element?.tagName === "P",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /raise slippage/i })).not.toBeInTheDocument();
  });

  it("shows no impact warning on a trade too small to move the pool", async () => {
    // $1: the pool pays 9.9399 against a 9.940345 quote.
    quotePoolOutput.mockResolvedValue(9_939_900_000_000_000_000n);
    openBuy();
    enterAmount("1");

    await screen.findByText("<0.01%");
    expect(screen.queryByText(/moves the pool by/)).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^buy \$goal$/i })).toBeEnabled();
  });

  it("does not claim zero impact when the pool cannot be reached", async () => {
    quotePoolOutput.mockResolvedValue(null);
    openBuy();
    enterAmount("1000");

    await waitFor(() => expect(screen.getByRole("button", { name: /^buy \$goal$/i })).toBeEnabled());
    // The row is always drawn; unknown reads as an em dash, never as the green of a good trade.
    expect(screen.getByText("Price Impact").parentElement?.textContent).toContain("—");
    expect(screen.queryByText(/moves the pool by/)).not.toBeInTheDocument();
  });

  it("prints the pool fee as 0.30%, not 30%", async () => {
    // `poolFee` arrives in Uniswap's units (3000 = 0.30%); the sheet used to divide it as
    // if it were basis points and tell the user the pool charged 30%.
    openBuy();
    enterAmount("1000");

    expect(await screen.findByText(/0\.30% pool fee/)).toBeInTheDocument();
  });
});

describe("GoalTradeSheet states", () => {
  it("collapses the slippage picker until it is opened", async () => {
    openBuy();
    await screen.findByText(/^1 USDC =/);

    expect(screen.queryByRole("radio", { name: "0.5 %" })).not.toBeInTheDocument();
    openSlippage();
    expect(screen.getByRole("radio", { name: "0.5 %" })).toBeChecked();
  });

  it("blocks an amount above the balance and says which token is short", async () => {
    openBuy(500);
    await screen.findByText(/^1 USDC =/);
    enterAmount("900");

    const button = screen.getByRole("button", { name: /insufficient usdc/i });
    expect(button).toBeDisabled();
  });

  it("asks for an amount before anything has been typed", async () => {
    openBuy();
    await screen.findByText(/^1 USDC =/);

    expect(screen.getByRole("button", { name: /enter usdc amount/i })).toBeDisabled();
    expect(screen.getByText("You will receive").parentElement?.textContent).toContain("—");
  });

  it("draws the sell side with its own tokens and rate", async () => {
    render(<GoalTradeSheet side="sell" available={1200} onClose={() => {}} onConfirmed={() => {}} />);

    expect(screen.getByRole("heading", { name: "Sell $Goal" })).toBeInTheDocument();
    expect(screen.getByText("1,200.00 $Goal")).toBeInTheDocument();
    expect(await screen.findByText(/^1 \$GOAL = \$0\.1003 USDC$/)).toBeInTheDocument();
  });

  it("prices a buy in $GOAL per USDC", async () => {
    openBuy();

    expect(await screen.findByText(/^1 USDC = 9\.9703 \$GOAL$/)).toBeInTheDocument();
  });

  it("falls back to the live quote's rate when the price feed has no value", async () => {
    // The engine's TWAP answers `goalUsdPrice: null` until it has an observation.
    const { getGoalPrice } = await import("@/services/riskEngine");
    vi.mocked(getGoalPrice).mockResolvedValueOnce({ goalUsdPrice: null, asOf: null, configured: true } as never);
    openBuy();
    await screen.findByText(/^1 USDC = — \$GOAL$/);
    enterAmount("10");

    expect(await screen.findByText(/^1 USDC = 9\.9403 \$GOAL$/)).toBeInTheDocument();
  });
});

describe("GoalTradeSheet edge cases (QA #23 / #91)", () => {
  it("explains a blocked trade even when the impact is under the 1% banner threshold", async () => {
    // 0.3% under the quote: green in the readout, but more than the default 0.5% minus margin.
    quotePoolOutput.mockResolvedValue(goalWei(RATE * 1000 * (1 - 0.003)));
    openBuy();
    enterAmount("1000");

    const button = await screen.findByRole("button", { name: /raise slippage to continue/i });
    expect(button).toBeDisabled();
    expect(
      screen.getByText((_, element) => /Raise it above 0\.5[56]%/.test(element?.textContent ?? "") && element?.tagName === "P"),
    ).toBeInTheDocument();
  });

  it("says the swap did not go through when it reverts on-chain, naming the button to retry", async () => {
    receipt = { isSuccess: false, isLoading: false, isError: true };
    openBuy();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The swap did not go through, so nothing was traded. Tap Buy $Goal to try again.",
    );
  });
});
