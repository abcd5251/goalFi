import { describe, expect, it } from "vitest";
import { changeOverSpan, formatChangePct, percentChange } from "@/lib/seriesChange";

/**
 * The dashboard's "% today" figures. The point of these helpers is what they REFUSE to
 * compute: a day-labelled change from a series that doesn't span a day. NAV points are
 * settlement events, so a quiet week can leave the whole 7D curve inside twelve hours.
 */

const HOUR = 3600;
const NOW = 1_800_000_000;

describe("percentChange", () => {
  it("measures first to last", () => {
    expect(percentChange([0.2, 0.21, 0.19])).toBeCloseTo(-5, 5);
  });

  it("needs two usable values", () => {
    expect(percentChange([0.2])).toBeNull();
    expect(percentChange([])).toBeNull();
    expect(percentChange([Number.NaN, 0.2])).toBeNull();
  });

  it("refuses to divide by a zero baseline", () => {
    expect(percentChange([0, 0.2])).toBeNull();
  });
});

describe("changeOverSpan", () => {
  const point = (value: number, hoursAgo: number) => ({ value, atUnix: NOW - hoursAgo * HOUR });

  it("measures against the newest point at or before the cutoff", () => {
    const points = [point(1.0, 48), point(1.05, 30), point(1.1, 2)];
    // Baseline is the 30h-old point (the newest at/before 24h ago), not the 48h-old one.
    expect(changeOverSpan(points, 24 * HOUR, NOW)).toBeCloseTo((1.1 / 1.05 - 1) * 100, 5);
  });

  it("returns null when the series does not reach back a full day", () => {
    // The live testnet case: two settlements, fifteen hours apart.
    expect(changeOverSpan([point(1.015757, 15), point(1.01573, 0)], 24 * HOUR, NOW)).toBeNull();
  });

  it("returns null for a single point or an empty curve", () => {
    expect(changeOverSpan([point(1.1, 30)], 24 * HOUR, NOW)).toBeNull();
    expect(changeOverSpan([], 24 * HOUR, NOW)).toBeNull();
  });

  it("sorts before measuring, so point order cannot flip the sign", () => {
    const ascending = [point(1.0, 30), point(1.2, 1)];
    const descending = [point(1.2, 1), point(1.0, 30)];
    expect(changeOverSpan(descending, 24 * HOUR, NOW)).toBe(changeOverSpan(ascending, 24 * HOUR, NOW));
  });
});

describe("formatChangePct", () => {
  it("signs and rounds to one decimal", () => {
    expect(formatChangePct(0.64)).toBe("+0.6%");
    expect(formatChangePct(-3.24)).toBe("-3.2%");
    expect(formatChangePct(0)).toBe("+0.0%");
  });

  it("passes a missing figure through as null so callers render nothing", () => {
    expect(formatChangePct(null)).toBeNull();
    expect(formatChangePct(Number.NaN)).toBeNull();
  });
});
