import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const write = vi.fn();
const readContract = vi.fn();
let isSmartAccount = true;

vi.mock("wagmi", () => ({
  usePublicClient: () => ({}),
  useWaitForTransactionReceipt: () => ({ isSuccess: false, isLoading: false }),
  useReadContract: () => ({}),
  useReadContracts: () => ({}),
}));
vi.mock("@/hooks/useSmartWrite", () => ({
  useSmartWrite: () => ({ write, hash: undefined, isPending: false, error: null, reset: vi.fn() }),
}));
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F", isSmartAccount }),
}));
vi.mock("@/lib/readContract", () => ({ readContract: (...a: unknown[]) => readContract(...a) }));
vi.mock("@/services/riskEngine", () => ({ fetchEsGoalAllocation: vi.fn() }));

import { useEsGoalVesterWrites } from "@/hooks/useEsGoal";

const AMOUNT = 1_083_179_682_229_781_308n;

beforeEach(() => {
  write.mockReset().mockResolvedValue(undefined);
  readContract.mockReset();
  isSmartAccount = true;
});

/**
 * Found on test.app.goalfi.io: `startVesting` and `cashOutInstant` both reverted with
 * ERC20InsufficientAllowance(vester, 0, amount), so "Claim now" and "Continue vesting" could
 * never succeed. The vester spends esGOAL with a plain ERC-20 pull, so it must be approved.
 */
describe("esGOAL vester writes approve before spending", () => {
  it("batches approve + startVesting into one user operation for a smart account", async () => {
    readContract.mockResolvedValue(0n);
    const { result } = renderHook(() => useEsGoalVesterWrites());
    await result.current.startVesting(AMOUNT);

    expect(write).toHaveBeenCalledTimes(1);
    const calls = write.mock.calls[0][0];
    expect(calls.map((c: { functionName: string }) => c.functionName)).toEqual(["approve", "startVesting"]);
    expect(calls[0].args[1]).toBe(AMOUNT);
    expect(calls[1].args).toEqual([AMOUNT, false]);
  });

  it("approves for cashOutInstant too", async () => {
    readContract.mockResolvedValue(0n);
    const { result } = renderHook(() => useEsGoalVesterWrites());
    await result.current.cashOutInstant(AMOUNT);

    const calls = write.mock.calls[0][0];
    expect(calls.map((c: { functionName: string }) => c.functionName)).toEqual(["approve", "cashOutInstant"]);
  });

  it("skips the approval when the allowance already covers the amount", async () => {
    readContract.mockResolvedValue(AMOUNT);
    const { result } = renderHook(() => useEsGoalVesterWrites());
    await result.current.startVesting(AMOUNT);

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0].functionName).toBe("startVesting");
  });

  it("approves first, waits for the wallet, then spends for an external wallet", async () => {
    isSmartAccount = false;
    readContract.mockResolvedValueOnce(0n).mockResolvedValueOnce(AMOUNT);
    const { result } = renderHook(() => useEsGoalVesterWrites());
    await result.current.startVesting(AMOUNT);

    expect(write).toHaveBeenCalledTimes(2);
    expect(write.mock.calls[0][0].functionName).toBe("approve");
    expect(write.mock.calls[0][1]).toEqual({ awaitWallet: true });
    expect(write.mock.calls[1][0].functionName).toBe("startVesting");
  });

  it("sends the exact on-chain amount, not a 2-decimal rounding", async () => {
    readContract.mockResolvedValue(AMOUNT);
    const { result } = renderHook(() => useEsGoalVesterWrites());
    await result.current.cashOutInstant(AMOUNT);
    expect(write.mock.calls[0][0].args).toEqual([AMOUNT]);
  });
});
