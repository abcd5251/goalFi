import { describe, expect, it, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";

const deposit = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultLPDeposit: () => ({
    deposit,
    isPending: false,
    error: null,
    receipt: { isSuccess: false },
    reset: vi.fn(),
  }),
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

// The sheet renders `TierRewardNote`, which reads the Line ③ programme. No wallet is passed
// here, so nothing is fetched — the mock only has to satisfy the import.
vi.mock("@/services/riskEngine", () => ({
  delayedWithdrawLP: vi.fn(),
  instantWithdrawLP: vi.fn(),
  // The instant exit signs the quoted fee as its maxFee, so the sheet reads it at submit.
  getInstantExitFee: vi.fn().mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.01 }),
  RiskEngineHttpError: class extends Error {
    status = 0;
  },
  getEsGoalPosition: vi.fn(),
  getLine3Status: vi.fn(),
  getEsGoalParams: vi.fn(),
}));

/**
 * The deposit sheet's "Current NAV" is the price the vault will mint at, and it has two
 * candidate sources that do not agree.
 *
 * Read on Base Sepolia, 2026-09-13:
 *
 *   totalAssets / totalSupply          = 1.0340759…   ← `/vault/entry-nav.currentNav`
 *   convertToAssets(1 share) = lpNav() = 1.013663     ← what `deposit()` actually prices against
 *
 * The 2% gap is player money: $456.90 of gCash and $22,173 of unclaimed winnings sit inside
 * `totalAssets` without being LP equity (ADR-002). The vault overrides the ERC4626 conversions
 * to price off `lpNav()`, so the raw ratio is nobody's NAV — and this tile exists to say
 * whether the deposit mints above or below the LP's own weighted entry, which the wrong
 * basis inverts for anyone sitting between the two figures.
 */

const RAW_RATIO = 1.0340759471365975;
const MINT_PRICE = 1.013663;

const props = {
  onClose: () => {},
  available: 500,
  nav: MINT_PRICE,
};

describe("deposit sheet mint price", () => {
  it("prints the price the vault mints at", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={MINT_PRICE} />);

    expect(screen.getByText("$1.0137")).toBeTruthy();
    expect(screen.queryByText("$1.0341")).toBeNull();
  });

  /**
   * The inversion this prevents: an LP whose weighted entry is 1.02 mints BELOW at 1.0137 and
   * ABOVE at the raw ratio's 1.0341. Same deposit, opposite conclusion.
   */
  it("puts the LP's entry on the correct side of the mint price", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={MINT_PRICE} />);

    const entry = Number(screen.getByText("$1.0200").textContent!.replace("$", ""));
    const mint = Number(screen.getByText("$1.0137").textContent!.replace("$", ""));

    expect(mint).toBeLessThan(entry);
    expect(RAW_RATIO).toBeGreaterThan(entry);
  });

  /** A dash costs one unknown; a confidently wrong entry price costs the decision. */
  it("shows a dash rather than a fallback when the chain read failed", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={null} />);

    const dashes = screen.getAllByText("—");
    expect(dashes.length).toBeGreaterThan(0);
    expect(screen.queryByText("$1.0341")).toBeNull();
  });
});

describe("deposit sheet input guards", () => {
  const type = (value: string) =>
    fireEvent.change(document.querySelector("input")!, { target: { value } });
  const confirm = () => screen.getByText("Confirm & Mint gUSDC").closest("button")!;

  it("blocks an amount above the USDC balance, with the reason on screen", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={MINT_PRICE} />);
    type("500.01");
    expect(screen.getByText("Amount exceeds your available USDC balance.")).toBeTruthy();
    expect(confirm().disabled).toBe(true);
  });

  it("clears a failed amount's transaction error when the amount is corrected", async () => {
    deposit.mockRejectedValueOnce(new Error("Insufficient USDC"));
    render(<AddLiquiditySheet {...props} />);
    type("300");
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Insufficient USDC"));

    type("200");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(confirm()).toBeEnabled();
  });

  it("blocks a dust amount that rounds to nothing", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={MINT_PRICE} />);
    type("0.000001");
    expect(screen.getByText(/Too small to mint gUSDC/)).toBeTruthy();
    expect(confirm().disabled).toBe(true);
  });

  it("allows the full balance", () => {
    render(<AddLiquiditySheet {...props} entryNav={1.02} currentNav={MINT_PRICE} />);
    type("500");
    expect(confirm().disabled).toBe(false);
  });
});
