import { describe, expect, it } from "vitest";
import { decayedPenaltyBps, previewAutoUnlock, withdrawalRatioBps } from "@/lib/autoUnlockPreview";

/**
 * Mirrors `VeGoalLock.onLpPrincipalWithdrawn` (goalfi-contracts @ 3a28d3d):
 *   unlockAmount = amount * ratioBps / 10000
 *   penalty      = unlockAmount * 1000 * remaining / (10000 * total)
 * The 10% penalty is a cap that decays linearly to zero at expiry.
 */
const GOAL = (whole: number) => BigInt(whole) * 10n ** 18n;
const YEAR = 365 * 24 * 3600;

/** Contract constant: EARLY_UNLOCK_PENALTY_BPS = 1000 (10% cap). */
const PENALTY_BPS = 1000;

const NOW = 1_800_000_000;
/** 1000 $GOAL locked for 4y at a 10000 bps ratio, opened right now. */
const LOCK = {
  amount: GOAL(1000),
  veAmount: GOAL(1000),
  start: BigInt(NOW),
  end: BigInt(NOW + 4 * YEAR),
};

describe("withdrawalRatioBps", () => {
  it("is the withdrawal's share of equity, floored like the vault", () => {
    expect(withdrawalRatioBps(250, 1000)).toBe(2500);
    expect(withdrawalRatioBps(1, 3)).toBe(3333);
  });

  it("clamps a full withdrawal to a full unlock", () => {
    expect(withdrawalRatioBps(1000, 1000)).toBe(10000);
    // "Max" fills the input from a rounded balance, so allow float slop.
    expect(withdrawalRatioBps(1000.0000001, 1000)).toBe(10000);
  });

  it("treats zero equity as a full unlock, like the vault's `equityBefore == 0` branch", () => {
    expect(withdrawalRatioBps(100, 0)).toBe(10000);
  });

  it("is zero when there is nothing to withdraw", () => {
    expect(withdrawalRatioBps(0, 1000)).toBe(0);
  });
});

describe("decayedPenaltyBps", () => {
  it("is the full cap at the start of the term", () => {
    expect(decayedPenaltyBps(LOCK, PENALTY_BPS, NOW)).toBe(1000);
  });

  it("decays linearly with the remaining term", () => {
    // Half the term gone → half the penalty.
    expect(decayedPenaltyBps(LOCK, PENALTY_BPS, NOW + 2 * YEAR)).toBe(500);
    expect(decayedPenaltyBps(LOCK, PENALTY_BPS, NOW + 3 * YEAR)).toBe(250);
  });

  it("is zero once the lock has expired", () => {
    expect(decayedPenaltyBps(LOCK, PENALTY_BPS, NOW + 4 * YEAR)).toBe(0);
    expect(decayedPenaltyBps(LOCK, PENALTY_BPS, NOW + 5 * YEAR)).toBe(0);
  });
});

describe("previewAutoUnlock", () => {
  const preview = (withdrawShares: number, nowSeconds = NOW) =>
    previewAutoUnlock({ withdrawShares, equityShares: 1000, lock: LOCK, penaltyBps: PENALTY_BPS, nowSeconds });

  it("unlocks a proportional slice and charges the decaying penalty on it", () => {
    const result = preview(250)!;

    // 25% of the lock unlocks: 250 $GOAL, of which the full 10% cap is burned on day one.
    expect(result.ratioBps).toBe(2500);
    expect(result.effectivePenaltyBps).toBe(1000);
    expect(result.unlockedGoal).toBe(GOAL(250));
    expect(result.penaltyGoal).toBe(GOAL(25));
    expect(result.returnedGoal).toBe(GOAL(225));
    expect(result.veLost).toBe(GOAL(250));
    expect(result.isFullUnlock).toBe(false);
  });

  it("charges less the closer the lock is to expiry", () => {
    // Halfway through a 4y term the 10% cap has decayed to 5%: 12.5 of 250 $GOAL.
    const halfway = preview(250, NOW + 2 * YEAR)!;
    expect(halfway.effectivePenaltyBps).toBe(500);
    expect(halfway.penaltyGoal).toBe(GOAL(1250) / 100n);
    expect(halfway.returnedGoal).toBe(GOAL(23750) / 100n);
  });

  it("charges nothing on an expired lock", () => {
    const expired = preview(250, NOW + 4 * YEAR)!;

    expect(expired.effectivePenaltyBps).toBe(0);
    expect(expired.penaltyGoal).toBe(0n);
    expect(expired.returnedGoal).toBe(GOAL(250));
  });

  it("unwinds the whole lock on a full withdrawal", () => {
    const full = preview(1000)!;

    expect(full.isFullUnlock).toBe(true);
    expect(full.unlockedGoal).toBe(GOAL(1000));
    expect(full.penaltyGoal).toBe(GOAL(100));
    expect(full.veLost).toBe(GOAL(1000));
  });

  it("has nothing to warn about without a lock", () => {
    expect(
      previewAutoUnlock({ withdrawShares: 250, equityShares: 1000, lock: undefined, penaltyBps: PENALTY_BPS }),
    ).toBeNull();
    expect(
      previewAutoUnlock({
        withdrawShares: 250,
        equityShares: 1000,
        lock: { ...LOCK, amount: 0n, veAmount: 0n },
        penaltyBps: PENALTY_BPS,
      }),
    ).toBeNull();
  });

  it("quotes nothing until the penalty rate is read", () => {
    // Showing a 0-penalty preview here would understate the cost of withdrawing.
    expect(
      previewAutoUnlock({ withdrawShares: 250, equityShares: 1000, lock: LOCK, penaltyBps: undefined }),
    ).toBeNull();
  });

  it("has nothing to warn about before an amount is entered", () => {
    expect(preview(0)).toBeNull();
  });

  it("stays silent on a dust ratio the contract would no-op on", () => {
    // 1 wei locked, a 25% slice → unlockAmount rounds to 0 and the contract returns early.
    expect(
      previewAutoUnlock({
        withdrawShares: 250,
        equityShares: 1000,
        lock: { ...LOCK, amount: 1n, veAmount: 1n },
        penaltyBps: PENALTY_BPS,
        nowSeconds: NOW,
      }),
    ).toBeNull();
  });
});
