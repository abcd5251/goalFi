import { describe, expect, it } from "vitest";
import type { ProfileBetsResponse, ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import { groupPositionsByMatch, hasSingleInMarket, positionMarket } from "@/lib/matchPositions";
import { normalizeRiskEngineBets } from "@/lib/profileBets";

const single = (over: Partial<ProfileSingleBet>): ProfileSingleBet => ({
  ticketId: "1",
  match: "A vs B",
  matchId: "9",
  selection: "Draw",
  odds: 3700,
  stake: 50_000_000n,
  potentialPayout: 185_000_000n,
  status: "active",
  ...over,
});

const parlay = (over: Partial<ProfileParlayBet>): ProfileParlayBet => ({
  ticketId: "p1",
  match: "",
  legs: 2,
  odds: 3000,
  stake: 10_000_000n,
  potentialPayout: 30_000_000n,
  status: "active",
  matchIds: ["9", "10"],
  ...over,
});

const bets = (singles: ProfileSingleBet[], parlays: ProfileParlayBet[]): ProfileBetsResponse => ({
  active: { singles, parlays },
  finished: { singles: [], parlays: [] },
});

describe("positionMarket", () => {
  it("trusts the wire marketType, as a key or as the vault enum value", () => {
    expect(positionMarket("Draw", "MATCH_ODDS_1X2")).toBe("1X2");
    expect(positionMarket("Over 2.5", "1")).toBe("Over/Under");
    expect(positionMarket("AH Arsenal -1", "HANDICAP")).toBe("Handicap");
  });

  it("falls back to the pick's text when the engine sends no marketType", () => {
    expect(positionMarket("Over 2.5")).toBe("Over/Under");
    expect(positionMarket("Draw")).toBe("1X2");
    expect(positionMarket("AH Arsenal -1.5", undefined, { homeTeam: "City", awayTeam: "Arsenal" })).toBe("Handicap");
  });
});

describe("groupPositionsByMatch", () => {
  it("indexes singles by match and ignores settled bets", () => {
    const grouped = groupPositionsByMatch({
      ...bets([single({ matchId: "9" }), single({ ticketId: "2", matchId: "11" })], []),
      finished: { singles: [single({ ticketId: "3", matchId: "9" })], parlays: [] },
    });
    expect(grouped.get("9")?.singles.map((b) => b.ticketId)).toEqual(["1"]);
    expect(grouped.get("11")?.singles).toHaveLength(1);
  });

  it("gives a parlay a position on each of its matches, carrying that leg's pick", () => {
    const grouped = groupPositionsByMatch(
      bets([], [
        parlay({
          legDetails: [
            { matchId: "9", match: "A vs B", selection: "Over 2.5", odds: 1750 },
            { matchId: "10", match: "C vs D", selection: "Draw", odds: 3400 },
          ],
        }),
      ]),
    );
    expect(grouped.get("9")?.parlays[0]).toMatchObject({ selection: "Over 2.5", odds: 1750 });
    expect(grouped.get("10")?.parlays[0]).toMatchObject({ selection: "Draw", odds: 3400 });
  });

  it("still counts a parlay that predates recorded picks", () => {
    const grouped = groupPositionsByMatch(bets([], [parlay({})]));
    expect(grouped.get("9")?.parlays).toHaveLength(1);
    expect(grouped.get("10")?.parlays[0].selection).toBe("");
  });
});

describe("hasSingleInMarket", () => {
  it("is true only for the market the single sits in", () => {
    const positions = groupPositionsByMatch(bets([single({ marketType: "MATCH_ODDS_1X2" })], [])).get("9");
    expect(hasSingleInMarket(positions, "1X2")).toBe(true);
    expect(hasSingleInMarket(positions, "Over/Under")).toBe(false);
    expect(hasSingleInMarket(undefined, "1X2")).toBe(false);
  });

  it("does not count a parlay leg as a single in that market", () => {
    const positions = groupPositionsByMatch(
      bets([], [parlay({ legDetails: [{ matchId: "9", match: "A vs B", selection: "Draw", odds: 3400 }, { matchId: "10", match: "C vs D", selection: "Draw", odds: 3400 }] })]),
    ).get("9");
    expect(hasSingleInMarket(positions, "1X2")).toBe(false);
  });
});

describe("normalizeRiskEngineBets carries the match a single is on", () => {
  it("reads matchId and marketType off the wire", () => {
    const normalized = normalizeRiskEngineBets({
      active: { singles: [{ ticketId: 1, matchId: 9, marketType: "OVER_UNDER", odds: 2320, amount: 150_000_000, selection: "Over 2.5", match: "A vs B" }], parlays: [] },
      finished: { singles: [], parlays: [] },
    } as never);
    expect(normalized.active.singles[0]).toMatchObject({ matchId: "9", marketType: "OVER_UNDER" });
  });

  it("falls back to matchIds[0] when the engine has no matchId", () => {
    const normalized = normalizeRiskEngineBets({
      active: { singles: [{ ticketId: 1, matchIds: [12], odds: 2000, amount: 1_000_000, selection: "Draw" }], parlays: [] },
      finished: { singles: [], parlays: [] },
    } as never);
    expect(normalized.active.singles[0].matchId).toBe("12");
  });
});

describe("groupPositionsByMatch finished", () => {
  it("groups settled tickets only when asked, leaving the open view untouched", () => {
    const data: ProfileBetsResponse = {
      active: { singles: [single({ ticketId: "a" })], parlays: [] },
      finished: {
        singles: [single({ ticketId: "w", status: "won" })],
        parlays: [parlay({ ticketId: "pl", status: "lost", matchIds: ["9"] })],
      },
    };
    expect(groupPositionsByMatch(data).get("9")?.singles.map((b) => b.ticketId)).toEqual(["a"]);
    const settled = groupPositionsByMatch(data, "finished").get("9");
    expect(settled?.singles.map((b) => b.ticketId)).toEqual(["w"]);
    expect(settled?.parlays.map((p) => p.ticket.ticketId)).toEqual(["pl"]);
  });
});
