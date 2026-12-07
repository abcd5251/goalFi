import { describe, expect, it } from "vitest";
import type {
  MatchLineupAbsence,
  MatchLineupPlayer,
  MatchLineupResponse,
  MatchLineupTeam,
  MatchTimelineResponse,
  LineupSubstitution,
} from "@/lib/api";
import lineupFixture from "@/pages/__fixtures__/matchLineup.json";
import liveLineupFixture from "@/pages/__fixtures__/matchLineupLive.json";
import timelineFixture from "@/pages/__fixtures__/matchTimeline.json";

// These fixtures are verbatim captures of
//   GET /api/v1/matches/{matchId}/lineup
//   GET /api/v1/matches/{matchId}/timeline
// from dev.goalfi.io. The assertions below re-derive the documented schema from
// them, so re-capturing a fixture after a backend change fails loudly here
// rather than silently rendering blanks in the Lineup tab.

const RATING_TIERS = ["poor", "below", "average", "good"];
const RATING_SOURCES = ["match", "season"];
const TIMELINE_TYPES = ["goal", "card", "subst", "var", "other"];
const SIDES = ["home", "away"];

const isNullableString = (v: unknown) => v === null || typeof v === "string";
const isNullableNumber = (v: unknown) => v === null || typeof v === "number";

function expectKeys(obj: object, expected: string[]) {
  expect(Object.keys(obj).sort()).toEqual([...expected].sort());
}

function expectRating(rating: MatchLineupPlayer["rating"]) {
  if (rating == null) return;
  expectKeys(rating, ["value", "tier", "source"]);
  expect(typeof rating.value).toBe("number");
  expect(RATING_TIERS).toContain(rating.tier);
  expect(RATING_SOURCES).toContain(rating.source);
}

function expectPlayer(player: MatchLineupPlayer) {
  expectKeys(player, [
    "id",
    "name",
    "number",
    "position",
    "positionLabel",
    "grid",
    "photo",
    "rating",
    "age",
    "heightCm",
    "club",
    "events",
  ]);
  expect(typeof player.id).toBe("string");
  expect(typeof player.name).toBe("string");
  expect(isNullableNumber(player.number)).toBe(true);
  expect(isNullableString(player.position)).toBe(true);
  expect(isNullableString(player.positionLabel)).toBe(true);
  expect(isNullableString(player.photo)).toBe(true);
  expect(isNullableNumber(player.age)).toBe(true);
  expect(isNullableNumber(player.heightCm)).toBe(true);
  expectRating(player.rating);

  expect(isNullableString(player.grid)).toBe(true);
  if (player.grid) expect(player.grid.split(":")).toHaveLength(2);

  if (player.club != null) {
    expectKeys(player.club, ["id", "name", "logo"]);
    expect(typeof player.club.name).toBe("string");
    expect(isNullableString(player.club.logo)).toBe(true);
  }

  const events = player.events!;
  expectKeys(events, [
    "goals",
    "ownGoals",
    "yellowCards",
    "redCards",
    "secondYellowCards",
    "missedPenalties",
    "subbedInMinute",
    "subbedOutMinute",
  ]);
  for (const counter of [
    events.goals,
    events.ownGoals,
    events.yellowCards,
    events.redCards,
    events.secondYellowCards,
    events.missedPenalties,
  ]) {
    expect(Number.isInteger(counter)).toBe(true);
  }
  expect(isNullableNumber(events.subbedInMinute)).toBe(true);
  expect(isNullableNumber(events.subbedOutMinute)).toBe(true);
}

function expectTeam(team: MatchLineupTeam) {
  expectKeys(team, ["id", "name", "logo", "formation", "attackDirection"]);
  expect(isNullableString(team.id)).toBe(true);
  expect(typeof team.name).toBe("string");
  expect(isNullableString(team.logo)).toBe(true);
  expect(isNullableString(team.formation)).toBe(true);
  expect(["up", "down"]).toContain(team.attackDirection);
}

function expectSubstitution(sub: LineupSubstitution) {
  expectKeys(sub, ["minute", "playerIn", "playerOut"]);
  expect(isNullableNumber(sub.minute)).toBe(true);
  for (const p of [sub.playerIn, sub.playerOut]) {
    expectKeys(p, ["id", "name"]);
    expect(isNullableString(p.id)).toBe(true);
    expect(typeof p.name).toBe("string");
  }
}

function expectAbsence(absence: MatchLineupAbsence) {
  expectKeys(absence, [
    "playerId",
    "name",
    "number",
    "photo",
    "position",
    "type",
    "reason",
    "rating",
  ]);
  expect(isNullableString(absence.playerId)).toBe(true);
  expect(typeof absence.name).toBe("string");
  expect(isNullableNumber(absence.number)).toBe(true);
  expect(isNullableString(absence.photo)).toBe(true);
  expect(isNullableString(absence.position)).toBe(true);
  expect(["injury", "suspension"]).toContain(absence.type);
  expect(isNullableString(absence.reason)).toBe(true);
  expectRating(absence.rating);
}

export function expectValidLineupResponse(data: MatchLineupResponse) {
  expectKeys(data, [
    "status",
    "homeSource",
    "awaySource",
    "homeTeam",
    "awayTeam",
    "homeFormation",
    "awayFormation",
    "homeLineup",
    "awayLineup",
    "homeBench",
    "awayBench",
    "homeCoach",
    "awayCoach",
    "homeSubstitutions",
    "awaySubstitutions",
    "homeAbsences",
    "awayAbsences",
  ]);
  expect(["confirmed", "probable", "unavailable"]).toContain(data.status);
  for (const side of ["home", "away"] as const) {
    expect(["official", "previous_match", "none"]).toContain(data[`${side}Source`]);
  }
  // `status` is derived from the two sources: it is `confirmed` exactly when
  // both sides are this fixture's official XI. If that ever drifts, the banner
  // would contradict the pitch it sits above.
  expect(data.status === "confirmed").toBe(
    data.homeSource === "official" && data.awaySource === "official",
  );

  for (const side of ["home", "away"] as const) {
    const team = data[`${side}Team`];
    expectTeam(team);
    const source = data[`${side}Source`];

    // A side with no XI must actually be empty, and vice versa — the pitch
    // switches to a per-half placeholder on exactly this signal.
    expect((data[`${side}Lineup`]?.length ?? 0) === 0).toBe(source === "none");

    // The original bug: a previous-match stand-in XI carrying THIS match's
    // goals, cards and sub arrows, plus this match's ratings, on players who
    // may never have taken the pitch. Both must be suppressed for such a side.
    if (source === "previous_match") {
      for (const bucket of ["Lineup", "Bench"] as const) {
        for (const player of data[`${side}${bucket}`] ?? []) {
          expect(player.rating?.source).not.toBe("match");
          const events = player.events;
          if (events == null) continue;
          expect(events.goals).toBe(0);
          expect(events.ownGoals).toBe(0);
          expect(events.yellowCards).toBe(0);
          expect(events.redCards).toBe(0);
          expect(events.secondYellowCards).toBe(0);
          expect(events.missedPenalties).toBe(0);
          expect(events.subbedInMinute).toBeNull();
          expect(events.subbedOutMinute).toBeNull();
        }
      }
    }
    // The deprecated top-level formation must stay in step with the team one,
    // otherwise preferring `team.formation` in the UI would be a regression.
    expect(data[`${side}Formation`]).toBe(team.formation);

    for (const bucket of ["Lineup", "Bench"] as const) {
      const players = data[`${side}${bucket}`]!;
      expect(Array.isArray(players)).toBe(true);
      players.forEach(expectPlayer);
    }

    const coach = data[`${side}Coach`];
    if (coach != null) {
      expectKeys(coach, ["id", "name", "photo"]);
      expect(typeof coach.name).toBe("string");
    }

    data[`${side}Substitutions`]!.forEach(expectSubstitution);
    data[`${side}Absences`]!.forEach(expectAbsence);
  }
}

export function expectValidTimelineResponse(data: MatchTimelineResponse) {
  expectKeys(data, ["events"]);
  const ids = new Set<string>();
  for (const event of data.events) {
    expectKeys(event, ["id", "min", "icon", "text", "side", "type"]);
    for (const field of [event.id, event.min, event.icon, event.text]) {
      expect(typeof field).toBe("string");
      expect(field.length).toBeGreaterThan(0);
    }
    expect(SIDES).toContain(event.side);
    expect(TIMELINE_TYPES).toContain(event.type);
    // Events are rendered with `id` as the React key, so it must be unique.
    expect(ids.has(event.id)).toBe(false);
    ids.add(event.id);
  }
}

// Opt-in contract check against the real backend. The fixture tests above run
// everywhere; this one needs network, so it is skipped unless asked for:
//   LIVE_API=https://dev.goalfi.io/matches/api/v1 npx vitest run matchLineupSchema
const LIVE_API = process.env.LIVE_API;

describe.skipIf(!LIVE_API)("live contract", () => {
  const get = async <T,>(path: string): Promise<T> => {
    const response = await fetch(`${LIVE_API}${path}`);
    expect(response.ok, `${path} → HTTP ${response.status}`).toBe(true);
    return response.json() as Promise<T>;
  };

  it(
    "serves both endpoints in the documented shape for recent fixtures",
    async () => {
      const today = new Date();
      const dates = [0, 1, 2].map((back) =>
        new Date(today.getTime() - back * 86_400_000).toISOString().slice(0, 10),
      );

      const matchIds: string[] = [];
      for (const date of dates) {
        const { matches } = await get<{ matches: { id: string }[] }>(
          `/matches?date=${date}&timezone=UTC`,
        );
        matchIds.push(...matches.map((m) => String(m.id)));
      }
      expect(matchIds.length, "no fixtures found to check").toBeGreaterThan(0);

      for (const matchId of matchIds.slice(0, 12)) {
        expectValidLineupResponse(await get<MatchLineupResponse>(`/matches/${matchId}/lineup`));
        expectValidTimelineResponse(await get<MatchTimelineResponse>(`/matches/${matchId}/timeline`));
      }
    },
    120_000,
  );
});

describe("GET /matches/{matchId}/lineup", () => {
  it("matches the documented schema (confirmed lineup with absences and ratings)", () => {
    expectValidLineupResponse(lineupFixture as MatchLineupResponse);
  });

  it("matches the documented schema (lineup with goals, cards and missed penalties)", () => {
    expectValidLineupResponse(liveLineupFixture as MatchLineupResponse);
  });

  it("exercises every field the Lineup tab reads", () => {
    const data = lineupFixture as MatchLineupResponse;
    const players = [...data.homeLineup, ...data.homeBench!, ...data.awayLineup, ...data.awayBench!];
    // Guard against a fixture that would pass the schema check while covering
    // none of the optional fields the UI renders.
    expect(players.some((p) => p.rating != null)).toBe(true);
    expect(players.some((p) => p.age != null)).toBe(true);
    expect(players.some((p) => p.heightCm != null)).toBe(true);
    expect(players.some((p) => p.club != null)).toBe(true);
    expect(players.some((p) => p.grid != null)).toBe(true);
    expect(players.some((p) => p.events!.subbedInMinute != null)).toBe(true);
    expect(players.some((p) => p.events!.subbedOutMinute != null)).toBe(true);
    expect(data.homeSubstitutions!.length).toBeGreaterThan(0);
    expect(data.homeAbsences!.some((a) => a.type === "injury")).toBe(true);
    expect(data.homeAbsences!.some((a) => a.type === "suspension")).toBe(true);
  });

  it("puts eleven gridded players on the pitch and the rest on the bench", () => {
    const data = lineupFixture as MatchLineupResponse;
    expect(data.homeLineup).toHaveLength(11);
    expect(data.awayLineup).toHaveLength(11);
    expect(data.homeLineup.every((p) => p.grid != null)).toBe(true);
    expect(data.homeBench!.every((p) => p.grid == null)).toBe(true);
  });

  it("has the two teams attacking in opposite directions", () => {
    const data = lineupFixture as MatchLineupResponse;
    expect(data.homeTeam.attackDirection).not.toBe(data.awayTeam.attackDirection);
  });
});

describe("the schema guard itself", () => {
  // A validator that never fails is worthless — prove it rejects the kinds of
  // drift that would actually break the Lineup tab.
  const mutate = (fn: (data: MatchLineupResponse) => void) => {
    const clone = structuredClone(lineupFixture) as MatchLineupResponse;
    fn(clone);
    return () => expectValidLineupResponse(clone);
  };

  it("rejects a rating that went back to a bare number", () => {
    expect(mutate((d) => {
      (d.homeLineup[0] as { rating: unknown }).rating = 6.6;
    })).toThrow();
  });

  it("rejects a renamed or dropped field", () => {
    expect(mutate((d) => {
      delete (d.homeLineup[0] as Partial<MatchLineupPlayer>).positionLabel;
    })).toThrow();
    expect(mutate((d) => {
      (d as { homeAbsences?: unknown; homeInjuries?: unknown }).homeInjuries = d.homeAbsences;
      delete (d as { homeAbsences?: unknown }).homeAbsences;
    })).toThrow();
  });

  it("rejects an unknown enum value", () => {
    expect(mutate((d) => {
      (d.homeTeam as { attackDirection: string }).attackDirection = "left";
    })).toThrow();
    expect(mutate((d) => {
      (d.homeAbsences![0] as { type: string }).type = "rested";
    })).toThrow();
  });

  it("rejects substitutions that reverted to a player list", () => {
    expect(mutate((d) => {
      (d as { homeSubstitutions: unknown }).homeSubstitutions = d.homeBench;
    })).toThrow();
  });

  it("rejects events losing their counter shape", () => {
    expect(mutate((d) => {
      (d.homeLineup[0].events as unknown as { yellowCards: boolean }).yellowCards = true;
    })).toThrow();
  });

  it("rejects the deprecated formation drifting from the team one", () => {
    expect(mutate((d) => {
      d.homeFormation = "3-5-2";
    })).toThrow();
  });
});

describe("GET /matches/{matchId}/timeline", () => {
  it("matches the documented schema", () => {
    expectValidTimelineResponse(timelineFixture as MatchTimelineResponse);
  });

  it("covers the event types the Events card renders", () => {
    const types = new Set((timelineFixture as MatchTimelineResponse).events.map((e) => e.type));
    expect(types).toContain("goal");
    expect(types).toContain("card");
    expect(types).toContain("subst");
  });
});
