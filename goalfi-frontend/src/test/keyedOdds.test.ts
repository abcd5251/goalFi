import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchesData } from "@/lib/api";

/**
 * The matches API quotes odds under a top-level `markets` object keyed by the on-chain
 * `MarketType` (MATCH_ODDS_1X2 / OVER_UNDER / HANDICAP), and every value is an integer
 * scaled x1000 (2.78 -> 2780). api.ts reads that, the deprecated flat
 * odds / handicapOdds / overUnderOdds trio, and the interim keyed-`odds` shape, so the
 * backend can drop the old fields without a coupled frontend deploy.
 */
function respondWith(match: Record<string, unknown>) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ matches: [{ id: "m1", timestamp: 1893456000, ...match }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("markets-keyed odds", () => {
  it("reads all three markets out of the `markets` object", async () => {
    respondWith({
      markets: {
        MATCH_ODDS_1X2: { home: 2100, draw: 3200, away: 3500 },
        OVER_UNDER: [{ line: "2.5", over: 1900, under: 1950 }],
        HANDICAP: [{ line: "-1.5", home: 2000, away: 1800 }],
      },
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 2100, draw: 3200, away: 3500 });
    expect(match.overUnderOdds).toEqual([{ line: "2.5", over: 1900, under: 1950 }]);
    expect(match.handicapOdds).toEqual([{ line: "-1.5", home: 2000, away: 1800 }]);
  });

  it("prefers `markets` over the deprecated flat fields when both are sent", async () => {
    respondWith({
      markets: { MATCH_ODDS_1X2: { home: 2050, draw: 3770, away: 3640 }, OVER_UNDER: [], HANDICAP: [] },
      odds: { home: 9990, draw: 9990, away: 9990 },
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 2050, draw: 3770, away: 3640 });
  });

  it("accepts the raw enum indices as keys, the way /sign-bet does", async () => {
    respondWith({
      markets: {
        "0": { home: 1500, draw: 4000, away: 6000 },
        "1": [{ line: 3.5, over: 2400, under: 1600 }],
        "2": [{ line: 1, home: 1400, away: 3100 }],
      },
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 1500, draw: 4000, away: 6000 });
    // A numeric line is normalised to the string the market components render.
    expect(match.overUnderOdds).toEqual([{ line: "3.5", over: 2400, under: 1600 }]);
    expect(match.handicapOdds).toEqual([{ line: "1", home: 1400, away: 3100 }]);
  });

  it("still reads the deprecated flat fields when `markets` is absent", async () => {
    respondWith({
      odds: { home: 2200, draw: 3100, away: 3400 },
      overUnderOdds: [{ line: "2.5", over: 1850, under: 1950 }],
      handicapOdds: [{ line: "0", home: 1900, away: 1900 }],
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 2200, draw: 3100, away: 3400 });
    expect(match.overUnderOdds).toEqual([{ line: "2.5", over: 1850, under: 1950 }]);
    expect(match.handicapOdds).toEqual([{ line: "0", home: 1900, away: 1900 }]);
  });

  it("falls back to the legacy sibling fields for markets `markets` leaves empty", async () => {
    respondWith({
      markets: { MATCH_ODDS_1X2: { home: 2100, draw: 3200, away: 3500 }, OVER_UNDER: [], HANDICAP: [] },
      overUnderOdds: [{ line: "2.5", over: 1900, under: 1950 }],
      handicapOdds: [{ line: "-1", home: 2300, away: 1650 }],
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 2100, draw: 3200, away: 3500 });
    expect(match.overUnderOdds).toEqual([{ line: "2.5", over: 1900, under: 1950 }]);
    expect(match.handicapOdds).toEqual([{ line: "-1", home: 2300, away: 1650 }]);
  });

  it("accepts a single line object where a list is expected", async () => {
    respondWith({ markets: { OVER_UNDER: { line: "2.5", over: 1900, under: 1950 } } });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.overUnderOdds).toEqual([{ line: "2.5", over: 1900, under: 1950 }]);
    expect(match.odds).toBeNull();
  });

  it("drops malformed keyed lines instead of rendering NaN odds", async () => {
    respondWith({
      markets: {
        OVER_UNDER: [
          { line: "2.5", over: 1900, under: 1950 },
          { line: "3.5", over: "not-a-price", under: 1600 },
          { over: 2000, under: 1800 },
        ],
      },
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.overUnderOdds).toEqual([{ line: "2.5", over: 1900, under: 1950 }]);
  });

  it("truncates a pre-quantization decimal payload into the scaled grid", async () => {
    // Belt-and-braces for the cutover: an old-shaped response must still produce a
    // price the payout can be derived from, and never one above what was computed.
    respondWith({ markets: { MATCH_ODDS_1X2: { home: 2.7813, draw: 3.5, away: 2.01 } } });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toEqual({ home: 2780, draw: 3500, away: 2010 });
  });

  it("drops a market priced below the 1.01 floor rather than showing a bogus button", async () => {
    respondWith({ markets: { MATCH_ODDS_1X2: { home: 0, draw: 3200, away: 3500 } } });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.odds).toBeNull();
  });
});
