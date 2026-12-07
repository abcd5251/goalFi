import { useRef, useState } from "react";
import { usePublicClient, useWaitForTransactionReceipt } from "wagmi";
import { useSmartWrite, type SmartWriteCall } from "@/hooks/useSmartWrite";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { ERC20_ABI } from "@/config/vault";
import { SwapRouter02ABI } from "@/data/abis/SwapRouter02";
import { getGoalSwapTx, type GoalSwapTxResponse } from "@/services/riskEngine";

/**
 * Buy / Sell $GOAL against the Uniswap V3 pool.
 *
 * Every parameter of the swap comes from `GET /vault/goal-swap-tx`: the router, both token
 * addresses, the pool fee, and — critically — `amountOutMinimumRaw`. The frontend used to build
 * all of that from `src/config/constants` and a flat 3% haircut on a separately-fetched quote,
 * which is two independent ways to be wrong: the constants can drift from the pool the engine
 * actually prices against, and a minimum-out derived from an older quote can be looser or
 * tighter than the trade the router will execute. The engine reads the pool's own `token0` /
 * `token1` on the same block it prices, so its numbers agree with the pool by construction.
 *
 * The 50 bps default slippage is the engine's; we pass a value only when the caller overrides it.
 */
/** Raised when the engine's fresh floor is clearly worse than the quote the user was shown. */
export class QuoteMovedError extends Error {
  constructor() {
    super("The price moved since your quote. Review the updated amount and confirm again.");
    this.name = "QuoteMovedError";
  }
}

/** A fresh floor up to this much (in bps) below the displayed one is ordinary pool noise. */
const QUOTE_MOVE_TOLERANCE_BPS = 50n;

export function useGoalTrade() {
  const { address, isSmartAccount } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();
  // On an external wallet the approval is its own transaction, and `smartWrite.hash` points at it
  // until the swap is sent. Watching that receipt would report the trade as confirmed when only
  // the approval was, so the receipt is withheld while the approval is in flight.
  const [approving, setApproving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const receipt = useWaitForTransactionReceipt({ hash: approving ? undefined : smartWrite.hash });

  /**
   * `shownMinimumOutRaw` is the engine floor the sheet displayed. The swap is rebuilt here, so a
   * quote left open for a while would otherwise be signed at a floor the user never saw: when
   * the fresh one is worse by more than the tolerance this throws `QuoteMovedError` and the
   * sheet re-quotes. Both numbers are the engine's own — no floor is computed client-side.
   */
  const trade = async (
    side: "buy" | "sell",
    amountInput: string,
    slippageBps?: number,
    shownMinimumOutRaw?: bigint,
  ) => {
    // Rebuilding the swap and re-reading balances takes a round trip before anything reaches
    // the wallet; without this a second tap in that window started a second trade.
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      return await buildAndSend(side, amountInput, slippageBps, shownMinimumOutRaw);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      setApproving(false);
    }
  };

  const buildAndSend = async (
    side: "buy" | "sell",
    amountInput: string,
    slippageBps: number | undefined,
    shownMinimumOutRaw: bigint | undefined,
  ) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");
    const amount = Number(amountInput);
    if (!(amount > 0)) throw new Error("Amount must be greater than zero");

    let plan: GoalSwapTxResponse | null;
    try {
      plan = await getGoalSwapTx(side, amount, address, slippageBps);
    } catch {
      // A swap we could not price is a swap we must not submit — never fall back to
      // client-side routing, which is what this hook was built to stop doing.
      throw new Error("Could not build the swap — the risk engine is unreachable. Try again.");
    }
    if (!plan || !plan.configured) throw new Error("$GOAL trading is not available on this deployment");
    if (BigInt(plan.amountOutMinimumRaw) <= 0n) {
      throw new Error("The pool returned no usable quote — try a smaller amount");
    }

    if (
      shownMinimumOutRaw !== undefined &&
      BigInt(plan.amountOutMinimumRaw) * 10_000n < shownMinimumOutRaw * (10_000n - QUOTE_MOVE_TOLERANCE_BPS)
    ) {
      throw new QuoteMovedError();
    }

    const amountIn = BigInt(plan.amountInRaw);
    const tokenIn = plan.approval.token;
    const spender = plan.approval.spender;

    const [balance, allowance] = await Promise.all([
      publicClient.readContract({ address: tokenIn, abi: ERC20_ABI, functionName: "balanceOf", args: [address] }) as Promise<bigint>,
      publicClient.readContract({ address: tokenIn, abi: ERC20_ABI, functionName: "allowance", args: [address, spender] }) as Promise<bigint>,
    ]);
    if (balance < amountIn) throw new Error(`Insufficient ${side === "buy" ? "USDC" : "$GOAL"} balance`);

    const approve: SmartWriteCall = {
      address: tokenIn,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [spender, BigInt(plan.approval.amount)],
    };
    // Re-encoded from the engine's own params rather than submitting its `callData` blob:
    // identical bytes, but `useSmartWrite` batches by (abi, functionName, args), and an opaque
    // blob could not be inspected in a wallet prompt or in a failed-transaction trace.
    const swap: SmartWriteCall = {
      address: plan.router,
      abi: SwapRouter02ABI,
      functionName: "exactInputSingle",
      args: [{
        tokenIn: plan.tokenIn,
        tokenOut: plan.tokenOut,
        fee: plan.poolFee,
        recipient: address,
        amountIn,
        // The sheet printed `shownMinimumOutRaw` as a guaranteed minimum. A fresh floor inside the
        // tolerance is still signed at the shown one, so the user never receives less than the
        // number they confirmed; if the pool cannot honour it the swap reverts and nothing is spent.
        amountOutMinimum: shownMinimumOutRaw !== undefined && shownMinimumOutRaw > BigInt(plan.amountOutMinimumRaw)
          ? shownMinimumOutRaw
          : BigInt(plan.amountOutMinimumRaw),
        sqrtPriceLimitX96: 0n,
      }],
    };

    if (allowance >= amountIn) return smartWrite.write(swap);
    if (isSmartAccount) return smartWrite.write([approve, swap]);
    setApproving(true);
    await smartWrite.write(approve, { awaitWallet: true });
    await waitForAllowance(publicClient, tokenIn, address, spender, amountIn);
    setApproving(false);
    return smartWrite.write(swap);
  };

  return {
    trade,
    isPending: smartWrite.isPending || submitting,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

async function waitForAllowance(
  publicClient: NonNullable<ReturnType<typeof usePublicClient>>,
  token: `0x${string}`,
  owner: `0x${string}`,
  spender: `0x${string}`,
  amount: bigint,
) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const allowance = await publicClient.readContract({ address: token, abi: ERC20_ABI, functionName: "allowance", args: [owner, spender] }) as bigint;
    if (allowance >= amount) return;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("Approval did not confirm in time — retry the trade");
}
