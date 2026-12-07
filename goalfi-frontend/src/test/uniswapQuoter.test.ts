import { describe, expect, it, vi } from "vitest";
import { quotePoolOutput } from "@/lib/uniswapQuoter";
import { UNISWAP_QUOTER_V2_ADDRESS } from "@/config/constants";

type Client = Parameters<typeof quotePoolOutput>[0];

const clientWith = (simulateContract: ReturnType<typeof vi.fn>) => ({ simulateContract }) as unknown as Client;

const GOAL = "0x1111111111111111111111111111111111111111" as const;
const USDC = "0x2222222222222222222222222222222222222222" as const;
const PARAMS = { tokenIn: USDC, tokenOut: GOAL, fee: 3000, amountInRaw: 1_000_000n };

describe("quotePoolOutput", () => {
  it("asks QuoterV2 for an exact-input single-hop quote with no price limit", async () => {
    const simulate = vi.fn().mockResolvedValue({ result: [5n, 0n, 0, 0n] });
    await quotePoolOutput(clientWith(simulate), PARAMS);
    expect(simulate).toHaveBeenCalledTimes(1);
    expect(simulate.mock.calls[0][0]).toMatchObject({
      address: UNISWAP_QUOTER_V2_ADDRESS,
      functionName: "quoteExactInputSingle",
      args: [{ tokenIn: USDC, tokenOut: GOAL, amountIn: 1_000_000n, fee: 3000, sqrtPriceLimitX96: 0n }],
    });
  });

  it("returns amountOut as an exact bigint, beyond Number precision", async () => {
    const huge = 123_456_789_012_345_678_901_234_567n;
    const simulate = vi.fn().mockResolvedValue({ result: [huge, 1n, 2, 3n] });
    await expect(quotePoolOutput(clientWith(simulate), PARAMS)).resolves.toBe(huge);
  });

  it("reads a zero quote as unknown, never as `no output`", async () => {
    const simulate = vi.fn().mockResolvedValue({ result: [0n, 0n, 0, 0n] });
    await expect(quotePoolOutput(clientWith(simulate), PARAMS)).resolves.toBeNull();
  });

  it("returns null when the quoter reverts or the RPC fails", async () => {
    const simulate = vi.fn().mockRejectedValue(new Error("execution reverted"));
    await expect(quotePoolOutput(clientWith(simulate), PARAMS)).resolves.toBeNull();
  });

  it("returns null on a malformed result instead of throwing", async () => {
    const simulate = vi.fn().mockResolvedValue({ result: undefined });
    await expect(quotePoolOutput(clientWith(simulate), PARAMS)).resolves.toBeNull();
  });
});
