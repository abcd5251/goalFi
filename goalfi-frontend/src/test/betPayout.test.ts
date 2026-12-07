import { describe, it, expect } from "vitest";
import { computePayout, computeCombinedOdds } from "@/lib/parlayUtils";
import { formatBaseUnitsTruncated, parseStakeBaseUnits, payoutBaseUnits } from "@/lib/odds";

const usdc = (input: string) => parseStakeBaseUnits(input);

/**
 * Vault V6.3 removed the 1% stake fee — payout is the full `stake × odds`.
 * These pin that so a fee subtraction can't quietly come back.
 */
describe("bet payout (V6.3: no stake fee)", () => {
  it("is stake × odds for a single", () => {
    expect(computePayout(usdc("100"), 1500)).toBe(usdc("150"));
    expect(computePayout(usdc("10"), 2000)).toBe(usdc("20"));
  });

  it("does not subtract a 1% fee", () => {
    expect(computePayout(usdc("100"), 2000)).toBe(usdc("200"));
    expect(computePayout(usdc("100"), 2000)).not.toBe(usdc("198"));
  });

  it("is stake × combined odds for a parlay", () => {
    const combined = computeCombinedOdds([{ odds: 1500 }, { odds: 2000 }, { odds: 3000 }]);
    expect(combined).toBe(9000);
    expect(computePayout(usdc("25"), combined)).toBe(usdc("225"));
  });

  it("returns zero for a zero stake", () => {
    expect(computePayout(0n, 2500)).toBe(0n);
  });
});

/**
 * The figures from the pricing-consistency report. Each one previously showed a
 * "Potential" the user could not reproduce with a calculator, because the payout came
 * off a hidden full-precision price. Now there is only one number.
 */
describe("the displayed odds are the odds that pay", () => {
  it("pays exactly $278.00 on $100 at 2.78 (was $278.10)", () => {
    expect(formatBaseUnitsTruncated(payoutBaseUnits(usdc("100"), 2780))).toBe("278.00");
  });

  it("pays exactly $197.00 on $100 at 1.97 (was $196.80)", () => {
    expect(formatBaseUnitsTruncated(payoutBaseUnits(usdc("100"), 1970))).toBe("197.00");
  });

  it("combines 2.78 × 2.14 × 1.97 to 11.71 and pays $1,171.00", () => {
    // 11.719 truncates to 11.71 — the CEO's corrected figure, not the earlier 11.72.
    const combined = computeCombinedOdds([{ odds: 2780 }, { odds: 2140 }, { odds: 1970 }]);
    expect(combined).toBe(11710);
    expect(formatBaseUnitsTruncated(payoutBaseUnits(usdc("100"), combined))).toBe("1,171.00");
  });

  it("shows no more than it pays: $92.6574 reads as $92.65", () => {
    // 32.5 × 2.851 = 92.6575 base units before truncation; the user is credited the
    // full amount and sees a figure that can only ever be conservative.
    const payout = payoutBaseUnits(usdc("32.5"), 2851);
    expect(payout).toBe(92657500n);
    expect(formatBaseUnitsTruncated(payout)).toBe("92.65");
  });

  it("is exact for a 5-leg parlay, where float64 would drop ticks", () => {
    // 3000^5 = 2.43e17, past Number.MAX_SAFE_INTEGER — BigInt keeps every unit.
    const combined = computeCombinedOdds([
      { odds: 3000 }, { odds: 3000 }, { odds: 3000 }, { odds: 3000 }, { odds: 3000 },
    ]);
    expect(combined).toBe(243000);
    expect(computePayout(usdc("1"), combined)).toBe(usdc("243"));
  });
});
