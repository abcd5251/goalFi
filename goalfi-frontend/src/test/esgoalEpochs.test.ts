import { describe, it, expect } from "vitest";
import {
  candidateEpochs,
  hasPublishedRoot,
  selectUnclaimedEpochs,
  EPOCH_LOOKBACK,
} from "@/lib/esgoalEpochs";

const ROOT = "0x1111111111111111111111111111111111111111111111111111111111111111";
const ZERO = "0x0000000000000000000000000000000000000000000000000000000000000000";

/**
 * An epoch is a WEEK index since `SUBLEDGER_A_START_UNIX` (Sub-Ledger A §5.3: accrue daily,
 * batch weekly), and that origin is engine-side config that is never published — so the index
 * cannot be computed here at all.
 *
 * This used to be `floor(unixSeconds / 86400)`, a day index. Against the live programme that
 * probed around epoch 20,700 while the real claimable epoch was 5, so `roots(epoch)` was zero
 * every time and the claim UI could never surface an allocation that existed. These pin the
 * epoch as an input rather than a derivation, which is the only shape that cannot drift.
 */
describe("candidateEpochs", () => {
  it("counts back from the engine's epoch, newest first", () => {
    const epochs = candidateEpochs(40);
    expect(epochs).toHaveLength(EPOCH_LOOKBACK);
    expect(epochs[0]).toBe(40);
    expect(epochs[EPOCH_LOOKBACK - 1]).toBe(40 - EPOCH_LOOKBACK + 1);
  });

  /** The live programme's epoch 5: the window must not run below zero to reach the lookback. */
  it("stops at zero rather than padding the window", () => {
    expect(candidateEpochs(5)).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it("includes the very first epoch", () => {
    expect(candidateEpochs(0)).toEqual([0]);
  });

  /**
   * No epoch means nothing to probe. Guessing an origin is what broke this — probing the wrong
   * epochs looks identical to "nothing published" but silently hides real allocations.
   */
  it("probes nothing when the engine did not supply an epoch", () => {
    expect(candidateEpochs(undefined)).toEqual([]);
    expect(candidateEpochs(Number.NaN)).toEqual([]);
    expect(candidateEpochs(-1)).toEqual([]);
  });
});

describe("hasPublishedRoot", () => {
  it("treats the zero root as unpublished", () => {
    expect(hasPublishedRoot(ZERO)).toBe(false);
    expect(hasPublishedRoot(undefined)).toBe(false);
    expect(hasPublishedRoot(ROOT)).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(hasPublishedRoot(ZERO.toUpperCase().replace("0X", "0x"))).toBe(false);
  });
});

describe("selectUnclaimedEpochs", () => {
  it("keeps only published, unclaimed epochs", () => {
    const result = selectUnclaimedEpochs([
      { epoch: 5, root: ROOT, claimed: false },
      { epoch: 4, root: ROOT, claimed: true },
      { epoch: 3, root: ZERO, claimed: false },
    ]);
    expect(result).toEqual([5]);
  });

  it("excludes epochs whose reads failed rather than assuming claimable", () => {
    // Offering a claim that reverts is worse than showing nothing.
    expect(selectUnclaimedEpochs([{ epoch: 9 }])).toEqual([]);
    expect(selectUnclaimedEpochs([{ epoch: 9, root: ROOT }])).toEqual([]);
    expect(selectUnclaimedEpochs([{ epoch: 9, claimed: false }])).toEqual([]);
  });

  it("returns newest first", () => {
    const result = selectUnclaimedEpochs([
      { epoch: 2, root: ROOT, claimed: false },
      { epoch: 7, root: ROOT, claimed: false },
      { epoch: 4, root: ROOT, claimed: false },
    ]);
    expect(result).toEqual([7, 4, 2]);
  });
});
