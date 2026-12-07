import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchesData } from "@/lib/api";

/**
 * `strengthScore` and `aiSummary` come straight off the 5D score doc. The Analysis
 * tab used to derive the strength pair from the radar average and print a hardcoded
 * briefing, so both fields have to survive normalisation intact — and degrade to
 * null / "" rather than NaN when the backend has nothing yet.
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

describe("analysis fields", () => {
  it("keeps the fractional strength score instead of the radar average", async () => {
    respondWith({
      radarHome: [61, 61, 61, 61, 61],
      radarAway: [62, 62, 62, 62, 62],
      strengthScore: { home: 63.2, away: 67.6 },
    });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.strengthScore).toEqual({ home: 63.2, away: 67.6 });
  });

  it("drops a malformed strength score so the UI can fall back", async () => {
    respondWith({ strengthScore: { home: 63.2 } });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.strengthScore).toBeNull();
  });

  it("passes the AI summary through, trimmed", async () => {
    respondWith({ aiSummary: "  City press high; Arsenal sit deep.  " });

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.aiSummary).toBe("City press high; Arsenal sit deep.");
  });

  it("reports a missing AI summary as empty, never as mock copy", async () => {
    respondWith({});

    const [match] = (await getMatchesData("2030-01-01")).matches;

    expect(match.aiSummary).toBe("");
  });
});
