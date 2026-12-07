import type { usePublicClient } from "wagmi";
import { QuoterV2ABI } from "@/data/abis/QuoterV2";
import { UNISWAP_QUOTER_V2_ADDRESS } from "@/config/constants";

type PublicClient = NonNullable<ReturnType<typeof usePublicClient>>;

/**
 * What the GOAL/USDC pool will actually pay for a trade, straight from Uniswap's own
 * quoter — the curve the risk engine does not model (see `lib/priceImpact`).
 *
 * Read-only and advisory. Nothing here reaches the transaction: the swap still carries
 * the engine's `amountOutMinimum` verbatim. This exists so the sheet can say what the
 * pool will do before the user signs, instead of letting them find out from a revert.
 *
 * Returns null on any failure. The quoter is a second opinion, and a second opinion
 * that cannot be reached must read as "unknown" — never as "no impact", and never as a
 * reason to block a trade the engine was willing to build.
 */
export async function quotePoolOutput(
  publicClient: PublicClient,
  params: { tokenIn: `0x${string}`; tokenOut: `0x${string}`; fee: number; amountInRaw: bigint },
): Promise<bigint | null> {
  try {
    const { result } = await publicClient.simulateContract({
      address: UNISWAP_QUOTER_V2_ADDRESS,
      abi: QuoterV2ABI,
      functionName: "quoteExactInputSingle",
      args: [
        {
          tokenIn: params.tokenIn,
          tokenOut: params.tokenOut,
          amountIn: params.amountInRaw,
          fee: params.fee,
          sqrtPriceLimitX96: 0n,
        },
      ],
    });

    const amountOut = (result as readonly [bigint, bigint, number, bigint])[0];
    return amountOut > 0n ? amountOut : null;
  } catch {
    return null;
  }
}
