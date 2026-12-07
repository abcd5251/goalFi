import { describe, expect, it } from "vitest";
import { parseChange24h, parseSignedDecimal, parseTotalAssets } from "@/lib/totalAssetsChange";
import { parsePnlHistory, pnlSeries, settledCaption } from "@/lib/pnlHistory";

/** The exact payloads the engine served on 2026-09-14. */
const LIVE_PNL_ALL = {
  wallet: "0x69bd4497d02ed84f92bd34251294fc865bdbaebe",
  window: "All",
  basis: "realized",
  realizedPnl: "-29.21",
  settledCount: 17,
  asOf: 1_788_548_526,
  points: [
    { atUnix: 1_785_866_346, pnl: 17.51 },
    { atUnix: 1_785_873_066, pnl: 7.51 },
    // Same second as the point above — two bets settling together. Distinct events.
    { atUnix: 1_785_873_066, pnl: 13.54 },
    { atUnix: 1_785_876_606, pnl: 3.54 },
  ],
};

const LIVE_PNL_EMPTY = {
  wallet: "0x69bd4497d02ed84f92bd34251294fc865bdbaebe",
  window: "1W",
  basis: "realized",
  realizedPnl: "0.00",
  settledCount: 0,
  asOf: null,
  points: [],
};

const LIVE_TOTAL_ASSETS = {
  walletBalance: "202.00",
  activeBets: "148.50",
  lpPosition: "8.00",
  tokenAssets: "9.97",
  total: "368.46",
  change24h: { absoluteUsd: "-0.00", percentage: "-0.00" },
};

describe("parseSignedDecimal", () => {
  /**
   * The live payload sends "-0.00". Parsed naively that is `-0`, and `-0 >= 0` is `true`, so a
   * flat day would render as a green gain on the most prominent figure on the page.
   */
  it("normalises signed zero so no comparison downstream has to know about it", () => {
    expect(Object.is(parseSignedDecimal("-0.00"), 0)).toBe(true);
    expect(Object.is(parseSignedDecimal("-0.00"), -0)).toBe(false);
  });

  it("keeps real signs", () => {
    expect(parseSignedDecimal("-1.50")).toBe(-1.5);
    expect(parseSignedDecimal("2.30")).toBe(2.3);
  });

  it("returns null, not zero, for anything it cannot read", () => {
    expect(parseSignedDecimal(undefined)).toBeNull();
    expect(parseSignedDecimal(null)).toBeNull();
    expect(parseSignedDecimal("")).toBeNull();
    expect(parseSignedDecimal("n/a")).toBeNull();
  });
});

describe("totalAssets breakdown", () => {
  it("reads the five rows the card renders", () => {
    expect(parseTotalAssets(LIVE_TOTAL_ASSETS)).toEqual({
      walletBalance: 202,
      activeBets: 148.5,
      lpPosition: 8,
      tokenAssets: 9.97,
      total: 368.46,
    });
  });
});

describe("change24h", () => {
  it("calls a -0.00 day flat rather than a gain", () => {
    const change = parseChange24h(LIVE_TOTAL_ASSETS);
    expect(change).not.toBeNull();
    expect(change!.flat).toBe(true);
    expect(Object.is(change!.absoluteUsd, -0)).toBe(false);
  });

  it("keeps a real move signed and not flat", () => {
    const change = parseChange24h({ change24h: { absoluteUsd: "-1.50", percentage: "-0.40" } });
    expect(change).toMatchObject({ absoluteUsd: -1.5, percentage: -0.4, flat: false });
  });

  /**
   * "0.60" means 0.6%, not 60%. The obvious mistake is two orders of magnitude wrong on the
   * headline figure.
   */
  it("treats percentage as already a percent", () => {
    expect(parseChange24h({ change24h: { absoluteUsd: "2.30", percentage: "0.60" } })!.percentage).toBe(
      0.6,
    );
  });

  it("says nothing when there is nothing to say", () => {
    expect(parseChange24h({ change24h: null })).toBeNull();
    expect(parseChange24h({})).toBeNull();
    expect(parseChange24h(null)).toBeNull();
  });

  /** A dollar move with no platform base is still worth showing; a percentage of nothing isn't. */
  it("keeps the dollar move when the percentage is independently null", () => {
    const change = parseChange24h({ change24h: { absoluteUsd: "2.30", percentage: null } });
    expect(change).toMatchObject({ absoluteUsd: 2.3, percentage: null, flat: false });
  });
});

describe("pnl history", () => {
  it("reads the live All-window payload", () => {
    const history = parsePnlHistory(LIVE_PNL_ALL, "All")!;
    expect(history.realizedPnl).toBe(-29.21);
    expect(history.settledCount).toBe(17);
    expect(history.basis).toBe("realized");
    expect(history.empty).toBe(false);
  });

  /** Two bets settling in the same second are two events, not one. */
  it("keeps points that share a timestamp", () => {
    const history = parsePnlHistory(LIVE_PNL_ALL, "All")!;
    expect(history.points).toHaveLength(4);
    expect(history.points.filter((p) => p.atUnix === 1_785_873_066)).toHaveLength(2);
  });

  /** The series is already cumulative — summing it again would square the totals. */
  it("plots the cumulative series as given, with a flat start", () => {
    expect(pnlSeries(parsePnlHistory(LIVE_PNL_ALL, "All")!)).toEqual([0, 17.51, 7.51, 13.54, 3.54]);
  });

  /**
   * "Nothing settled this week" is not "you broke even this week". Rendering $0.00 would state
   * a result the user never had.
   */
  it("marks an empty window empty rather than zero", () => {
    const history = parsePnlHistory(LIVE_PNL_EMPTY, "1W")!;
    expect(history.empty).toBe(true);
    expect(history.asOf).toBeNull();
    expect(pnlSeries(history)).toEqual([]);
    expect(settledCaption(history)).toBe("no settled bets");
  });

  /** A window that genuinely nets to zero with bets in it is a different sentence. */
  it("does not call a real zero-net window empty", () => {
    const history = parsePnlHistory({ ...LIVE_PNL_EMPTY, realizedPnl: "0.00", settledCount: 4 }, "1W")!;
    expect(history.empty).toBe(false);
    expect(settledCaption(history)).toBe("4 settled");
  });

  it("rejects a payload with no readable total", () => {
    expect(parsePnlHistory({ realizedPnl: "oops" }, "All")).toBeNull();
    expect(parsePnlHistory(null, "All")).toBeNull();
  });
});
