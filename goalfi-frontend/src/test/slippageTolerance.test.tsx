import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { getInstantExitQuote } from "@/services/riskEngine";

/**
 * The instant-exit gear and the panel it opens — Figma 707:4203 / 710:4265 / 710:4264.
 *
 * The gear was drawn into the badge row from the start but was inert, and because it sat
 * inside the channel tile — which was itself a <button> — tapping it only ever selected the
 * channel. So the two things worth pinning here are that it now opens the panel *without*
 * selecting anything, and that the floor it governs is the engine's own number: this sheet
 * must never print `amount x (1 - tolerance)` as if a contract had agreed to it.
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
  getInstantExitQuote: vi.fn(),
}));

vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));

vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

const quoteMock = vi.mocked(getInstantExitQuote);

/** A live fee is required, or the instant tile is disabled and never selects. */
const openSheet = () => {
  render(
    <WithdrawLiquiditySheet
      onClose={() => {}}
      availableShares={1000}
      nav={1}
      instantFeeRate={0.035}
      utilizationBps={1600}
    />,
  );
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
};

const gear = () => screen.getByRole("button", { name: "Configure slippage tolerance" });

describe("instant-exit slippage tolerance", () => {
  it("opens the panel from the gear without selecting the channel", () => {
    quoteMock.mockRejectedValue(new Error("not deployed"));
    openSheet();

    expect(screen.queryByText("Slippage Tolerance")).toBeNull();

    fireEvent.click(gear());

    expect(screen.getByText("Slippage Tolerance")).toBeTruthy();
    // The gear is not a channel vote — this is why the tile stopped being a <button>.
    expect(screen.getByRole("radio", { name: "Instant withdrawal channel" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("defaults to 0.5% and moves the selection on tap", () => {
    quoteMock.mockRejectedValue(new Error("not deployed"));
    openSheet();
    fireEvent.click(gear());

    expect(screen.getByRole("radio", { name: "0.5 %" })).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("radio", { name: "1.0 %" }));

    expect(screen.getByRole("radio", { name: "1.0 %" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "0.5 %" })).toHaveAttribute("aria-checked", "false");
  });

  it("prints the engine's own floor, and quotes it against the chosen tolerance", async () => {
    quoteMock.mockResolvedValue({
      quoteId: "q-1",
      shares: 100,
      navPerShare: 1,
      grossAssets: 100,
      penaltyBps: 350,
      penaltyAssets: 3.5,
      netAssets: 96.5,
      minAssetsOut: 96.02,
      slippageToleranceBps: 50,
      engineSignature: "0xabc",
      expiresAt: 0,
    });
    openSheet();
    fireEvent.click(screen.getByText("INSTANT"));

    await waitFor(() => expect(screen.getByText("$ 96.02")).toBeTruthy());

    expect(quoteMock).toHaveBeenCalledWith(
      expect.objectContaining({ shares: 100, slippageToleranceBps: 50 }),
    );
    // A floor the withdraw call cannot carry is labelled as indicative, not promised.
    expect(screen.getByText(/indicative, not enforced on-chain/)).toBeTruthy();
  });

  it("em-dashes the floor and says why when the engine cannot quote one", async () => {
    quoteMock.mockRejectedValue(new Error("404"));
    openSheet();
    fireEvent.click(screen.getByText("INSTANT"));

    await waitFor(() =>
      expect(screen.getByText(/does not quote a slippage floor yet/)).toBeTruthy(),
    );
    // The fee-based "You Receive" still reads $ 96.50; what must NOT appear is a floor
    // we derived ourselves from the tolerance (100 × 0.995 = 99.50).
    expect(screen.queryByText(/99\.50/)).toBeNull();
    expect(screen.getByText(/Min\. received at 0\.5 % slippage/)).toBeTruthy();
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));
