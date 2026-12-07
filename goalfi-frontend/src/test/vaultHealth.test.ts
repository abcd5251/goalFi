import { describe, it, expect } from "vitest";
import { formatReserveRatio, reserveRatioPercent } from "@/lib/vaultHealth";

describe("reserveRatioPercent", () => {
  it("keeps sub-1% ratios instead of rounding them to zero", () => {
    // Live V6.2 vault: platformReserve 303.936 / activeTvl 102,175 = 30 bps.
    expect(reserveRatioPercent(30)).toBeCloseTo(0.3, 10);
  });

  it("converts basis points to percent", () => {
    expect(reserveRatioPercent(2500)).toBe(25);
    expect(reserveRatioPercent(0)).toBe(0);
  });

  it("falls back to the pre-formatted safetyMeter string when bps is absent", () => {
    expect(reserveRatioPercent(undefined, "0.30%")).toBeCloseTo(0.3, 10);
    expect(reserveRatioPercent(undefined, "24.00%")).toBe(24);
  });

  it("prefers bps over the string when both are present", () => {
    expect(reserveRatioPercent(1500, "0.30%")).toBe(15);
  });

  it("reports 0 rather than an invented number when the API gives nothing", () => {
    expect(reserveRatioPercent(undefined, undefined)).toBe(0);
    expect(reserveRatioPercent(null, null)).toBe(0);
    expect(reserveRatioPercent(undefined, "not-a-number")).toBe(0);
  });

  it("clamps out-of-range values to 0–100", () => {
    expect(reserveRatioPercent(-500)).toBe(0);
    expect(reserveRatioPercent(50_000)).toBe(100);
  });
});

describe("formatReserveRatio", () => {
  it("shows two decimals below 10% so a thin reserve is not displayed as 0%", () => {
    expect(formatReserveRatio(0.3)).toBe("0.30%");
    expect(formatReserveRatio(0.04)).toBe("0.04%");
    expect(formatReserveRatio(9.99)).toBe("9.99%");
  });

  it("shows a whole percent at 10% and above so the label fits the dial", () => {
    expect(formatReserveRatio(10)).toBe("10%");
    expect(formatReserveRatio(24.6)).toBe("25%");
    expect(formatReserveRatio(100)).toBe("100%");
  });

  it("still renders a genuine zero as 0.00%", () => {
    expect(formatReserveRatio(0)).toBe("0.00%");
  });
});
