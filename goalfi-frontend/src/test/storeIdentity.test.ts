import { beforeEach, describe, expect, it } from "vitest";
import type { Match } from "@/types/domain";
import { useAppStore } from "@/store/useAppStore";

/**
 * The matches poll runs every 30s and the portfolio poll every 15s, both usually
 * re-reporting an identical payload. Neither may hand out fresh object identities for
 * unchanged data, or every memoised list item re-renders on the tick.
 */
const makeMatch = (id: string, overrides: Partial<Match> = {}): Match =>
  ({
    id,
    homeTeam: "Croatia",
    awayTeam: "Ghana",
    league: "World Cup",
    kickoffUtc: 1782594000,
    earliestKickoff: 1782593940,
    isLive: false,
    homeScore: 0,
    awayScore: 0,
    odds: { home: 2780, draw: 3100, away: 2400 },
    handicapOdds: [{ home: 1900, away: 1950, line: "-0.5" }],
    ...overrides,
  }) as Match;

describe("setMatches", () => {
  beforeEach(() => {
    useAppStore.setState({ matches: [] });
  });

  it("keeps the stored array when the payload is unchanged", () => {
    useAppStore.getState().setMatches([makeMatch("1"), makeMatch("2")]);
    const stored = useAppStore.getState().matches;

    useAppStore.getState().setMatches([makeMatch("1"), makeMatch("2")]);

    expect(useAppStore.getState().matches).toBe(stored);
  });

  it("reuses unchanged match objects and replaces only the changed one", () => {
    useAppStore.getState().setMatches([makeMatch("1"), makeMatch("2")]);
    const [firstBefore, secondBefore] = useAppStore.getState().matches;

    useAppStore.getState().setMatches([makeMatch("1"), makeMatch("2", { homeScore: 1 })]);
    const after = useAppStore.getState().matches;

    expect(after[0]).toBe(firstBefore);
    expect(after[1]).not.toBe(secondBefore);
    expect(after[1].homeScore).toBe(1);
  });

  it("detects a nested odds move", () => {
    useAppStore.getState().setMatches([makeMatch("1")]);
    const before = useAppStore.getState().matches[0];

    useAppStore
      .getState()
      .setMatches([makeMatch("1", { odds: { home: 2830, draw: 3100, away: 2400 } })]);

    expect(useAppStore.getState().matches[0]).not.toBe(before);
    expect(useAppStore.getState().matches[0].odds?.home).toBe(2830);
  });

  it("emits a new array when the same matches arrive reordered", () => {
    useAppStore.getState().setMatches([makeMatch("1"), makeMatch("2")]);
    const [firstBefore] = useAppStore.getState().matches;

    useAppStore.getState().setMatches([makeMatch("2"), makeMatch("1")]);
    const after = useAppStore.getState().matches;

    expect(after[1]).toBe(firstBefore);
    expect(after.map((m) => m.id)).toEqual(["2", "1"]);
  });

  it("does not notify subscribers for an unchanged payload", () => {
    let notifications = 0;
    const unsubscribe = useAppStore.subscribe(() => {
      notifications += 1;
    });

    useAppStore.getState().setMatches([makeMatch("1")]);
    useAppStore.getState().setMatches([makeMatch("1")]);
    unsubscribe();

    expect(notifications).toBe(1);
  });
});

describe("setPortfolioValues", () => {
  it("does not notify subscribers when all three values are unchanged", () => {
    useAppStore.getState().setPortfolioValues(12.5, 3, -1);

    let notifications = 0;
    const unsubscribe = useAppStore.subscribe(() => {
      notifications += 1;
    });

    useAppStore.getState().setPortfolioValues(12.5, 3, -1);
    expect(notifications).toBe(0);

    useAppStore.getState().setPortfolioValues(12.5, 3, -2);
    unsubscribe();

    expect(notifications).toBe(1);
    expect(useAppStore.getState().markToMarketPnl).toBe(-2);
  });
});

describe("usdcBalanceLoaded", () => {
  it("is false until a balance read is reported, then true", () => {
    useAppStore.getState().setPortfolioValues(0, 0, 0, false);
    expect(useAppStore.getState().usdcBalanceLoaded).toBe(false);

    useAppStore.getState().setPortfolioValues(19672.52, 0, 0);
    expect(useAppStore.getState().usdcBalanceLoaded).toBe(true);
  });

  it("flipping the flag alone notifies subscribers", () => {
    useAppStore.getState().setPortfolioValues(5, 1, 0);
    let notifications = 0;
    const unsubscribe = useAppStore.subscribe(() => {
      notifications += 1;
    });
    useAppStore.getState().setPortfolioValues(5, 1, 0, false);
    unsubscribe();
    expect(notifications).toBe(1);
  });
});

describe("stake drawer on a market that already holds a single", () => {
  it("opens parlay-only when asked and resets on close", () => {
    useAppStore.getState().openDrawer("A vs B", "Home Win", 1620, "1", undefined, { singleBlocked: true });
    expect(useAppStore.getState().drawerSingleBlocked).toBe(true);

    useAppStore.getState().closeDrawer();
    expect(useAppStore.getState().drawerSingleBlocked).toBe(false);

    useAppStore.getState().openDrawer("A vs B", "Home Win", 1620, "1");
    expect(useAppStore.getState().drawerSingleBlocked).toBe(false);
    useAppStore.getState().closeDrawer();
  });
});
