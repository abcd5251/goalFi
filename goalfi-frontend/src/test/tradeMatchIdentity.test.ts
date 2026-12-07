import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useTradeMatches } from "@/hooks/useTradeMatches";
import type * as ApiModule from "@/lib/api";
import type { Match } from "@/types/domain";

/**
 * The Singles list renders one memoised card per match, and the list refreshes every 30s.
 * A poll that hands back freshly-parsed objects for an unchanged payload would replace
 * every `match` prop identity and re-render all ~100 cards for nothing, so the hook has to
 * hand back the objects (and the array) it already returned whenever nothing moved.
 */

const getMatchesData = vi.fn();

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getMatchesData: (date: string) => getMatchesData(date),
}));

// Fixed so rebuilding a fixture cannot flip the timestamp across a second boundary.
const KICKOFF_UTC = Math.floor(Date.now() / 1000) + 3 * 60 * 60;

const buildMatch = (id: string, homeOdds = 1_500): Match => ({
  id,
  homeTeam: `Home ${id}`,
  awayTeam: `Away ${id}`,
  homeTeamId: `h-${id}`,
  awayTeamId: `a-${id}`,
  homelogo: "",
  awayLogo: "",
  league: "Premier League",
  leagueId: "39",
  leagueBadge: "",
  kickoff: "20:00",
  kickoffUtc: KICKOFF_UTC,
  isLive: false,
  status: { long: "Not Started", short: "NS", elapsed: null, extra: null },
  homeScore: 0,
  awayScore: 0,
  odds: { home: homeOdds, draw: 3_400, away: 5_200 },
  handicapOdds: [],
  overUnderOdds: [],
  correctScoreOdds: [],
  isFavorited: false,
  isHot: false,
  isValue: false,
  value: { MATCH_ODDS_1X2: null, HANDICAP: null, OVER_UNDER: null },
  yellowCards: { home: 0, away: 0 },
  redCards: { home: 0, away: 0 },
  possession: null,
  shots: null,
  shotsOnTarget: null,
  radarHome: [],
  radarAway: [],
  specSheet: [],
  sections: [],
});

beforeEach(() => {
  getMatchesData.mockReset();
  getMatchesData.mockImplementation(async () => ({ matches: [buildMatch("m1"), buildMatch("m2")] }));
});

describe("useTradeMatches referential stability", () => {
  it("keeps the array and every match object when a poll returns the same payload", async () => {
    const { result } = renderHook(() => useTradeMatches());
    await waitFor(() => expect(result.current.matches).toHaveLength(2));

    const first = result.current.matches;
    await act(async () => {
      await result.current.refetch(true);
    });

    expect(result.current.matches).toBe(first);
  });

  it("replaces only the matches whose payload actually changed", async () => {
    const { result } = renderHook(() => useTradeMatches());
    await waitFor(() => expect(result.current.matches).toHaveLength(2));
    const first = result.current.matches;

    getMatchesData.mockImplementation(async () => ({ matches: [buildMatch("m1", 1_900), buildMatch("m2")] }));
    await act(async () => {
      await result.current.refetch(true);
    });

    expect(result.current.matches).not.toBe(first);
    expect(result.current.matches[0]).not.toBe(first[0]);
    expect(result.current.matches[0].odds?.home).toBe(1_900);
    expect(result.current.matches[1]).toBe(first[1]);
  });
});

describe("useTradeMatches failure handling", () => {
  it("keeps the list on screen when a background refresh fails", async () => {
    const { result } = renderHook(() => useTradeMatches());
    await waitFor(() => expect(result.current.matches).toHaveLength(2));
    const first = result.current.matches;

    getMatchesData.mockImplementation(async () => {
      throw new Error("503");
    });
    await act(async () => {
      await result.current.refetch(true);
    });

    expect(result.current.matches).toBe(first);
    expect(result.current.error).toBeNull();
  });

  it("still reports the error when the first load fails", async () => {
    getMatchesData.mockImplementation(async () => {
      throw new Error("503");
    });
    const { result } = renderHook(() => useTradeMatches());
    await waitFor(() => expect(result.current.error).toBe("503"));
    expect(result.current.matches).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("clears the error once a later refresh succeeds", async () => {
    getMatchesData.mockImplementationOnce(async () => {
      throw new Error("503");
    });
    getMatchesData.mockImplementationOnce(async () => {
      throw new Error("503");
    });
    const { result } = renderHook(() => useTradeMatches());
    await waitFor(() => expect(result.current.error).toBe("503"));

    await act(async () => {
      await result.current.refetch(true);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.matches).toHaveLength(2);
  });

  it("ignores a slow response that was superseded by a newer request", async () => {
    let releaseStale: (v: { matches: Match[] }) => void = () => {};
    getMatchesData.mockImplementationOnce(() => new Promise((r) => { releaseStale = r; }));
    getMatchesData.mockImplementationOnce(async () => ({ matches: [] })); // tomorrow's slate of the slow request
    const { result } = renderHook(() => useTradeMatches());

    getMatchesData.mockImplementation(async () => ({ matches: [buildMatch("fresh")] }));
    await act(async () => {
      await result.current.refetch(true);
    });
    expect(result.current.matches.map((m) => m.id)).toEqual(["fresh"]);

    await act(async () => {
      releaseStale({ matches: [buildMatch("stale")] });
    });
    expect(result.current.matches.map((m) => m.id)).toEqual(["fresh"]);
  });
});
