import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

/**
 * QA #20: re-locking a completed lock with a top-up. `increaseAmount` reverts `NoActiveLock`
 * once the lock has ended, so the batch has to re-lock first (making it ACTIVE again) and top
 * up second. A live lock keeps the original order: top up, then re-weight the whole principal.
 */

const write = vi.hoisted(() => vi.fn());
const account = vi.hoisted(() => ({ isSmartAccount: true }));

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
  useWaitForTransactionReceipt: () => ({ isSuccess: false, isLoading: false }),
}));
vi.mock("@/hooks/useSmartWrite", () => ({
  useSmartWrite: () => ({ write, hash: undefined, isPending: false, error: null, reset: vi.fn() }),
}));
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({
    address: "0x1111111111111111111111111111111111111111",
    isSmartAccount: account.isSmartAccount,
  }),
}));
// Allowance already covers the top-up, so no approve is mixed into the order under test.
vi.mock("@/lib/readContract", () => ({ readContract: vi.fn(async () => 10n ** 30n) }));

import { useVeGoalWrites } from "@/hooks/useVeGoal";

const names = (calls: { functionName: string }[]) => calls.map((c) => c.functionName);

beforeEach(() => {
  write.mockReset();
  write.mockResolvedValue(undefined);
  account.isSmartAccount = true;
});

describe("relockWithAmount call order", () => {
  it("tops up before re-locking a live lock", async () => {
    const { result } = renderHook(() => useVeGoalWrites());
    await result.current.relockWithAmount("10", 4);
    expect(names(write.mock.calls[0][0])).toEqual(["increaseAmount", "relock"]);
  });

  it("re-locks before topping up a completed lock (smart account batch)", async () => {
    const { result } = renderHook(() => useVeGoalWrites());
    await result.current.relockWithAmount("10", 4, { expired: true });
    expect(names(write.mock.calls[0][0])).toEqual(["relock", "increaseAmount"]);
  });

  it("re-locks before topping up a completed lock (EOA, one call at a time)", async () => {
    account.isSmartAccount = false;
    const { result } = renderHook(() => useVeGoalWrites());
    await result.current.relockWithAmount("10", 4, { expired: true });
    expect(write.mock.calls.map(([call]) => call.functionName)).toEqual(["relock", "increaseAmount"]);
  });

  it("keeps the end date on a plain top-up: increaseAmount only", async () => {
    const { result } = renderHook(() => useVeGoalWrites());
    await result.current.increaseAmount("10");
    expect(write.mock.calls.map(([call]) => call.functionName)).toEqual(["increaseAmount"]);
  });
});
