import { describe, expect, it } from "vitest";
import { formatDaysVested, formatVestPercent, vestingProgress } from "@/lib/vestingProgress";

const DAY = 86_400n;
const YEAR = 365n * DAY;
const START = 1_800_000_000n;

describe("vestingProgress", () => {
  it("is undefined until VEST_DURATION is known, and for a zero or negative window", () => {
    expect(vestingProgress({ start: START }, undefined, START)).toBeUndefined();
    expect(vestingProgress({ start: START }, 0n, START)).toBeUndefined();
    expect(vestingProgress({ start: START }, -YEAR, START)).toBeUndefined();
  });

  it("starts at 0/365 with nothing unlocked", () => {
    expect(vestingProgress({ start: START }, YEAR, START)).toEqual({
      daysVested: 0,
      totalDays: 365,
      percentUnlocked: 0,
      percentRemaining: 100,
      complete: false,
    });
  });

  it("clamps a start in the future to zero elapsed", () => {
    const p = vestingProgress({ start: START + 10n * DAY }, YEAR, START);
    expect(p?.daysVested).toBe(0);
    expect(p?.percentUnlocked).toBe(0);
    expect(p?.complete).toBe(false);
  });

  it("tracks seconds for the percentage but whole days for the counter", () => {
    // 45.9 days in: counter still reads 45, percent reflects the extra 0.9 day.
    const now = START + 45n * DAY + (DAY * 9n) / 10n;
    const p = vestingProgress({ start: START }, YEAR, now)!;
    expect(p.daysVested).toBe(45);
    expect(p.percentUnlocked).toBeCloseTo((45.9 / 365) * 100, 10);
    expect(p.percentUnlocked).toBeGreaterThan((45 / 365) * 100);
    expect(p.percentUnlocked + p.percentRemaining).toBe(100);
  });

  it("is incomplete one second before the end and complete exactly at it", () => {
    const before = vestingProgress({ start: START }, YEAR, START + YEAR - 1n)!;
    expect(before.complete).toBe(false);
    expect(before.daysVested).toBe(364);
    expect(before.percentUnlocked).toBeLessThan(100);

    const at = vestingProgress({ start: START }, YEAR, START + YEAR)!;
    expect(at).toMatchObject({ daysVested: 365, percentUnlocked: 100, percentRemaining: 0, complete: true });
  });

  it("caps elapsed at the window long after it ended", () => {
    const p = vestingProgress({ start: START }, YEAR, START + 10n * YEAR)!;
    expect(p).toMatchObject({ daysVested: 365, totalDays: 365, percentUnlocked: 100, complete: true });
  });

  it("follows a contract-side change to the window", () => {
    const p = vestingProgress({ start: START }, 180n * DAY, START + 90n * DAY)!;
    expect(p.totalDays).toBe(180);
    expect(p.percentUnlocked).toBe(50);
  });

  it("defaults `now` to the wall clock", () => {
    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    const p = vestingProgress({ start: nowSec - 2n * DAY }, YEAR)!;
    expect(p.daysVested).toBe(2);
  });
});

describe("formatDaysVested", () => {
  it("shows a dash before the window is known", () => {
    expect(formatDaysVested(undefined)).toBe("—");
  });

  it("pads the day to two digits, not to the denominator's width", () => {
    const at = (days: bigint) => formatDaysVested(vestingProgress({ start: START }, YEAR, START + days * DAY));
    expect(at(0n)).toBe("00/365");
    expect(at(5n)).toBe("05/365");
    expect(at(45n)).toBe("45/365");
    expect(at(365n)).toBe("365/365");
  });
});

describe("formatVestPercent", () => {
  it("prints one decimal", () => {
    expect(formatVestPercent(0)).toBe("0.0");
    expect(formatVestPercent(12.3456)).toBe("12.3");
    expect(formatVestPercent(87.66)).toBe("87.7");
    expect(formatVestPercent(100)).toBe("100.0");
  });
});
