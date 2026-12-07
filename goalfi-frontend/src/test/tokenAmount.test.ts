import { describe, it, expect } from "vitest";
import { applyBps, bpsToPercent, formatTokenAmount, formatTokenDisplay, parseTokenAmount } from "@/lib/tokenAmount";

describe("parseTokenAmount", () => {
  it("parses 18-decimal amounts exactly", () => {
    expect(parseTokenAmount("1", 18)).toBe(10n ** 18n);
    expect(parseTokenAmount("0.5", 18)).toBe(5n * 10n ** 17n);
    expect(parseTokenAmount("12.345", 18)).toBe(12345n * 10n ** 15n);
  });

  it("keeps precision that float math would lose", () => {
    // BigInt(Math.round(0.1 * 1e18)) === 100000000000000000n only by luck;
    // larger values drift. This must be exact.
    expect(parseTokenAmount("123456789.123456789123456789", 18)).toBe(
      123456789123456789123456789n,
    );
  });

  it("truncates excess precision rather than rounding up", () => {
    expect(parseTokenAmount("1.9999999", 6)).toBe(1999999n);
  });

  it("treats blank input as zero", () => {
    expect(parseTokenAmount("", 18)).toBe(0n);
    expect(parseTokenAmount("   ", 18)).toBe(0n);
  });

  it("rejects non-numeric input", () => {
    expect(() => parseTokenAmount("1e18", 18)).toThrow();
    expect(() => parseTokenAmount("-1", 18)).toThrow();
  });
});

describe("formatTokenAmount", () => {
  it("round-trips with parseTokenAmount", () => {
    expect(formatTokenAmount(parseTokenAmount("12.345", 18), 18, 6)).toBe("12.345");
  });

  it("trims trailing zeros", () => {
    expect(formatTokenAmount(10n ** 18n, 18)).toBe("1");
  });

  it("formats zero", () => {
    expect(formatTokenAmount(0n, 18)).toBe("0");
  });
});

describe("formatTokenDisplay", () => {
  it("groups thousands", () => {
    expect(formatTokenDisplay(1234567n * 10n ** 18n, 18)).toBe("1,234,567");
  });
});

describe("applyBps", () => {
  it("applies the veGOAL lock ratios", () => {
    const oneGoal = 10n ** 18n;
    expect(applyBps(oneGoal, 10000)).toBe(oneGoal); // 4y
    expect(applyBps(oneGoal, 8000)).toBe(8n * 10n ** 17n); // 3y
    expect(applyBps(oneGoal, 6000)).toBe(6n * 10n ** 17n); // 2y
    expect(applyBps(oneGoal, 3500)).toBe(35n * 10n ** 16n); // 1y
  });
});

describe("bpsToPercent", () => {
  it("renders lock ratios as percentages", () => {
    expect(bpsToPercent(10000)).toBe("100%");
    expect(bpsToPercent(3500)).toBe("35%");
    expect(bpsToPercent(23)).toBe("0.23%");
  });
});
