import { describe, expect, it } from "vitest";
import { protectionTierForLabel, protectionTierFor } from "@/lib/reserveTiers";

/**
 * Locks the LP Setup V1.7 §IV tier table. These boundaries decide how much of a
 * settlement loss the reserve is willing to absorb, so an off-by-one at a boundary
 * would overstate an LP's protection.
 */
describe("protectionTierFor", () => {
  it("maps each band of the V1.7 §IV table to its cap", () => {
    expect(protectionTierFor(28)).toMatchObject({ tier: "maximum", capLabel: "3%" });
    expect(protectionTierFor(15)).toMatchObject({ tier: "standard", capLabel: "1.5%" });
    expect(protectionTierFor(7)).toMatchObject({ tier: "reduced", capLabel: "0.5%" });
    expect(protectionTierFor(0.51)).toMatchObject({ tier: "shared", capLabel: "0.0%" });
  });

  it("treats the band edges as the table writes them", () => {
    // "> 20%" is Maximum, so exactly 20 is still Standard Baseline.
    expect(protectionTierFor(20).tier).toBe("standard");
    expect(protectionTierFor(20.01).tier).toBe("maximum");
    // "10% - 20%" and "5% - 10%" are inclusive at their lower edge.
    expect(protectionTierFor(10).tier).toBe("standard");
    expect(protectionTierFor(9.99).tier).toBe("reduced");
    expect(protectionTierFor(5).tier).toBe("reduced");
    expect(protectionTierFor(4.99).tier).toBe("shared");
  });

  it("never promises protection it cannot verify", () => {
    // An unreadable reserve resolves to the tier that promises least, not to a blank
    // or an optimistic default.
    expect(protectionTierFor(null).tier).toBe("shared");
    expect(protectionTierFor(undefined).tier).toBe("shared");
    expect(protectionTierFor(Number.NaN).tier).toBe("shared");
  });

  it("says the reserve contributes nothing only at the Fully Shared floor", () => {
    expect(protectionTierFor(0).absorptionNote).toContain("the reserve contributes nothing");
    expect(protectionTierFor(7).absorptionNote).toContain("up to 0.5% of Active TVL");
    expect(protectionTierFor(28).absorptionNote).toContain("up to 3% of Active TVL");
  });
});

/**
 * `/vault/health` mirrors the contract's own `_reserveCapBps`, so its label is the only tier
 * guaranteed to match what the vault will actually pay out. These pin that the frontend renders
 * that label rather than re-deriving one — the re-derive is what once showed a 28% reserve as
 * "1.5% Standard" instead of "3% Maximum".
 */
describe("protectionTierForLabel", () => {
  it("maps each label the engine sends", () => {
    expect(protectionTierForLabel("Maximum Protection").tier).toBe("maximum");
    expect(protectionTierForLabel("Standard Baseline").tier).toBe("standard");
    expect(protectionTierForLabel("Reduced Protection").tier).toBe("reduced");
    expect(protectionTierForLabel("Fully Shared").tier).toBe("shared");
  });

  it("obeys the engine even when the percentage would derive a different tier", () => {
    // 28% locally derives "maximum". The engine says otherwise, and the engine wins.
    expect(protectionTierForLabel("Reduced Protection", 28).tier).toBe("reduced");
    // And the reverse: a low percentage must not talk the engine down from a high tier.
    expect(protectionTierForLabel("Maximum Protection", 0.51).tier).toBe("maximum");
  });

  it("falls back to the percentage only when the label is missing or unknown", () => {
    expect(protectionTierForLabel(null, 28).tier).toBe("maximum");
    expect(protectionTierForLabel("Full Shared Risk", 12).tier).toBe("standard");
  });

  it("promises least when it has neither a label nor a percentage", () => {
    expect(protectionTierForLabel(null, null).tier).toBe("shared");
    expect(protectionTierForLabel(undefined).tier).toBe("shared");
  });
});
