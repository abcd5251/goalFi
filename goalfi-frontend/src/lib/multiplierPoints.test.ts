import { describe, expect, it } from "vitest";
import { formatTokenRounded } from "@/lib/tokenAmount";
import {
  accruedMultiplierPoints,
  dailyMultiplierPoints,
  isAccruing,
  multiplierPointsBurned,
} from "@/lib/multiplierPoints";

const GOAL = 10n ** 18n;
const DAY = 86_400n;

/** A 2-year lock of 600 $GOAL at the 0.60 ratio — the position the Figma screens show. */
function designLock(elapsedDays: bigint) {
  const start = 1_700_000_000n;
  return {
    lock: { veAmount: 360n * GOAL, start, end: start + 730n * DAY },
    now: start + elapsedDays * DAY,
  };
}

describe("accruedMultiplierPoints", () => {
  it("reproduces the design's 98.63 MPs at 360 veGOAL after 100 days", () => {
    // Whitepaper §5.4: 360 × 0.27397% × 100 days = 98.6292 → the card's "98.63".
    const { lock, now } = designLock(100n);
    expect(formatTokenRounded(accruedMultiplierPoints(lock, now), 18)).toBe("98.63");
  });

  it("accrues linearly, not compounding", () => {
    const { lock, now: at100 } = designLock(100n);
    const { now: at200 } = designLock(200n);
    const first = accruedMultiplierPoints(lock, at100);
    const second = accruedMultiplierPoints(lock, at200);
    expect(second).toBe(first * 2n);
  });

  it("prorates within a day rather than only ticking at midnight", () => {
    const { lock, now } = designLock(100n);
    const halfDayLater = accruedMultiplierPoints(lock, now + DAY / 2n);
    const dayLater = accruedMultiplierPoints(lock, now + DAY);
    const atStart = accruedMultiplierPoints(lock, now);
    expect(halfDayLater - atStart).toBe((dayLater - atStart) / 2n);
  });

  it("freezes at the lock's end instead of accruing forever", () => {
    const { lock } = designLock(0n);
    const atExpiry = accruedMultiplierPoints(lock, lock.end);
    const longAfter = accruedMultiplierPoints(lock, lock.end + 5000n * DAY);
    expect(longAfter).toBe(atExpiry);
  });

  it("gives unlocked $GOAL zero MPs", () => {
    const { lock, now } = designLock(100n);
    expect(accruedMultiplierPoints({ ...lock, veAmount: 0n }, now)).toBe(0n);
    expect(accruedMultiplierPoints(undefined, now)).toBe(0n);
  });

  it("returns zero before the lock has started", () => {
    const { lock } = designLock(0n);
    expect(accruedMultiplierPoints(lock, lock.start - DAY)).toBe(0n);
    expect(accruedMultiplierPoints(lock, lock.start)).toBe(0n);
  });

  it("treats a degenerate zero-length lock as non-accruing", () => {
    const start = 1_700_000_000n;
    expect(accruedMultiplierPoints({ veAmount: 360n * GOAL, start, end: start }, start + DAY)).toBe(0n);
  });
});

describe("dailyMultiplierPoints", () => {
  it("reproduces the design's '+ ~0.99 Today' at 360 veGOAL", () => {
    // 360 × 0.27397% = 0.9863 → "0.99" at the card's 2dp.
    const { lock, now } = designLock(100n);
    expect(formatTokenRounded(dailyMultiplierPoints(lock, now), 18)).toBe("0.99");
  });

  it("is the slope of the accrued total", () => {
    const { lock, now } = designLock(100n);
    const perDay = dailyMultiplierPoints(lock, now);
    const delta = accruedMultiplierPoints(lock, now + DAY) - accruedMultiplierPoints(lock, now);
    expect(delta).toBe(perDay);
  });

  it("stops once the lock expires, so the card shows no phantom daily gain", () => {
    const { lock } = designLock(0n);
    expect(dailyMultiplierPoints(lock, lock.end)).toBe(0n);
    expect(dailyMultiplierPoints(lock, lock.end + DAY)).toBe(0n);
    expect(isAccruing(lock, lock.end)).toBe(false);
    expect(isAccruing(lock, lock.end - DAY)).toBe(true);
  });
});

describe("multiplierPointsBurned", () => {
  it("burns the whole balance on a full exit — the design's 98.63 MPs", () => {
    const { lock, now } = designLock(100n);
    expect(formatTokenRounded(multiplierPointsBurned(lock, 10000, now), 18)).toBe("98.63");
  });

  it("burns only the share of equity withdrawn", () => {
    const { lock, now } = designLock(100n);
    // A quarter of the equity out → a quarter of the points, not the balance.
    expect(formatTokenRounded(multiplierPointsBurned(lock, 2500, now), 18)).toBe("24.66");
  });

  it("burns nothing without an amount, a lock or accrued points", () => {
    const { lock, now } = designLock(100n);
    expect(multiplierPointsBurned(lock, 0, now)).toBe(0n);
    expect(multiplierPointsBurned(undefined, 10000, now)).toBe(0n);
    // Nothing has accrued at the instant the lock opens.
    expect(multiplierPointsBurned(lock, 10000, designLock(0n).now)).toBe(0n);
  });

  it("cannot burn more than the balance, whatever ratio it is handed", () => {
    const { lock, now } = designLock(100n);
    expect(multiplierPointsBurned(lock, 50000, now)).toBe(accruedMultiplierPoints(lock, now));
  });
});
