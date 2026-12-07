import { describe, expect, it } from "vitest";
import {
  computePriceImpact,
  slippageCoversImpact,
  PRICE_IMPACT_TIER_BPS,
} from "@/lib/priceImpact";

/**
 * Measured against the GOAL/USDC pool on Base Sepolia, 2026-09-17, via Uniswap's
 * QuoterV2. The risk engine prices this trade linearly (spot × amount − fee), so the
 * shortfall below is exactly what the user loses against the quote they were shown —
 * and, once it exceeds the slippage floor, exactly why the swap reverts.
 */
describe("computePriceImpact", () => {
  it("is ~nothing on a trade too small to move the pool", () => {
    // $1 buy: engine quotes 9.940345, pool delivers 9.9399.
    const impact = computePriceImpact(9.940345, 9.9399);
    expect(impact).not.toBeNull();
    expect(impact!.bps).toBe(0);
    expect(impact!.tier).toBe("none");
  });

  it("matches the pool at $1,000 — the case Jakub flagged", () => {
    // Engine promises 9,940.35 $GOAL; the pool delivers 9,469.02.
    const impact = computePriceImpact(9940.35, 9469.02)!;
    expect(impact.bps).toBe(474);
    expect(impact.tier).toBe("caution");
  });

  it("matches the pool at $5,000", () => {
    const impact = computePriceImpact(49701.73, 39797.07)!;
    expect(impact.bps).toBe(1993);
    expect(impact.tier).toBe("severe");
  });

  it("never reports a negative impact when the pool beats the quote", () => {
    // A quote a few seconds stale can be pessimistic. That is not a gain to advertise.
    const impact = computePriceImpact(100, 101)!;
    expect(impact.bps).toBe(0);
    expect(impact.tier).toBe("none");
  });

  it("returns null rather than a number when either side is unusable", () => {
    expect(computePriceImpact(0, 10)).toBeNull();
    expect(computePriceImpact(10, 0)).toBeNull();
    expect(computePriceImpact(Number.NaN, 10)).toBeNull();
    expect(computePriceImpact(10, Number.NaN)).toBeNull();
  });

  it("asks for slippage above the impact, never merely equal to it", () => {
    // Equal would leave the swap on the exact boundary the router compares against,
    // where one block of drift reverts it.
    const impact = computePriceImpact(9940.35, 9469.02)!;
    expect(impact.requiredSlippageBps).toBeGreaterThan(impact.bps);
  });

  it("grades impact into the tiers the sheet colours by", () => {
    expect(computePriceImpact(10000, 9950)!.tier).toBe("none");     // 0.50%
    expect(computePriceImpact(10000, 9800)!.tier).toBe("caution");  // 2.00%
    expect(computePriceImpact(10000, 9300)!.tier).toBe("high");     // 7.00%
    // The design draws 10.8% in `feedback/loss`, so the red line sits at 10%, not 15%.
    expect(computePriceImpact(10000, 9000)!.tier).toBe("severe");   // 10.00%
    expect(PRICE_IMPACT_TIER_BPS.caution).toBeLessThan(PRICE_IMPACT_TIER_BPS.high);
  });
});

describe("slippageCoversImpact", () => {
  const thousandDollarBuy = computePriceImpact(9940.35, 9469.02)!;

  it("rejects the 0.5% default against a 4.74% impact", () => {
    // This is today's live behaviour: the engine sets a 0.5% floor on a linear
    // expectation, the pool comes in 4.74% under it, and the swap reverts on chain.
    expect(slippageCoversImpact(50, thousandDollarBuy)).toBe(false);
  });

  it("accepts a slippage set above the impact", () => {
    expect(slippageCoversImpact(thousandDollarBuy.requiredSlippageBps, thousandDollarBuy)).toBe(true);
  });

  it("treats a no-impact trade as covered by any slippage", () => {
    expect(slippageCoversImpact(50, computePriceImpact(100, 100)!)).toBe(true);
  });
});
