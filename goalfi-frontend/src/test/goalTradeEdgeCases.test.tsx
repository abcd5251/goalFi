import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { UserRejectedRequestError } from "viem";
import { useGoalTrade, QuoteMovedError } from "@/hooks/useGoalTrade";
import { describeContractError } from "@/lib/contractErrors";
import { getGoalSwapTx } from "@/services/riskEngine";

/**
 * QA #24 / #25 on Buy & Sell $GOAL.
 *  #25: a quote left open goes stale; submit rebuilds the swap and must refuse to sign a floor
 *       worse than the one the user was shown, rather than quietly signing the new price.
 *  #24: a rejected signature leaves nothing spent and says so in plain words.
 */
const write = vi.fn();
const readContract = vi.fn();

vi.mock("wagmi", () => ({
  usePublicClient: () => ({ readContract }),
  useWaitForTransactionReceipt: () => ({ isSuccess: false, isLoading: false }),
}));
vi.mock("@/hooks/useSmartWrite", () => ({ useSmartWrite: () => ({ write, hash: undefined, isPending: false, error: null, reset: vi.fn() }) }));
vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F", isSmartAccount: true }),
}));
vi.mock("@/services/riskEngine", () => ({ getGoalSwapTx: vi.fn() }));

const plan = (minOut: bigint) => ({
  side: "buy",
  configured: true,
  amountInRaw: "10000000",
  amountOutMinimumRaw: String(minOut),
  router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
  poolFee: 3000,
  tokenIn: "0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C",
  tokenOut: "0xd95a0C2F9220C5422632161dB814f8D2cD292a47",
  approval: { token: "0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C", spender: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4", amount: "10000000" },
  swap: { to: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4", method: "exactInputSingle", params: {}, callData: "0x" },
});

const SHOWN = 100n * 10n ** 18n;

beforeEach(() => {
  vi.clearAllMocks();
  readContract.mockResolvedValue(10n ** 30n); // ample balance and allowance
});

describe("stale $GOAL quote (QA #25)", () => {
  it("refuses to sign when the fresh floor is clearly worse than the one shown", async () => {
    vi.mocked(getGoalSwapTx).mockResolvedValue(plan((SHOWN * 98n) / 100n) as never);
    const { result } = renderHook(() => useGoalTrade());
    await expect(result.current.trade("buy", "10", 50, SHOWN)).rejects.toBeInstanceOf(QuoteMovedError);
    expect(write).not.toHaveBeenCalled();
    expect(describeContractError(new QuoteMovedError())).toMatch(/price moved since your quote/i);
  });

  it("signs when the price has only moved within ordinary pool noise", async () => {
    vi.mocked(getGoalSwapTx).mockResolvedValue(plan((SHOWN * 9_990n) / 10_000n) as never);
    const { result } = renderHook(() => useGoalTrade());
    await result.current.trade("buy", "10", 50, SHOWN);
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe("rejected $GOAL trade signature (QA #24)", () => {
  it("says nothing was spent, without viem's request dump", async () => {
    vi.mocked(getGoalSwapTx).mockResolvedValue(plan(SHOWN) as never);
    write.mockRejectedValueOnce(new UserRejectedRequestError(new Error("User rejected the request.\n\nVersion: viem@2.47.6")));
    const { result } = renderHook(() => useGoalTrade());
    const error = await result.current.trade("buy", "10", 50, SHOWN).catch((e) => e);
    const text = describeContractError(error, "Trade could not be submitted");
    expect(text).toMatch(/cancelled the request in your wallet\. Nothing was spent/i);
    expect(text).not.toMatch(/viem@/);
  });
});
