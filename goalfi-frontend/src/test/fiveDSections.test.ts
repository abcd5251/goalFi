import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchesData } from "@/lib/api";

/**
 * The Analysis tab's dimension breakdown, as `GET /matches` and `GET /matches/:id` return it.
 *
 * `LIVE` is a verbatim copy of the payload for fixture 1556064 (Mito Hollyhock vs Kawasaki
 * Frontale). It replaces a copy of `/matches/:id/five-d-preview`, which the tab used to call:
 * that endpoint recomputes against the upstream provider on every request and answers 400 as
 * soon as the fixture leaves NS, so the breakdown vanished at kickoff. The snapshot on the
 * match payload is computed pre-match and frozen, and stays put through LIVE / HT / FT.
 *
 * `LEGACY` is the shape the same field had before the rework, still served on every fixture
 * that had already kicked off when it shipped — rescoring only touches matches still to be
 * played, so those documents keep no `key`, no `advantage`, older titles, and raw 0-100
 * values for good. They must render rather than crash or highlight at random.
 */
const LIVE = [
  {
    key: "core_power",
    title: "Core Power",
    weight: 35,
    rows: [
      { key: "attacking_group_health", label: "Attacking Group Health", home: "10.0", away: "10.0", advantage: null },
      { key: "xgd_dominance", label: "xGD Dominance", home: "-0.89", away: "-0.08", advantage: "away" },
      { key: "recent_form", label: "Recent Form", home: "2W 3D", away: "2W 2D 1L", advantage: "home" },
      { key: "h2h_record", label: "H2H Record", home: "0-2-2", away: "2-2-0", advantage: "away" },
    ],
  },
  {
    key: "defense",
    title: "Defense & Physics",
    weight: 25,
    rows: [
      { key: "defensive_lineup_integrity", label: "Defensive Lineup Integrity", home: "10.0", away: "10.0", advantage: null },
      { key: "fatigue", label: "Fatigue / Stamina", home: "Fresh", away: "Fresh", advantage: null },
    ],
  },
  {
    key: "context",
    title: "Context",
    weight: 15,
    rows: [
      { key: "home_away_record", label: "Home / Away Record", home: "5-2-7", away: "5-3-9", advantage: "away" },
      { key: "conditions", label: "Conditions", home: "Clear", away: "Clear", advantage: null },
    ],
  },
  {
    key: "mentality",
    title: "Mentality",
    weight: 15,
    rows: [
      { key: "motivation", label: "Motivation", home: "Regular Season", away: "Regular Season", advantage: null },
      { key: "vibe", label: "Vibe / Dressing Room", home: "Tense", away: "United", advantage: "away" },
    ],
  },
  {
    key: "market",
    title: "Market Odds",
    weight: 10,
    rows: [
      { key: "implied_probability", label: "Implied Probability", home: "28%", away: "47%", advantage: "away" },
    ],
  },
];

const LEGACY = [
  {
    title: "Defense & Physically",
    weight: 25,
    rows: [
      { label: "Defensive Lineup Integrity", home: "100", away: "100" },
      { label: "Fatigue / Physical Reserve", home: "100", away: "100" },
    ],
  },
];

function respondWith(match: Record<string, unknown>) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ matches: [{ id: "1556064", timestamp: 1893456000, ...match }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

async function sectionsFrom(raw: unknown) {
  respondWith({ sections: raw });
  const [match] = (await getMatchesData("2030-01-01")).matches;
  return match.sections;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("analysis sections", () => {
  it("carries weights that sum to 100", async () => {
    const sections = await sectionsFrom(LIVE);
    expect(sections.reduce((sum, s) => sum + s.weight, 0)).toBe(100);
  });

  it("weights Defense at 25, not the 15 the old hard-coded literal claimed", async () => {
    const sections = await sectionsFrom(LIVE);
    expect(sections.find((s) => s.key === "defense")?.weight).toBe(25);
  });

  it("names five dimensions, in the radar's axis order", async () => {
    const sections = await sectionsFrom(LIVE);
    expect(sections.map((s) => s.key)).toEqual([
      "core_power", "defense", "context", "mentality", "market",
    ]);
  });

  /** Rule 1: the strings are display-ready. Reformatting any of them is the bug. */
  it("passes display-ready values through untouched", async () => {
    const sections = await sectionsFrom(LIVE);
    const values = sections.flatMap((s) => s.rows.flatMap((r) => [r.home, r.away]));
    expect(values).toContain("-0.89");
    expect(values).toContain("2W 3D");
    expect(values).toContain("Fresh");
    expect(values).toContain("28%");
    expect(values).toContain("10.0");
  });

  /** Rule 2: the highlight is the scorer's verdict, and null is a real answer. */
  it("keeps the scorer's advantage, including its nulls", async () => {
    const sections = await sectionsFrom(LIVE);
    const rows = Object.fromEntries(
      sections.flatMap((s) => s.rows).map((r) => [r.key, r.advantage]),
    );
    expect(rows.xgd_dominance).toBe("away");
    expect(rows.recent_form).toBe("home");
    expect(rows.conditions).toBeNull();
    expect(rows.attacking_group_health).toBeNull();
  });

  it("never invents an advantage the scorer did not send", async () => {
    const sections = await sectionsFrom([
      {
        key: "defense", title: "Defense & Physics", weight: 25,
        rows: [{ key: "fatigue", label: "Fatigue / Stamina", home: "Fresh", away: "Tired" }],
      },
    ]);
    expect(sections[0].rows[0].advantage).toBeNull();
  });

  it("drops an advantage that is neither side", async () => {
    const sections = await sectionsFrom([
      {
        key: "market", title: "Market Odds", weight: 10,
        rows: [{ key: "implied_probability", label: "Implied Probability", home: "55%", away: "22%", advantage: "draw" }],
      },
    ]);
    expect(sections[0].rows[0].advantage).toBeNull();
  });

  /**
   * Rule 7: implied probability is a two-of-three read — the draw takes the remainder — so
   * 28 + 47 falling short of 100 is the expected result, not a rounding fault to correct.
   */
  it("leaves implied probability short of 100, because the draw takes the rest", async () => {
    const sections = await sectionsFrom(LIVE);
    const row = sections.find((s) => s.key === "market")?.rows[0];
    expect(Number(row?.home.replace("%", "")) + Number(row?.away.replace("%", ""))).toBeLessThan(100);
  });

  /** Rule 5: no snapshot is an empty list, and the tab shows a placeholder rather than zeros. */
  it("reports a missing snapshot as empty", async () => {
    expect(await sectionsFrom([])).toEqual([]);
    expect(await sectionsFrom(undefined)).toEqual([]);
    expect(await sectionsFrom("nope")).toEqual([]);
  });

  it("renders a pre-rework snapshot, unkeyed and unhighlighted", async () => {
    const sections = await sectionsFrom(LEGACY);
    expect(sections).toHaveLength(1);
    expect(sections[0].key).toBeUndefined();
    expect(sections[0].title).toBe("Defense & Physically");
    expect(sections[0].rows.every((r) => r.advantage === null)).toBe(true);
    expect(sections[0].rows.every((r) => r.key === undefined)).toBe(true);
  });

  it("skips a malformed row rather than rendering a blank one", async () => {
    const sections = await sectionsFrom([
      {
        key: "context", title: "Context", weight: 15,
        rows: [
          { key: "conditions", label: "Conditions", home: "Clear", away: "Clear", advantage: null },
          { key: "home_away_record", label: "Home / Away Record", home: 5, away: null },
        ],
      },
    ]);
    expect(sections[0].rows).toHaveLength(1);
    expect(sections[0].rows[0].key).toBe("conditions");
  });
});
