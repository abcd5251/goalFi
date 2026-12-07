import { describe, expect, it } from "vitest";
import {
  MIN_ODDS_SCALED,
  coerceScaledOdds,
  combineScaledOdds,
  decimalToScaledOdds,
  formatBaseUnitsTruncated,
  formatScaledOdds,
  parseStakeBaseUnits,
  payoutBaseUnits,
  usdcFromNumber,
} from "@/lib/odds";

describe("formatScaledOdds", () => {
  it("renders the 2dp price the user reads", () => {
    expect(formatScaledOdds(2780)).toBe("2.78");
    expect(formatScaledOdds(1010)).toBe("1.01");
    expect(formatScaledOdds(50000)).toBe("50.00");
    expect(formatScaledOdds(11710)).toBe("11.71");
  });

  it("pads the hundredths so a round price never reads as '2.5'", () => {
    expect(formatScaledOdds(2500)).toBe("2.50");
    expect(formatScaledOdds(2000)).toBe("2.00");
  });

  it("truncates rather than rounding a price that is off the 2dp grid", () => {
    // Quoted prices are always multiples of 10, but a rogue value must still never be
    // displayed above what it is.
    expect(formatScaledOdds(2789)).toBe("2.78");
  });

  it("falls back instead of printing NaN", () => {
    expect(formatScaledOdds(undefined)).toBe("—");
    expect(formatScaledOdds(Number.NaN)).toBe("—");
  });
});

describe("decimalToScaledOdds", () => {
  it("truncates to 2dp, never rounding up", () => {
    expect(decimalToScaledOdds(2.7813)).toBe(2780);
    expect(decimalToScaledOdds(2.7899)).toBe(2780);
    expect(decimalToScaledOdds(2.7851)).toBe(2780);
  });

  it("absorbs binary64 representation noise", () => {
    // 2.01 is stored as 2.00999999999999978; a naive floor(x * 1000) gives 2009.
    expect(decimalToScaledOdds(2.01)).toBe(2010);
    expect(decimalToScaledOdds(4.03)).toBe(4030);
  });

  it("never returns a price below the 1.01 floor", () => {
    expect(decimalToScaledOdds(1.0)).toBe(MIN_ODDS_SCALED);
    expect(decimalToScaledOdds(Number.NaN)).toBe(MIN_ODDS_SCALED);
  });
});

describe("coerceScaledOdds", () => {
  it("passes an already-quoted integer through untouched", () => {
    expect(coerceScaledOdds(2050)).toBe(2050);
    expect(coerceScaledOdds(3770)).toBe(3770);
  });

  it("truncates a pre-quantization decimal into the grid", () => {
    expect(coerceScaledOdds(2.05)).toBe(2050);
    expect(coerceScaledOdds(2.7813)).toBe(2780);
  });

  it("rejects anything that is not a tradeable price", () => {
    expect(coerceScaledOdds(0)).toBeNull();
    expect(coerceScaledOdds(1)).toBeNull();
    expect(coerceScaledOdds("2.5")).toBeNull();
    expect(coerceScaledOdds(null)).toBeNull();
    expect(coerceScaledOdds(Number.NaN)).toBeNull();
  });
});

describe("combineScaledOdds", () => {
  it("multiplies the quoted legs and truncates once", () => {
    // 2.78 × 2.14 × 1.97 = 11.719… -> 11.71, matching a user's own arithmetic.
    expect(combineScaledOdds([2780, 2140, 1970])).toBe(11710);
  });

  it("does not truncate between legs", () => {
    // Truncating per-leg would compound three haircuts instead of one.
    // 1.33³ = 2.352637 -> 2.35 in one step, but 2.34 if each pair is truncated first.
    const once = combineScaledOdds([1330, 1330, 1330]);
    const perLeg = combineScaledOdds([combineScaledOdds([1330, 1330]), 1330]);
    expect(once).toBe(2350);
    expect(perLeg).toBe(2340);
  });

  it("stays exact past float64's safe integer range", () => {
    expect(combineScaledOdds([3000, 3000, 3000, 3000, 3000])).toBe(243000);
    // 4999^5 = 3121876249750024999, well past 2^53 — float64 would drop low digits.
    expect(combineScaledOdds([4999, 4999, 4999, 4999, 4999])).toBe(3121870);
  });

  it("returns the floor for an empty cart", () => {
    expect(combineScaledOdds([])).toBe(MIN_ODDS_SCALED);
  });
});

describe("stake and payout in base units", () => {
  it("parses a typed stake without a float in the middle", () => {
    expect(parseStakeBaseUnits("100")).toBe(100000000n);
    expect(parseStakeBaseUnits("0.07")).toBe(70000n);
    expect(parseStakeBaseUnits("12.5")).toBe(12500000n);
  });

  it("treats a half-typed field as no stake rather than an error", () => {
    expect(parseStakeBaseUnits("")).toBe(0n);
    expect(parseStakeBaseUnits(".")).toBe(0n);
    expect(parseStakeBaseUnits("abc")).toBe(0n);
  });

  it("truncates excess precision instead of rounding it up", () => {
    expect(parseStakeBaseUnits("1.9999999")).toBe(1999999n);
  });

  it("mirrors the contract's integer payout expression", () => {
    expect(payoutBaseUnits(100000000n, 2780)).toBe(278000000n);
    expect(payoutBaseUnits(0n, 2780)).toBe(0n);
  });

  it("reads a legacy float amount at USDC precision", () => {
    expect(usdcFromNumber(92.6574)).toBe(92657400n);
    expect(usdcFromNumber(0)).toBe(0n);
    expect(usdcFromNumber(Number.NaN)).toBe(0n);
  });
});

describe("formatBaseUnitsTruncated", () => {
  it("shows no more than the vault pays", () => {
    expect(formatBaseUnitsTruncated(92657400n)).toBe("92.65");
    expect(formatBaseUnitsTruncated(92659999n)).toBe("92.65");
  });

  it("groups thousands and keeps both decimal places", () => {
    expect(formatBaseUnitsTruncated(1171000000n)).toBe("1,171.00");
    expect(formatBaseUnitsTruncated(1000000n)).toBe("1.00");
  });

  it("can render an ungrouped, full-precision value for input fields", () => {
    expect(formatBaseUnitsTruncated(2450123456n, 6, 2, { grouping: false })).toBe("2450.12");
  });

  it("keeps the sign on a loss", () => {
    expect(formatBaseUnitsTruncated(-9900000n)).toBe("-9.90");
  });
});
