import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchesData } from "@/lib/api";
import {
  formatEdgePct,
  normalizeMatchValue,
  parlayHitProbability,
  resolveOutcomeValue,
  riskLevelForPai,
  type MatchValue,
} from "@/lib/matchValue";

/**
 * The 🔥 HOT / 💎 VALUE badges and the Confirm Bet tiles are the matches API's
 * judgement now. What is tested here is the frontend's half of the contract:
 * that a flag is only a badge when the API says `true`, that the tiles are read
 * for the *selection the user picked*, and above all that a missing or
 * unparseable metric block yields nothing to render rather than a plausible
 * default. The old defaults ("+17% / Moderate / 72%", and a `max-min >= 1.5`
 * odds-spread heuristic that is always true on the x1000 grid) are the bug.
 *
 * Two wire shapes arrive under one `value` block. 1X2 is rating-derived — real signs,
 * indicative magnitudes, no probability — so it must flatten with `pai: null` and stay out
 * of every product. Handicap and over/under still carry the probability ladder.
 */

/** A 1X2 outcome as the API now serves it: rating-derived, no probability. */
function ratingOutcome(
  over: Partial<{ confidencePct: number; edgePct: number; riskLevel: string; conviction: string }> = {},
) {
  return {
    modelAgrees: true,
    confidencePct: 68,
    edgePct: 7,
    riskLevel: "low",
    conviction: "ahead",
    ...over,
  };
}

/** A handicap or over/under outcome — still priced off the probability ladder. */
function probabilityOutcome(
  over: Partial<{ pai: number; edgePct: number; riskLevel: string }> = {},
) {
  return {
    pai: 0.42,
    winChancePct: 42,
    valueCoefficient: 1.19,
    edgePct: 19,
    riskLevel: "moderate",
    tier: "SS",
    ...over,
  };
}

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

describe("badge flags off the API", () => {
  it("reads isHot and isValue as sent", async () => {
    respondWith({ isHot: true, isValue: false });
    const { matches } = await getMatchesData("2030-01-01");
    expect(matches[0].isHot).toBe(true);
    expect(matches[0].isValue).toBe(false);
  });

  it("treats an absent or non-boolean flag as no badge", async () => {
    respondWith({ isValue: "true" });
    const { matches } = await getMatchesData("2030-01-01");
    expect(matches[0].isHot).toBe(false);
    expect(matches[0].isValue).toBe(false);
  });

  it("does not infer VALUE from the odds spread", async () => {
    // 4160 - 2490 = 1670 on the x1000 grid: the retired heuristic fired on
    // every match with prices at all. Only the API's own flag may set the badge.
    respondWith({ markets: { MATCH_ODDS_1X2: { home: 2490, draw: 4160, away: 2590 } } });
    const { matches } = await getMatchesData("2030-01-01");
    expect(matches[0].isValue).toBe(false);
  });

  it("sends isHot=true for the HOT ODDS tab and nothing otherwise", async () => {
    // A fresh Response per call: a body can only be read once.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ matches: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    await getMatchesData("2030-01-01", { isHot: true });
    expect(String(fetchSpy.mock.calls[0][0])).toContain("isHot=true");

    await getMatchesData("2030-01-01");
    expect(String(fetchSpy.mock.calls[1][0])).not.toContain("isHot");
  });
});

describe("normalizeMatchValue", () => {
  it("reads a full value block", async () => {
    respondWith({
      value: {
        MATCH_ODDS_1X2: { home: ratingOutcome(), draw: ratingOutcome(), away: ratingOutcome({ edgePct: -27 }) },
        HANDICAP: { line: "-1.5", home: probabilityOutcome(), away: probabilityOutcome() },
        OVER_UNDER: { line: "2.5", over: probabilityOutcome(), under: probabilityOutcome() },
      },
    });
    const { matches } = await getMatchesData("2030-01-01");
    expect(matches[0].value.MATCH_ODDS_1X2?.away.edgePct).toBe(-27);
    expect(matches[0].value.MATCH_ODDS_1X2?.away.confidencePct).toBe(68);
    expect(matches[0].value.MATCH_ODDS_1X2?.away.conviction).toBe("ahead");
    expect(matches[0].value.HANDICAP?.line).toBe("-1.5");
    expect(matches[0].value.OVER_UNDER?.line).toBe("2.5");
  });

  it("leaves every market null when the API sends no value block", async () => {
    respondWith({});
    const { matches } = await getMatchesData("2030-01-01");
    expect(matches[0].value).toEqual({
      MATCH_ODDS_1X2: null,
      HANDICAP: null,
      OVER_UNDER: null,
    });
  });

  it("drops a closed market rather than inventing one", () => {
    const value = normalizeMatchValue({
      MATCH_ODDS_1X2: null,
      HANDICAP: null,
      OVER_UNDER: null,
    });
    expect(value.MATCH_ODDS_1X2).toBeNull();
  });

  it("drops a partial 1X2 block — one outcome missing means no market", () => {
    const value = normalizeMatchValue({
      MATCH_ODDS_1X2: { home: ratingOutcome(), away: ratingOutcome() },
    });
    expect(value.MATCH_ODDS_1X2).toBeNull();
  });

  // The three tiles are what the row is for; a block that cannot fill them is dropped
  // rather than part-rendered.
  it("drops a 1X2 block whose outcome carries no confidence", () => {
    const { confidencePct: _dropped, ...noConfidence } = ratingOutcome();
    const value = normalizeMatchValue({
      MATCH_ODDS_1X2: { home: noConfidence, draw: ratingOutcome(), away: ratingOutcome() },
    });
    expect(value.MATCH_ODDS_1X2).toBeNull();
  });

  // The 1X2 magnitudes are indicative, so nothing downstream may compute with them. The
  // absent probability is what enforces that — it is not an oversight.
  it("publishes no probability on a 1X2 outcome, whatever the wire carries", () => {
    const value = normalizeMatchValue({
      MATCH_ODDS_1X2: {
        home: { ...ratingOutcome(), pai: 0.61 },
        draw: ratingOutcome(),
        away: ratingOutcome(),
      },
    });
    expect(value.MATCH_ODDS_1X2?.home.pai).toBeNull();
  });

  it("keeps an unknown conviction band from reaching the badge", () => {
    const value = normalizeMatchValue({
      MATCH_ODDS_1X2: {
        home: ratingOutcome({ conviction: "decisive" }),
        draw: ratingOutcome(),
        away: ratingOutcome(),
      },
    });
    expect(value.MATCH_ODDS_1X2?.home.conviction).toBeNull();
    // An unlabelled row still fills its tiles.
    expect(value.MATCH_ODDS_1X2?.home.confidencePct).toBe(68);
  });

  it("drops an over/under outcome with an out-of-range probability", () => {
    const value = normalizeMatchValue({
      OVER_UNDER: { line: "2.5", over: probabilityOutcome({ pai: 0 }), under: probabilityOutcome() },
    });
    expect(value.OVER_UNDER).toBeNull();
  });

  it("drops a handicap block with no line — it could not be matched to a selection", () => {
    const value = normalizeMatchValue({
      HANDICAP: { home: probabilityOutcome(), away: probabilityOutcome() },
    });
    expect(value.HANDICAP).toBeNull();
  });

  it("accepts a numeric line", () => {
    const value = normalizeMatchValue({
      OVER_UNDER: { line: 2.5, over: probabilityOutcome(), under: probabilityOutcome() },
    });
    expect(value.OVER_UNDER?.line).toBe("2.5");
  });
});

describe("resolveOutcomeValue", () => {
  const value: MatchValue = normalizeMatchValue({
    MATCH_ODDS_1X2: {
      home: ratingOutcome({ edgePct: 12, conviction: "clear" }),
      draw: ratingOutcome({ edgePct: 3 }),
      away: ratingOutcome({ edgePct: -27, riskLevel: "high", confidencePct: 32 }),
    },
    HANDICAP: { line: "-1.5", home: probabilityOutcome({ edgePct: 8 }), away: probabilityOutcome({ edgePct: -4 }) },
    OVER_UNDER: { line: "2.5", over: probabilityOutcome({ edgePct: 6 }), under: probabilityOutcome({ edgePct: -2 }) },
  });

  it("picks the 1X2 outcome the user selected", () => {
    expect(resolveOutcomeValue(value, "Away Win")?.edgePct).toBe(-27);
    expect(resolveOutcomeValue(value, "Home Win")?.edgePct).toBe(12);
    expect(resolveOutcomeValue(value, "Draw")?.edgePct).toBe(3);
  });

  it("resolves a team-named 1X2 pick against the match", () => {
    const resolved = resolveOutcomeValue(value, "Lincoln Red Imps FC Win", {
      homeTeam: "Omonia Nicosia",
      awayTeam: "Lincoln Red Imps FC",
    });
    expect(resolved?.edgePct).toBe(-27);
  });

  it("picks the over/under side on the served line", () => {
    expect(resolveOutcomeValue(value, "Over 2.5")?.edgePct).toBe(6);
    expect(resolveOutcomeValue(value, "Under 2.5")?.edgePct).toBe(-2);
  });

  it("returns nothing for a total on a line the API does not carry metrics for", () => {
    expect(resolveOutcomeValue(value, "Over 3.5")).toBeNull();
  });

  it("matches the handicap line regardless of the sign the selection carries", () => {
    expect(
      resolveOutcomeValue(value, "AH Omonia Nicosia -1.5", {
        homeTeam: "Omonia Nicosia",
        awayTeam: "Lincoln Red Imps FC",
      })?.edgePct,
    ).toBe(8);
    expect(
      resolveOutcomeValue(value, "AH Lincoln Red Imps FC +1.5", {
        homeTeam: "Omonia Nicosia",
        awayTeam: "Lincoln Red Imps FC",
      })?.edgePct,
    ).toBe(-4);
  });

  it("returns nothing for a handicap on a different line", () => {
    expect(
      resolveOutcomeValue(value, "AH Omonia Nicosia -2.5", {
        homeTeam: "Omonia Nicosia",
        awayTeam: "Lincoln Red Imps FC",
      }),
    ).toBeNull();
  });

  it("returns nothing when the market is closed", () => {
    const closed = normalizeMatchValue({
      MATCH_ODDS_1X2: null,
      HANDICAP: null,
      OVER_UNDER: null,
    });
    expect(resolveOutcomeValue(closed, "Away Win")).toBeNull();
  });

  it("returns nothing when the selection cannot be attributed to a side", () => {
    expect(resolveOutcomeValue(value, "Some Unknown Club Win")).toBeNull();
    expect(resolveOutcomeValue(value, "")).toBeNull();
    expect(resolveOutcomeValue(undefined, "Away Win")).toBeNull();
  });

  // The Confirm Bet tiles read straight off this: a selection the rating runs against must
  // show a negative edge and high risk, not a softened version of the favourite's row.
  it("carries the whole tile row for the selection, sign included", () => {
    expect(resolveOutcomeValue(value, "Away Win")).toMatchObject({
      confidencePct: 32,
      edgePct: -27,
      riskLevel: "high",
    });
    expect(resolveOutcomeValue(value, "Home Win")?.conviction).toBe("clear");
  });

  it("hands a 1X2 selection no probability, and an over/under one a real one", () => {
    expect(resolveOutcomeValue(value, "Home Win")?.pai).toBeNull();
    expect(resolveOutcomeValue(value, "Over 2.5")?.pai).toBe(0.42);
  });
});

describe("riskLevelForPai", () => {
  it("buckets on the backend's thresholds", () => {
    expect(riskLevelForPai(0.5)).toBe("low");
    expect(riskLevelForPai(0.49)).toBe("moderate");
    expect(riskLevelForPai(0.25)).toBe("moderate");
    expect(riskLevelForPai(0.2499)).toBe("high");
    expect(riskLevelForPai(Number.NaN)).toBe("high");
  });
});

describe("parlayHitProbability", () => {
  it("multiplies independent legs", () => {
    expect(parlayHitProbability([0.5, 0.5, 0.5])).toBeCloseTo(0.125, 10);
  });

  it("is null unless every leg resolved", () => {
    expect(parlayHitProbability([0.5, null, 0.5])).toBeNull();
    expect(parlayHitProbability([])).toBeNull();
    expect(parlayHitProbability([0.5, 0])).toBeNull();
  });

  it("lands far below the retired hardcoded 71% on a long ticket", () => {
    // The 14.71x card the backend rates at ~8% — the point of reading real data.
    const p = parlayHitProbability([0.42, 0.44, 0.45]);
    expect(Math.round((p as number) * 100)).toBeLessThan(15);
  });

  // A 1X2 leg resolves to `pai: null`, so any parlay touching 1X2 has no probability at
  // all. That is the point: multiplying indicative magnitudes would manufacture precision.
  it("refuses a ticket containing a 1X2 leg", () => {
    const legs = normalizeMatchValue({
      MATCH_ODDS_1X2: { home: ratingOutcome(), draw: ratingOutcome(), away: ratingOutcome() },
      OVER_UNDER: { line: "2.5", over: probabilityOutcome(), under: probabilityOutcome() },
    });
    const oneXTwo = resolveOutcomeValue(legs, "Home Win");
    const total = resolveOutcomeValue(legs, "Over 2.5");
    expect(total?.pai).toBe(0.42);
    expect(parlayHitProbability([oneXTwo?.pai ?? null, total?.pai ?? null])).toBeNull();
  });
});

describe("formatEdgePct", () => {
  it("keeps the sign, because the sign is the tile's whole message", () => {
    expect(formatEdgePct(22)).toBe("+22%");
    expect(formatEdgePct(-27)).toBe("-27%");
    expect(formatEdgePct(0)).toBe("0%");
  });
});
