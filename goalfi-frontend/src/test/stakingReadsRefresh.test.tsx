import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { isStakingReadKey } from "@/hooks/useStakingReads";
import { VAULT_ADDRESS, VEGOAL_ADDRESS } from "@/config/constants";

/**
 * An LP withdrawal silently shrinks the wallet's veGOAL lock in the same transaction
 * (the vault calls `onLpPrincipalWithdrawn`). Nothing on the staking card knows that
 * happened, so the withdrawal has to invalidate those reads itself — otherwise the user
 * switches tabs and sees a lock that no longer exists on-chain.
 */

const refreshStakingReads = vi.fn();

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x1111111111111111111111111111111111111111" }),
}));

vi.mock("@/services/riskEngine", () => ({
  delayedWithdrawLP: vi.fn().mockResolvedValue({ status: "Queued", id: "w-1" }),
  instantWithdrawLP: vi.fn().mockResolvedValue({}),
  // The instant exit signs the quoted fee as its maxFee, so the sheet reads it at submit.
  getInstantExitFee: vi.fn().mockResolvedValue({ urBps: 0, feeBps: 100, feePercent: 1, feeAssets: 0.01 }),
  RiskEngineHttpError: class extends Error {
    status = 0;
  },
  // The instant tile quotes its slippage floor off this read. It 404s on the live engine
  // too, so a rejection is the honest stub — the sheet em-dashes the floor either way.
  getInstantExitQuote: vi.fn().mockRejectedValue(new Error("not deployed")),
}));

vi.mock("@/hooks/useVeGoal", () => ({
  useVeGoalPosition: () => ({ lock: undefined }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
}));

// No crisis-rescue esGOAL on these wallets, so §10.3's wipe warning stays hidden — see
// withdrawCrisisSubsidyBurn.
vi.mock("@/hooks/useEsGoal", () => ({
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
}));

vi.mock("@/hooks/useStakingReads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useStakingReads")>()),
  useRefreshStakingReads: () => refreshStakingReads,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const openSheet = () => {
  render(<WithdrawLiquiditySheet onClose={() => {}} availableShares={1000} nav={1} instantFeeRate={0.035} />);
  fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "250" } });
};

describe("refreshing the staking reads after an LP withdrawal", () => {
  it("invalidates the lock reads once an instant withdrawal lands", async () => {
    openSheet();
    fireEvent.click(screen.getByText("INSTANT"));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Withdrawal/i }));

    await waitFor(() => expect(refreshStakingReads).toHaveBeenCalled());
  });

  it("leaves the lock reads alone when the withdrawal is only queued", async () => {
    // A zero-fee request freezes shares but doesn't touch the vault's withdraw path yet —
    // the auto-unlock fires later, when the matured request is claimed.
    openSheet();
    fireEvent.click(screen.getByText("ZERO FEE"));
    fireEvent.click(screen.getByRole("button", { name: /Queue Withdrawal/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Queue Withdrawal/i })).toBeEnabled());
    expect(refreshStakingReads).not.toHaveBeenCalled();
  });
});

describe("isStakingReadKey", () => {
  it("matches the wagmi reads that an auto-unlock invalidates", () => {
    expect(isStakingReadKey(["readContracts", { contracts: [{ address: VEGOAL_ADDRESS }] }])).toBe(true);
    expect(isStakingReadKey(["readContract", { address: VAULT_ADDRESS, args: ["0xabc"] }])).toBe(true);
  });

  it("leaves unrelated queries alone", () => {
    expect(isStakingReadKey(["readContract", { address: "0xdeadbeef" }])).toBe(false);
    expect(isStakingReadKey(["profile", "wallet"])).toBe(false);
  });

  it("survives the bigint args wagmi puts in its keys", () => {
    // JSON.stringify throws on a bigint — `ratioForYears(4n)` is a real key in this app.
    expect(() =>
      isStakingReadKey(["readContract", { address: VEGOAL_ADDRESS, args: [4n] }]),
    ).not.toThrow();
    expect(isStakingReadKey(["readContract", { address: VEGOAL_ADDRESS, args: [4n] }])).toBe(true);
  });
});

vi.mock("@/hooks/useLpWithdrawAuth", () => ({
  useLpWithdrawAuth: () => async (wallet: string, action: string, amount = "", withdrawalId = "") => ({
    message: { wallet, action, amount, withdrawalId, nonce: `0x${"11".repeat(32)}`, deadline: "1792000300" },
    signature: "0x1234",
  }),
}));
