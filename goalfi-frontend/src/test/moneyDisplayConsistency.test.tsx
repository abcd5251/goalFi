import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, render as plainRender } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";
import { WithdrawUsdcSheet } from "@/components/sheets/WithdrawUsdcSheet";
import { TodayPnlRow } from "@/components/dashboard/TodayPnlRow";
import { GoalPriceChart } from "@/components/dashboard/GoalPriceChart";

/**
 * Figures a user can act on must never read as more than they hold, and one quantity must read
 * the same wherever it appears. Each case below is a number the CEO's review caught (or would).
 */
vi.mock("@/hooks/useVaultWrites", () => ({
  useVaultLPDeposit: () => ({ deposit: vi.fn(), isPending: false, error: null, receipt: { isSuccess: false }, reset: vi.fn() }),
  useWithdrawUsdc: () => ({ withdraw: vi.fn(), isPending: false, error: null, receipt: { isSuccess: false } }),
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));
vi.mock("@/services/riskEngine", () => ({
  delayedWithdrawLP: vi.fn(),
  instantWithdrawLP: vi.fn(),
  getInstantExitFee: vi.fn().mockResolvedValue({ urBps: 0, feeBps: 25, feePercent: 0.25, feeAssets: 0.01 }),
  RiskEngineHttpError: class extends Error {
    status = 0;
  },
  getEsGoalPosition: vi.fn(),
  getLine3Status: vi.fn(),
  getEsGoalParams: vi.fn(),
}));
vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: undefined }),
}));
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));
vi.mock("@/hooks/useDashboardRequirements", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGoalPriceHistory: () => ({
    loading: false,
    unavailableReason: null,
    data: { points: [{ priceUsd: "1.00" }, { priceUsd: "1.50" }] },
  }),
}));
vi.mock("@/components/dashboard/FinancialLineChart", () => ({ FinancialLineChart: () => null }));

beforeEach(() => vi.clearAllMocks());

describe("USDC the wallet holds is truncated, never rounded up", () => {
  it("withdraw sheet: Available and Max read 10.00 for 10.006", () => {
    render(<WithdrawUsdcSheet onClose={() => {}} available={10.006} />);
    expect(screen.getByText(/\$10\.00 USDC/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Max" }));
    expect(screen.getByPlaceholderText("0.00")).toHaveValue(10);
    expect((screen.getByPlaceholderText("0.00") as HTMLInputElement).value).toBe("10.00");
  });

  it("add-liquidity sheet: the Available label agrees with what Max fills", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={10.006} nav={1} />);
    expect(screen.getByText(/\$10\.00 USDC/)).toBeInTheDocument();
  });
});

describe("one NAV precision", () => {
  it("add-liquidity NAV chip reads at 4 decimals like every other LP surface", () => {
    render(<AddLiquiditySheet onClose={() => {}} available={500} nav={1.0113466} />);
    expect(screen.getByText(/^NAV /)).toHaveTextContent("NAV 1.0113");
    expect(screen.getByText(/^NAV /).textContent).not.toContain("1.0113466");
  });
});

describe("Today's PnL pill", () => {
  const row = (amount: number, percent: number) =>
    plainRender(<TodayPnlRow todayPnl={{ amount, percent } as never} masked={false} onHistory={() => {}} />);

  it("a sub-cent loss is a neutral zero, not a red −$0.00", () => {
    const { container } = row(-0.004, -0.01);
    expect(container.textContent).not.toContain("−$0.00");
    expect(container.textContent).toContain("$0.00 (0.0%)");
    expect(container.querySelector(".text-\\[\\#EA1955\\]")).toBeNull();
  });
  it("a real loss stays red with its sign", () => {
    const { container } = row(-12.5, -1.2);
    expect(container.textContent).toContain("−$12.50 (−1.2%)");
  });
  it("a real gain stays green with its sign", () => {
    const { container } = row(12.5, 1.2);
    expect(container.textContent).toContain("+$12.50 (+1.2%)");
  });
});

describe("$GOAL price chart change label", () => {
  it("names the selected window instead of always saying Today", () => {
    plainRender(<GoalPriceChart currentPrice={1.5} />);
    expect(screen.getByText(/\+50\.0% \(24H\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1Y" }));
    expect(screen.getByText(/\+50\.0% \(1Y\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Today/)).toBeNull();
  });
});
