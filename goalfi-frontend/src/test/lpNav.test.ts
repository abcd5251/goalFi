import { describe, expect, it } from "vitest";
import { floorToCents, formatNav, pickLpNav } from "@/lib/lpNav";

// Reported 2026-10-31: card $1,294.06 vs note "NAV $0.8900" (= $1,287.66) vs withdraw
// "Available $1,287.66" vs chart "$0.894". `/profile/overview` serves sharePrice as "0.90".
describe("pickLpNav", () => {
  it("prefers the on-chain price over the curve and the 2dp reported price", () => {
    expect(pickLpNav(0.900237, 0.9, 0.89)).toBe(0.900237);
  });
  it("falls back to the curve, then the reported price", () => {
    expect(pickLpNav(null, 0.894418, 0.89)).toBe(0.894418);
    expect(pickLpNav(null, null, 0.89)).toBe(0.89);
    expect(pickLpNav(null, undefined, null)).toBeNull();
  });
});

describe("formatNav", () => {
  it("shows the same 4 decimals wherever it is used", () => {
    expect(formatNav(0.894418)).toBe("0.8944");
    expect(formatNav(0.9)).toBe("0.9000");
  });
});

describe("floorToCents", () => {
  it("rounds down, never up, so Available is never more than the LP can get", () => {
    expect(floorToCents(1287.669)).toBe(1287.66);
    expect(floorToCents(0.999999)).toBe(0.99);
  });
});
