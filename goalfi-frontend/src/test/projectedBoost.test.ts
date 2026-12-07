import { describe, expect, it } from "vitest";
import { projectedBoostFromFactor, formatBoost } from "@/lib/boostMultiplier";

/**
 * The projection reuses the engine's `Factor` so it can never disagree with the live
 * multiplier the $Goal card renders. Live testnet basis: factor 9.2253, $GOAL $0.10.
 */
const LIVE = { factor: 9.22530518234165, goalUsdPrice: 0.1, principalUsd: 20.518968 };

describe("projectedBoostFromFactor", () => {
  it("returns the design's floor when the wallet would hold no weight", () => {
    expect(projectedBoostFromFactor({ ...LIVE, weightTokens: 0 })).toBeCloseTo(1, 10);
  });

  it("caps at the headline 2.5x rather than extrapolating past m = 1", () => {
    expect(projectedBoostFromFactor({ ...LIVE, weightTokens: 100_000 })).toBeCloseTo(2.5, 10);
  });

  it("tracks §5.5 Step 1 in the interior", () => {
    // m = 0.4 + 9.2253 * (5 * 0.1 / 20.518968) = 0.62479...
    const m = 0.4 + LIVE.factor * ((5 * LIVE.goalUsdPrice) / LIVE.principalUsd);
    const expected = 1 + 1.5 * ((m - 0.4) / 0.6);
    expect(projectedBoostFromFactor({ ...LIVE, weightTokens: 5 })).toBeCloseTo(expected, 10);
  });

  it("is monotonic — locking more never lowers the quoted boost", () => {
    const a = projectedBoostFromFactor({ ...LIVE, weightTokens: 2 })!;
    const b = projectedBoostFromFactor({ ...LIVE, weightTokens: 8 })!;
    expect(b).toBeGreaterThan(a);
  });

  it("em-dashes when any feed is missing, rather than guessing", () => {
    expect(projectedBoostFromFactor({ ...LIVE, weightTokens: undefined })).toBeUndefined();
    expect(projectedBoostFromFactor({ ...LIVE, factor: undefined, weightTokens: 5 })).toBeUndefined();
    expect(projectedBoostFromFactor({ ...LIVE, goalUsdPrice: undefined, weightTokens: 5 })).toBeUndefined();
    expect(formatBoost(projectedBoostFromFactor({ ...LIVE, principalUsd: undefined, weightTokens: 5 }))).toBe("—");
  });

  it("em-dashes for a non-LP wallet — locking is LP-only, so there is no principal", () => {
    expect(projectedBoostFromFactor({ ...LIVE, principalUsd: 0, weightTokens: 5 })).toBeUndefined();
  });

  it("em-dashes without a $GOAL price, since the engine's clamp needs one", () => {
    expect(projectedBoostFromFactor({ ...LIVE, goalUsdPrice: 0, weightTokens: 5 })).toBeUndefined();
  });
});
