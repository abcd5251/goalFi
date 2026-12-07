import { describe, expect, it } from "vitest";
import {
  DEFAULT_SLIPPAGE_BPS,
  MAX_PRESET_SLIPPAGE_BPS,
  SLIPPAGE_PRESETS_BPS,
  formatSlippage,
} from "@/lib/slippage";

describe("slippage presets", () => {
  it("offers the four drawn presets in ascending order", () => {
    expect([...SLIPPAGE_PRESETS_BPS]).toEqual([10, 50, 100, 200]);
  });

  it("defaults to one of the presets", () => {
    expect(SLIPPAGE_PRESETS_BPS).toContain(DEFAULT_SLIPPAGE_BPS);
    expect(DEFAULT_SLIPPAGE_BPS).toBe(50);
  });

  it("exposes the widest preset as the ceiling", () => {
    expect(MAX_PRESET_SLIPPAGE_BPS).toBe(200);
    expect(MAX_PRESET_SLIPPAGE_BPS).toBe(Math.max(...SLIPPAGE_PRESETS_BPS));
  });
});

describe("formatSlippage", () => {
  it("prints every preset with one decimal and the design's spaced percent", () => {
    expect(SLIPPAGE_PRESETS_BPS.map(formatSlippage)).toEqual(["0.1 %", "0.5 %", "1.0 %", "2.0 %"]);
  });

  it("handles zero and values beyond the presets", () => {
    expect(formatSlippage(0)).toBe("0.0 %");
    expect(formatSlippage(1000)).toBe("10.0 %");
    expect(formatSlippage(10_000)).toBe("100.0 %");
  });
});
