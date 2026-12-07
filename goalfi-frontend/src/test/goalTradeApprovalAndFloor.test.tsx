import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useGoalTrade } from "@/hooks/useGoalTrade";
import { getGoalSwapTx } from "@/services/riskEngine";

/**
 * QA #90 / #91 on Buy & Sell $GOAL.
 *  #90: the amount received never falls below the "Guaranteed minimum" the sheet printed.
 *  #91: the approval is exact, a retry after a failed swap does not approve again, and an
 *       external wallet's approval receipt is never mistaken for the swap's.
 */
const write = vi.fn();
const readContract = vi.fn();
const receiptHashes: Array<string | undefined> = [];
let smartAccount = true;

vi.mock("wagmi", () => ({
  usePublicClient: () => ({ readContract }),
  useWaitForTransactionReceipt: ({ hash }: { hash?: string }) => {
    receiptHashes.push(hash);
    return { isSuccess: false, isLoading: false };
  },
}));
vi.mock("@/hooks/useSmartWrite", () => ({
  // The external-wallet approval's hash is what `useSmartWrite` exposes while it is in flight.
  useSmartWrite: () => ({ write, hash: "0xapprove", isPending: false, error: null, reset: vi.fn() }),
}));
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F", isSmartAccount: smartAccount }),
}));
vi.mock("@/services/riskEngine", () => ({ getGoalSwapTx: vi.fn() }));

const AMOUNT_IN = 10_000_000n;
const plan = (minOut: bigint) => ({
  side: "buy",
  configured: true,
  amountInRaw: String(AMOUNT_IN),
  amountOutMinimumRaw: String(minOut),
  router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
  poolFee: 3000,
  tokenIn: "0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C",
  tokenOut: "0xd95a0C2F9220C5422632161dB814f8D2cD292a47",
  approval: { token: "0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C", spender: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4", amount: String(AMOUNT_IN) },
  swap: { to: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4", method: "exactInputSingle", params: {}, callData: "0x" },
});

const SHOWN = 100n * 10n ** 18n;
type Call = { functionName: string; args: Array<{ amountOutMinimum?: bigint } & bigint> };
const calls = (arg: Call | Call[]) => (Array.isArray(arg) ? arg : [arg]);

beforeEach(() => {
  vi.clearAllMocks();
  smartAccount = true;
  receiptHashes.length = 0;
  write.mockResolvedValue(undefined);
  vi.mocked(getGoalSwapTx).mockResolvedValue(plan(SHOWN) as never);
});

describe("buy then sell within the shown slippage (QA #90)", () => {
  it("signs the floor the sheet printed when the fresh one is a little lower", async () => {
    vi.mocked(getGoalSwapTx).mockResolvedValue(plan((SHOWN * 9_990n) / 10_000n) as never);
    readContract.mockResolvedValue(10n ** 30n);
    const { result } = renderHook(() => useGoalTrade());
    await result.current.trade("buy", "10", 50, SHOWN);
    const swap = calls(write.mock.calls[0][0]).find((c) => c.functionName === "exactInputSingle")!;
    expect(swap.args[0].amountOutMinimum).toBe(SHOWN);
  });

  it("keeps a fresh floor that is better than the one shown", async () => {
    vi.mocked(getGoalSwapTx).mockResolvedValue(plan(SHOWN + 1n) as never);
    readContract.mockResolvedValue(10n ** 30n);
    const { result } = renderHook(() => useGoalTrade());
    await result.current.trade("buy", "10", 50, SHOWN);
    const swap = calls(write.mock.calls[0][0]).find((c) => c.functionName === "exactInputSingle")!;
    expect(swap.args[0].amountOutMinimum).toBe(SHOWN + 1n);
  });
});

describe("approval succeeds but the swap fails (QA #91)", () => {
  it("approves exactly the trade amount, batched with the swap on a smart account", async () => {
    readContract.mockImplementation(async ({ functionName }: { functionName: string }) =>
      functionName === "balanceOf" ? 10n ** 30n : 0n,
    );
    const { result } = renderHook(() => useGoalTrade());
    await result.current.trade("buy", "10", 50, SHOWN);
    const sent = calls(write.mock.calls[0][0]);
    expect(sent.map((c) => c.functionName)).toEqual(["approve", "exactInputSingle"]);
    expect(sent[0].args[1]).toBe(AMOUNT_IN);
  });

  it("does not approve again on retry once the allowance is in place", async () => {
    readContract.mockResolvedValue(10n ** 30n); // the earlier approval is still there
    const { result } = renderHook(() => useGoalTrade());
    await result.current.trade("buy", "10", 50, SHOWN);
    expect(calls(write.mock.calls[0][0]).map((c) => c.functionName)).toEqual(["exactInputSingle"]);
  });

  it("never watches the external wallet's approval receipt as if it were the swap", async () => {
    smartAccount = false;
    let allowance = 0n;
    readContract.mockImplementation(async ({ functionName }: { functionName: string }) =>
      functionName === "balanceOf" ? 10n ** 30n : allowance,
    );
    const { result } = renderHook(() => useGoalTrade());
    let hashDuringApproval: string | undefined = "unset";
    write.mockImplementationOnce(async () => {
      // The approval is in the wallet: let React render, then read what the receipt watches.
      await waitFor(() => expect(receiptHashes.at(-1)).toBeUndefined());
      hashDuringApproval = receiptHashes.at(-1);
      allowance = AMOUNT_IN;
    });
    await result.current.trade("buy", "10", 50, SHOWN);
    expect(hashDuringApproval).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(2);
    expect(calls(write.mock.calls[1][0]).map((c) => c.functionName)).toEqual(["exactInputSingle"]);
  });

  it("starts only one trade when Buy is tapped twice while the swap is being built", async () => {
    readContract.mockResolvedValue(10n ** 30n);
    const { result } = renderHook(() => useGoalTrade());
    await Promise.all([
      result.current.trade("buy", "10", 50, SHOWN),
      result.current.trade("buy", "10", 50, SHOWN),
    ]);
    expect(getGoalSwapTx).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
