import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { isWagmiContractRead, useSmartWrite } from "@/hooks/useSmartWrite";

/**
 * Every wagmi contract read is cached for `staleTime: 30s`, and the USDC balance the stake
 * sheet gates on is otherwise re-read only by a 15s poll. So after ANY confirmed write —
 * a bet, a $GOAL trade, an LP deposit — the sheets kept showing the pre-transaction balance
 * for up to 15s ("$0 / Insufficient balance" right after a top-up). The one place every write
 * passes through is `useSmartWrite`, so it owns the refresh.
 */

let receiptSuccess = false;

vi.mock("wagmi", () => ({
  useWriteContract: () => ({ writeContract: vi.fn(), data: "0xabc", isPending: false, error: null, reset: vi.fn() }),
  usePublicClient: () => undefined,
  useWaitForTransactionReceipt: () => ({ isSuccess: receiptSuccess }),
}));

vi.mock("wagmi/chains", () => ({ baseSepolia: { id: 84532 } }));

vi.mock("@coinbase/cdp-hooks", () => ({
  useCurrentUser: () => ({ currentUser: null }),
  useSendUserOperation: () => ({ sendUserOperation: vi.fn(), data: undefined, status: "idle", error: null }),
}));

const setup = () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidate, wrapper };
};

beforeEach(() => {
  vi.useFakeTimers();
  receiptSuccess = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("isWagmiContractRead", () => {
  it("matches single and batched contract reads only", () => {
    expect(isWagmiContractRead(["readContract", {}])).toBe(true);
    expect(isWagmiContractRead(["readContracts", {}])).toBe(true);
    expect(isWagmiContractRead(["profileBets", "0x1"])).toBe(false);
    expect(isWagmiContractRead(["matchPoll", 1])).toBe(false);
  });
});

describe("useSmartWrite refresh", () => {
  it("does not refresh while the transaction is unconfirmed", () => {
    const { invalidate, wrapper } = setup();
    renderHook(() => useSmartWrite(), { wrapper });
    vi.advanceTimersByTime(10_000);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("re-reads contract state at once on a confirmed receipt, then again for a lagging RPC node", () => {
    receiptSuccess = true;
    const { invalidate, wrapper } = setup();
    renderHook(() => useSmartWrite(), { wrapper });

    expect(invalidate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    expect(invalidate).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(4_000);
    expect(invalidate).toHaveBeenCalledTimes(3);

    const { predicate } = invalidate.mock.calls[0][0] as { predicate: (q: { queryKey: unknown }) => boolean };
    expect(predicate({ queryKey: ["readContract", {}] })).toBe(true);
    expect(predicate({ queryKey: ["matchPoll", 1] })).toBe(false);
  });
});
