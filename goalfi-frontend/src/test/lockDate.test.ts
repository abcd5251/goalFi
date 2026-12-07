import { describe, expect, it } from "vitest";
import { daysUntil, formatLockDate } from "@/lib/lockDate";

/** Unix seconds for a wall-clock moment in the runner's own timezone (the function formats local time). */
const local = (y: number, m: number, d: number, h = 0, min = 0, s = 0) =>
  Math.floor(new Date(y, m, d, h, min, s).getTime() / 1000);

describe("formatLockDate", () => {
  it("renders `DD MON, YYYY` from number or bigint seconds", () => {
    expect(formatLockDate(local(2028, 7, 4, 12))).toBe("04 AUG, 2028");
    expect(formatLockDate(BigInt(local(2028, 7, 4, 12)))).toBe("04 AUG, 2028");
  });

  it("uses every month abbreviation in order", () => {
    const months = Array.from({ length: 12 }, (_, m) => formatLockDate(local(2030, m, 15, 12)).slice(3, 6));
    expect(months).toEqual(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]);
  });

  it("does not roll the day across local midnight or a year end", () => {
    expect(formatLockDate(local(2027, 11, 31, 23, 59, 59))).toBe("31 DEC, 2027");
    expect(formatLockDate(local(2028, 0, 1, 0, 0, 0))).toBe("01 JAN, 2028");
  });

  it("formats a leap day", () => {
    expect(formatLockDate(local(2028, 1, 29, 12))).toBe("29 FEB, 2028");
  });

  it("stays on the right calendar day across both DST transitions", () => {
    // Midday on the transition dates is unambiguous in every zone that observes DST.
    expect(formatLockDate(local(2028, 2, 26, 12))).toBe("26 MAR, 2028");
    expect(formatLockDate(local(2028, 9, 29, 12))).toBe("29 OCT, 2028");
    expect(formatLockDate(local(2028, 2, 12, 12))).toBe("12 MAR, 2028");
    expect(formatLockDate(local(2028, 10, 5, 12))).toBe("05 NOV, 2028");
  });

  it("shows an em-dash for missing, zero, negative or non-finite values", () => {
    expect(formatLockDate(undefined)).toBe("—");
    expect(formatLockDate(0)).toBe("—");
    expect(formatLockDate(0n)).toBe("—");
    expect(formatLockDate(-1)).toBe("—");
    expect(formatLockDate(NaN)).toBe("—");
    expect(formatLockDate(Infinity)).toBe("—");
    expect(formatLockDate(-Infinity)).toBe("—");
  });

  it("shows an em-dash for a timestamp beyond the Date range instead of `NaN undefined`", () => {
    expect(formatLockDate(8.64e12 + 1)).toBe("—");
    expect(formatLockDate(2n ** 64n - 1n)).toBe("—");
  });
});

describe("daysUntil", () => {
  const NOW = 1_800_000_000;

  it("is null with no end", () => {
    expect(daysUntil(undefined, NOW)).toBeNull();
  });

  it("is 0 at or after the end", () => {
    expect(daysUntil(BigInt(NOW), NOW)).toBe(0);
    expect(daysUntil(BigInt(NOW - 1), NOW)).toBe(0);
    expect(daysUntil(0n, NOW)).toBe(0);
    expect(daysUntil(-5n, NOW)).toBe(0);
  });

  it("rounds a partial day up so it never undercounts", () => {
    expect(daysUntil(BigInt(NOW + 1), NOW)).toBe(1);
    expect(daysUntil(BigInt(NOW + 20 * 3600), NOW)).toBe(1);
    expect(daysUntil(BigInt(NOW + 86_400), NOW)).toBe(1);
    expect(daysUntil(BigInt(NOW + 86_401), NOW)).toBe(2);
    expect(daysUntil(BigInt(NOW + 30 * 86_400), NOW)).toBe(30);
  });

  it("is null when `now` is not a finite number", () => {
    expect(daysUntil(BigInt(NOW), NaN)).toBeNull();
    expect(daysUntil(BigInt(NOW), Infinity)).toBeNull();
  });

  it("defaults `now` to the wall clock", () => {
    const end = BigInt(Math.floor(Date.now() / 1000) + 3 * 86_400 - 60);
    expect(daysUntil(end)).toBe(3);
  });
});
