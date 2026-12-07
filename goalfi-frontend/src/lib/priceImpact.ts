/**
 * Price impact on a $GOAL trade — how far the pool's real output falls below the
 * output the user was quoted.
 *
 * The risk engine prices `/vault/goal-quote` and `/vault/goal-swap-tx` **linearly**:
 * spot × amount, less the pool fee. Verified 2026-09-17 — a 5,000 USDC buy quotes
 * exactly 5,000× the 1 USDC buy. A Uniswap V3 pool does not behave that way, and this
 * one is thin: measured against QuoterV2 on Base Sepolia, a $1,000 buy comes in 4.74%
 * under the quote and a $5,000 buy 19.93% under.
 *
 * So the quoted figure is not what the pool will pay, and `amountOutMinimum` — which
 * the engine derives from that same linear figure, less 50 bps — is a floor the pool
 * cannot meet. Above roughly $150 the swap reverts on chain.
 *
 * This module measures the gap so the sheet can state it before the user signs. It is
 * display and a pre-flight guard only: the transaction's `amountOutMinimum` still comes
 * from the engine verbatim, because a client-derived floor is the thing `useGoalTrade`
 * was written to stop doing. Once the engine prices through QuoterV2, impact collapses
 * to ~0 here and everything below quietly stops firing.
 */

export type PriceImpactTier = "none" | "caution" | "high" | "severe";

/**
 * Lower bound of each tier, in basis points.
 *
 * The boundaries are the ones the design grades on: Figma draws 0.8% in brand green
 * (3052:2805), 5.8% in `feedback/warning` (3052:2825) and 10.8% in `feedback/loss`
 * (3052:2832), which puts the red line at 10% rather than the 15% this module first used.
 */
export const PRICE_IMPACT_TIER_BPS = {
  caution: 100,
  high: 500,
  severe: 1000,
} as const;

/**
 * Slippage has to sit strictly above the measured impact: equal would put the swap on
 * the exact boundary the router compares against, where one block of drift reverts it.
 */
const SLIPPAGE_BUFFER_BPS = 25;

/** Uniswap's own ceiling on a sane setting; past this the user is signing a blank cheque. */
export const MAX_SLIPPAGE_BPS = 5000;

export interface PriceImpact {
  /** 0.0474 = 4.74% worse than quoted. Never negative. */
  fraction: number;
  /** The same figure in basis points, rounded — what the UI prints and grades on. */
  bps: number;
  tier: PriceImpactTier;
  /** A slippage setting that would let this trade through. */
  requiredSlippageBps: number;
}

function tierFor(bps: number): PriceImpactTier {
  if (bps >= PRICE_IMPACT_TIER_BPS.severe) return "severe";
  if (bps >= PRICE_IMPACT_TIER_BPS.high) return "high";
  if (bps >= PRICE_IMPACT_TIER_BPS.caution) return "caution";
  return "none";
}

/**
 * `quotedOut` is the engine's expected output; `poolOut` is what Uniswap's quoter says
 * the same trade returns. Null when either is unusable — a missing quote must read as
 * "unknown", never as "no impact".
 */
export function computePriceImpact(quotedOut: number, poolOut: number): PriceImpact | null {
  if (!Number.isFinite(quotedOut) || !Number.isFinite(poolOut)) return null;
  if (quotedOut <= 0 || poolOut <= 0) return null;

  // A quote seconds old can be pessimistic, and the pool beating it is not a gain worth
  // advertising — it floors at zero rather than rendering a negative impact.
  const fraction = Math.max(0, 1 - poolOut / quotedOut);
  const bps = Math.round(fraction * 10_000);

  return {
    fraction,
    bps,
    tier: tierFor(bps),
    requiredSlippageBps: Math.min(MAX_SLIPPAGE_BPS, Math.ceil(fraction * 10_000) + SLIPPAGE_BUFFER_BPS),
  };
}

/** Whether a slippage setting leaves the swap enough room to execute at all. */
export function slippageCoversImpact(slippageBps: number, impact: PriceImpact): boolean {
  if (!Number.isFinite(slippageBps)) return false;
  return slippageBps >= impact.requiredSlippageBps || impact.bps === 0;
}
