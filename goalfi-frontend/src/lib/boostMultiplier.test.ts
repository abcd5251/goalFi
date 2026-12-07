import { describe, expect, it } from "vitest";
import { boostMultiplier, boostWeightM, formatBoost } from "@/lib/boostMultiplier";

/**
 * A network sitting inside §5.5's 5%–25% band: W_net·P/E = 1_000_000 × 0.10 / 1_000_000
 * = 10%.
 */
const interior = {
  individualWeight: 10_000,
  networkWeight: 1_000_000,
  principalUsd: 20_000,
  lpEquityValueUsd: 1_000_000,
  goalPriceUsd: 0.1,
};

describe("the $GOAL price in §5.5", () => {
  it("cancels out inside the clamp band", () => {
    // Same weights and balances, price moved 10×. R_lock goes 10% → 100%, but that would
    // leave the band, so scale networkWeight down to hold R_lock fixed at 10%: the point
    // is that m depends on the weight RATIO and the balance RATIO, never on P itself.
    const at10c = boostWeightM(interior)!;
    const at1dollar = boostWeightM({
      ...interior,
      goalPriceUsd: 1,
      networkWeight: interior.networkWeight / 10,
      individualWeight: interior.individualWeight / 10,
    })!;

    expect(at10c.regime).toBe("interior");
    expect(at1dollar.regime).toBe("interior");
    expect(at1dollar.m).toBeCloseTo(at10c.m, 12);
    expect(at10c.priceIndependent).toBe(true);
  });

  it("computes the interior case as 0.4 + 0.6 × (E/p) × (W_ind/W_net)", () => {
    // 0.4 + 0.6 × (1_000_000/20_000) × (10_000/1_000_000) = 0.4 + 0.6 × 50 × 0.01 = 0.7
    expect(boostWeightM(interior)!.m).toBeCloseTo(0.7, 12);
  });

  it("still matters once the clamp binds", () => {
    // Drop the price so R_lock = 1_000_000 × 0.001 / 1_000_000 = 0.1% → below the 5% floor.
    const clamped = boostWeightM({ ...interior, goalPriceUsd: 0.001 })!;

    expect(clamped.regime).toBe("floor");
    expect(clamped.priceIndependent).toBe(false);
    // Factor freezes at 0.6/0.05 = 12, and the surviving W_ind·P/p term keeps the price:
    // 0.4 + 12 × (10_000 × 0.001 / 20_000) = 0.4 + 12 × 0.0005 = 0.406
    expect(clamped.m).toBeCloseTo(0.406, 12);
  });

  it("identifies the ceiling regime", () => {
    // R_lock = 1_000_000 × 1 / 1_000_000 = 100% → above the 25% ceiling.
    expect(boostWeightM({ ...interior, goalPriceUsd: 1 })!.regime).toBe("ceiling");
  });
});

describe("boostWeightM guards", () => {
  it("refuses to guess a regime without the price", () => {
    // Assuming "interior" would overstate the boost for every wallet whenever the network
    // actually sits at the floor — the likely early-protocol state.
    expect(boostWeightM({ ...interior, goalPriceUsd: undefined })).toBeUndefined();
  });

  it("returns undefined when network-wide weight has no source", () => {
    expect(boostWeightM({ ...interior, networkWeight: undefined })).toBeUndefined();
  });

  it("returns undefined for a wallet with no LP principal", () => {
    // §5.3: locking is LP-only, so there is no weight to report without principal.
    expect(boostWeightM({ ...interior, principalUsd: 0 })).toBeUndefined();
  });

  it("clamps m at 1.0 however large the individual weight grows", () => {
    const m = boostWeightM({ ...interior, individualWeight: 10_000_000 })!.m;
    expect(m).toBe(1);
  });
});

describe("boostMultiplier presentation", () => {
  it("maps m = 0.4 to 1.0x and m = 1.0 to the headline 2.5x", () => {
    // m = 0.4 is the unlocked floor: no Boosted Yield participation, so no acceleration.
    const unlocked = boostMultiplier({ ...interior, individualWeight: 0 });
    expect(unlocked).toBeCloseTo(1, 12);

    const fullyLocked = boostMultiplier({ ...interior, individualWeight: 10_000_000 });
    expect(fullyLocked).toBeCloseTo(2.5, 12);
  });

  it("renders the design's em-dash when there is no source", () => {
    expect(formatBoost(undefined)).toBe("—");
    expect(formatBoost(2.1)).toBe("2.10x");
  });
});
