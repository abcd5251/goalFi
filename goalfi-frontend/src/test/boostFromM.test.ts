import { describe, expect, it } from "vitest";
import { boostMultiplierFromM, formatBoost } from "@/lib/boostMultiplier";

/**
 * `m` is the risk-engine's answer now (`/vault/dividend-preview`), so the only maths left
 * on this side is §5.5's presentation of it: m = 0.4 renders 1.00x, m = 1.0 renders 2.50x.
 */
describe("boostMultiplierFromM", () => {
  it("maps the m floor to no acceleration", () => {
    expect(boostMultiplierFromM(0.4)).toBeCloseTo(1, 10);
  });

  it("maps the m ceiling to the headline 2.5x", () => {
    expect(boostMultiplierFromM(1)).toBeCloseTo(2.5, 10);
  });

  it("is linear in between", () => {
    expect(boostMultiplierFromM(0.7)).toBeCloseTo(1.75, 10);
  });

  it("clamps an out-of-band m rather than extrapolating past the design's range", () => {
    expect(boostMultiplierFromM(0)).toBeCloseTo(1, 10);
    expect(boostMultiplierFromM(2)).toBeCloseTo(2.5, 10);
  });

  it("returns undefined for a missing or non-finite m, so the card em-dashes", () => {
    expect(boostMultiplierFromM(undefined)).toBeUndefined();
    expect(boostMultiplierFromM(null)).toBeUndefined();
    expect(boostMultiplierFromM(Number.NaN)).toBeUndefined();
    expect(formatBoost(boostMultiplierFromM(undefined))).toBe("—");
  });

  it("formats the live testnet position (m = 1) as 2.50x", () => {
    expect(formatBoost(boostMultiplierFromM(1))).toBe("2.50x");
  });
});
