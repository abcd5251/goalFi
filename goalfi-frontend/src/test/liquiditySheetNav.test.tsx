import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";

/**
 * Both sheets used to default to `nav = 1.25` — a hardcoded share price. When the vault API
 * was unreachable that produced a confident mint/redemption quote the vault would never
 * honour (e.g. "100 gUSDC → $125.00"). With no live NAV the quote must read "—".
 */
vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultLPDeposit: () => ({
    deposit: vi.fn(),
    isPending: false,
    error: null,
    receipt: { isSuccess: false },
    reset: vi.fn(),
  }),
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

// These sheets render `TierRewardNote`, which reads the Line ③ programme. No wallet is passed
// in these cases, so nothing is actually fetched — the mock just has to satisfy the import.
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

// The withdraw sheet reads the wallet's veGOAL lock to warn about the auto-unlock.
// These wallets have no lock, so the warning stays hidden — see withdrawAutoUnlockWarning.
vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: undefined }),
}));

// No crisis-rescue esGOAL on these wallets, so §10.3's wipe warning stays hidden — see
// withdrawCrisisSubsidyBurn.
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("liquidity sheets without a live NAV", () => {
  it("renders the real NAV it was handed", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={2} />);

    expect(screen.getByText(/^NAV /)).toHaveTextContent("NAV 2");
  });

  it("quotes minted shares against the live NAV", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={2} />);

    // 100 USDC at NAV 2.00 → 50.00 gUSDC
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });

    expect(screen.getByText("50.00")).toBeInTheDocument();
  });

  it("quotes no minted shares when the NAV is missing", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={null} />);

    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });

    // The old 1.25 default would have confidently shown "80.00" here.
    expect(screen.queryByText("80.00")).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("shows a dash instead of a NAV when the vault API gave none", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={null} />);

    expect(screen.getByText(/^NAV /)).toHaveTextContent("NAV —");
    // And never the old hardcoded 1.25 default.
    expect(screen.queryByText(/1\.25/)).toBeNull();
  });

  it("does not fall back to the 1.25 default when nav is omitted entirely", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} />);

    expect(screen.getByText(/^NAV /)).toHaveTextContent("NAV —");
    expect(screen.queryByText(/1\.25/)).toBeNull();
  });

  it("withdraw sheet quotes no payout value without a NAV", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={null} />);

    // The True Value row is always on, so the assertion is that it dashes the NAV out
    // rather than that it is absent — no invented share price may leak into the sheet.
    expect(screen.getByText(/True Value:/)).toBeInTheDocument();
    expect(screen.getByText(/at — USDC\/gUSDC/)).toBeInTheDocument();
    expect(screen.queryByText(/1\.25/)).toBeNull();
    expect(screen.queryByText(/125\.00/)).toBeNull();
  });

  // Figma 699:3757. The row tells the LP what the shares this request burns are worth and
  // at which NAV, so it has to be legible before an amount is typed, not only after.
  it("withdraw sheet shows the True Value row before an amount is entered", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1.5} />);

    expect(screen.getByText(/True Value:/)).toBeInTheDocument();
    expect(screen.getByText(/at 1\.5000 USDC\/gUSDC/)).toBeInTheDocument();
    // No amount yet, so there is no value to quote.
    expect(screen.getByText(/^\$\s*—$/)).toBeInTheDocument();
  });

  it("withdraw sheet prices the True Value and the shares it burns once an amount is typed", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1.5} />);

    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "30" } });

    // The field is USDC, so $30 out burns 30 / 1.5 = 20.00 shares.
    expect(screen.getByText("$30.00")).toBeInTheDocument();
    expect(screen.getByText(/burns 20\.00 gUSDC/)).toBeInTheDocument();
  });

  // The utilization is what sets the dynamic fee beside it, so an absent read dashes out
  // rather than rendering a plausible-looking zero.
  it("withdraw sheet reports pool utilization from the fee payload, and dashes it when absent", () => {
    const { unmount } = render(
      <WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1.5} utilizationBps={7200} />,
    );

    expect(screen.getByText("72%")).toBeInTheDocument();
    unmount();

    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1.5} />);

    expect(screen.getByText(/Pool Utilization/)).toHaveTextContent("Pool Utilization —");
  });

  it("withdraw sheet still renders a real NAV when one is supplied", () => {
    render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={100} nav={1.01} />);

    expect(screen.getByText(/Available:/)).toBeInTheDocument();
    expect(screen.queryByText(/1\.25/)).toBeNull();
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));

describe("AddLiquiditySheet Max", () => {
  it("rounds the balance down, so Max never asks for more than the wallet holds", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={10.006} nav={1} />);

    fireEvent.click(screen.getByRole("button", { name: "Max" }));

    // 10.006 rounded to 10.01 and the deposit then failed with "Insufficient USDC".
    expect(screen.getByRole("spinbutton")).toHaveValue(10);
  });
});
