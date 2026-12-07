import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePollUsdcBalance } from "@/hooks/useVaultReads";

/**
 * Funds sent to the deposit address from another wallet are not a transaction this app made, so
 * nothing refreshed the balance before the 15s portfolio poll — the stake sheet kept saying
 * "$0 / Insufficient balance" for a player who had already topped up. While the Deposit sheet or
 * a stake sheet is open the balance is now re-read every few seconds.
 */

const refetch = vi.fn();
vi.mock("wagmi", () => ({
  useReadContract: () => ({ data: undefined, refetch }),
}));

const WALLET = "0x1111111111111111111111111111111111111111" as const;

beforeEach(() => {
  vi.useFakeTimers();
  refetch.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("usePollUsdcBalance", () => {
  it("reads at once, then keeps re-reading while active", () => {
    renderHook(() => usePollUsdcBalance(WALLET, true));
    expect(refetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(8_000);
    expect(refetch).toHaveBeenCalledTimes(3);
  });

  it("stays quiet while inactive or signed out", () => {
    renderHook(() => usePollUsdcBalance(WALLET, false));
    renderHook(() => usePollUsdcBalance(undefined, true));
    vi.advanceTimersByTime(20_000);
    expect(refetch).not.toHaveBeenCalled();
  });

  it("stops when it unmounts", () => {
    const { unmount } = renderHook(() => usePollUsdcBalance(WALLET, true));
    unmount();
    refetch.mockClear();
    vi.advanceTimersByTime(20_000);
    expect(refetch).not.toHaveBeenCalled();
  });
});
