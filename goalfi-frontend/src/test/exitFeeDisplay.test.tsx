import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithClient as render } from "./renderWithClient";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";

/**
 * The Dynamic Exit Fee tile rounded to one decimal while the "You receive" line applied the exact
 * rate: a 0.25% fee read "0.3%" beside "$99.75", which is 0.25% of $100, not 0.3%.
 */
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));
vi.mock("@/services/riskEngine", () => ({
  delayedWithdrawLP: vi.fn(),
  instantWithdrawLP: vi.fn().mockResolvedValue({}),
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

const open = (rate: number) => {
  render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={1000} nav={1} instantFeeRate={rate} utilizationBps={1600} />);
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "100" } });
};

describe("Dynamic Exit Fee tile", () => {
  it("shows 0.25% as 0.25%, not 0.3%", () => {
    open(0.0025);
    expect(screen.getAllByText("0.25%").length).toBeGreaterThan(0);
    expect(screen.queryByText("0.3%")).toBeNull();
  });
  it("keeps a clean 3.5% without trailing zeros", () => {
    open(0.035);
    expect(screen.getAllByText("3.5%").length).toBeGreaterThan(0);
    expect(screen.queryByText("3.50%")).toBeNull();
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async () => ({ message: {}, signature: "0x1234" }),
}));
