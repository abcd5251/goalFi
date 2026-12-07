import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PARLAY_LEG_COUNTS,
  canAddLeg,
  describeAllowedParlayLegCounts,
  getAllowedParlayLegCounts,
  getParlayStatus,
  isSignableParlayLegCount,
  setAllowedParlayLegCounts,
} from "@/lib/parlayUtils";

/**
 * The risk-engine signer rejects any parlay whose leg count is not in its allowed set
 * (`PARLAY_ALLOWED_LEGS`, launch rule 3 or 5). A 4-leg cart used to pass the UI's `>= 3`
 * check and only fail after the user had committed a stake.
 *
 * The parlay spec asks that widening the set needs no frontend redeploy, so every count
 * and message derives from one value that a served config can replace.
 */
describe("signable parlay leg counts", () => {
  afterEach(() => {
    setAllowedParlayLegCounts(DEFAULT_PARLAY_LEG_COUNTS);
  });

  it("accepts only the 3- and 5-leg tiers the signer allows by default", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(isSignableParlayLegCount)).toEqual([
      false,
      false,
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("follows a served set without a code change — e.g. opening 2 and 4", () => {
    setAllowedParlayLegCounts([2, 3, 4, 5]);

    expect([1, 2, 3, 4, 5, 6].map(isSignableParlayLegCount)).toEqual([false, true, true, true, true, false]);
    expect(describeAllowedParlayLegCounts()).toBe("2, 3, 4 or 5");
    expect(getParlayStatus(2).isReady).toBe(true);
  });

  it("sanitises a served set the way the signer sanitises its env value", () => {
    expect(setAllowedParlayLegCounts(["5", 3, 3, 1, 2.5, "x"])).toEqual([3, 5]);
    // Anything unusable falls back to the launch rule, never to "nothing" or "everything".
    expect(setAllowedParlayLegCounts([])).toEqual([3, 5]);
    expect(setAllowedParlayLegCounts("3,5")).toEqual([3, 5]);
    expect(getAllowedParlayLegCounts()).toEqual([3, 5]);
  });

  it("stops adding legs at the largest allowed count", () => {
    expect(canAddLeg(4)).toBe(true);
    expect(canAddLeg(5)).toBe(false);
    setAllowedParlayLegCounts([3, 5, 8]);
    expect(canAddLeg(5)).toBe(true);
  });

  it("writes the progress messages from the set, not from literals", () => {
    expect(getParlayStatus(1).message).toBe(
      "1 leg added. Add 2 more to complete a 3-leg parlay, or 4 more for a 5-leg parlay.",
    );
    expect(getParlayStatus(3).message).toBe(
      "3-leg parlay ready! Go to Trade to confirm or add 2 more for a 5-leg parlay.",
    );
    expect(getParlayStatus(4)).toMatchObject({ isReady: false, ctaLabel: "Add 1 More", targetSize: 5 });
    expect(getParlayStatus(5).message).toBe("5-leg parlay ready! Go to Trade to confirm.");
  });
});
