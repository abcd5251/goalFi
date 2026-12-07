import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSmartWrite } from "@/hooks/useSmartWrite";

/**
 * `useSendUserOperation` keeps the PREVIOUS operation's `data` and `error` until the next one
 * resolves. The write hook handed them straight to its callers, so on a second bet or deposit in
 * one session `useWaitForTransactionReceipt` was still watching the old hash — whose receipt is
 * cached as a success — and the flow showed "Bet placed" (or a stale error) before the new
 * transaction had even been mined.
 */
let userOp: { data?: { transactionHash: string }; status: string; error: Error | null } = { status: "idle", error: null };
const sendUserOperation = vi.fn(async () => {});
const receiptHashes: Array<string | undefined> = [];

vi.mock("wagmi", () => ({
  useWriteContract: () => ({ writeContract: vi.fn(), data: undefined, isPending: false, error: null, reset: vi.fn() }),
  usePublicClient: () => undefined,
  useWaitForTransactionReceipt: ({ hash }: { hash?: string }) => {
    receiptHashes.push(hash);
    return { isSuccess: false };
  },
}));
vi.mock("wagmi/chains", () => ({ baseSepolia: { id: 84532 } }));
vi.mock("@coinbase/cdp-hooks", () => ({
  useCurrentUser: () => ({ currentUser: { evmSmartAccounts: ["0x3333333333333333333333333333333333333333"] } }),
  useSendUserOperation: () => ({ sendUserOperation, data: userOp.data, status: userOp.status, error: userOp.error }),
}));

const setup = () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useSmartWrite(), { wrapper });
};

const call = {
  address: "0x4444444444444444444444444444444444444444" as const,
  abi: [{ type: "function", name: "ping", inputs: [], outputs: [], stateMutability: "nonpayable" }],
  functionName: "ping",
  args: [],
};

beforeEach(() => {
  userOp = { status: "idle", error: null };
  sendUserOperation.mockClear();
  receiptHashes.length = 0;
});

describe("useSmartWrite result of a previous operation", () => {
  it("shows the first operation's hash, then hides it the moment a second write starts", async () => {
    const { result, rerender } = setup();

    userOp = { data: { transactionHash: "0xold" }, status: "success", error: null };
    rerender();
    expect(result.current.hash).toBe("0xold");

    await act(async () => {
      await result.current.write(call);
    });
    // The hook still holds 0xold, but it belongs to the previous operation.
    expect(result.current.hash).toBeUndefined();
    expect(receiptHashes.at(-1)).toBeUndefined();

    userOp = { data: { transactionHash: "0xnew" }, status: "success", error: null };
    rerender();
    expect(result.current.hash).toBe("0xnew");
    expect(receiptHashes.at(-1)).toBe("0xnew");
  });

  it("does not replay the previous operation's error against the next attempt", async () => {
    const { result, rerender } = setup();
    const first = new Error("paymaster budget exhausted");

    userOp = { status: "error", error: first };
    rerender();
    expect(result.current.error).toBe(first);

    await act(async () => {
      await result.current.write(call);
    });
    expect(result.current.error).toBeNull();

    const second = new Error("user rejected");
    userOp = { status: "error", error: second };
    rerender();
    expect(result.current.error).toBe(second);
  });

  it("keeps a confirmed hash visible until the next write, so a success screen does not flicker", async () => {
    const { result, rerender } = setup();
    userOp = { data: { transactionHash: "0xdone" }, status: "success", error: null };
    rerender();
    rerender();
    expect(result.current.hash).toBe("0xdone");
  });
});

describe("useSmartWrite with a user operation that failed on-chain", () => {
  it("does not hand out the bundle's hash, whose receipt would read as a success", () => {
    const { result, rerender } = setup();
    userOp = { data: { transactionHash: "0xbundle" }, status: "error", error: new Error("User operation failed") };
    rerender();
    expect(result.current.hash).toBeUndefined();
    expect(result.current.error?.message).toMatch(/failed/);
  });

  it("withholds the hash until the operation has completed", () => {
    const { result, rerender } = setup();
    userOp = { data: { transactionHash: "0xbundle" }, status: "pending", error: null };
    rerender();
    expect(result.current.hash).toBeUndefined();
    userOp = { data: { transactionHash: "0xbundle" }, status: "success", error: null };
    rerender();
    expect(result.current.hash).toBe("0xbundle");
  });
});
