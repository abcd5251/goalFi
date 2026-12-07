import { describe, expect, it, vi } from "vitest";
import { ApiHttpError } from "@/lib/apiHttpError";
import { fireEvent, render, screen } from "@testing-library/react";
import { LineupTab } from "./Match";
import type { Match } from "@/types/domain";
import type {
  MatchLineupPlayer,
  MatchLineupPlayerEvents,
  MatchLineupResponse,
  MatchLineupTeam,
} from "@/lib/api";
import lineupFixture from "./__fixtures__/matchLineup.json";
import liveLineupFixture from "./__fixtures__/matchLineupLive.json";

const match = {
  homeTeam: "Manchester City",
  awayTeam: "Arsenal",
  homelogo: "🔵",
  awayLogo: "🔴",
} as unknown as Match;

const noEvents: MatchLineupPlayerEvents = {
  goals: 0,
  ownGoals: 0,
  yellowCards: 0,
  redCards: 0,
  secondYellowCards: 0,
  missedPenalties: 0,
  subbedInMinute: null,
  subbedOutMinute: null,
};

const player = (p: Partial<MatchLineupPlayer> & Pick<MatchLineupPlayer, "id" | "name">) => ({
  number: 1,
  position: "M",
  positionLabel: "Midfielder",
  grid: null,
  photo: null,
  rating: null,
  age: null,
  heightCm: null,
  club: null,
  events: noEvents,
  ...p,
});

const team = (name: string, p: Partial<MatchLineupTeam> = {}): MatchLineupTeam => ({
  id: name,
  name,
  logo: null,
  formation: null,
  attackDirection: "down",
  ...p,
});

const lineup: MatchLineupResponse = {
  status: "confirmed",
  homeSource: "official",
  awaySource: "official",
  homeTeam: team("Manchester City", { formation: "4-3-3", attackDirection: "down" }),
  awayTeam: team("Arsenal", { formation: "4-2-3-1", attackDirection: "up" }),
  homeFormation: "4-3-3",
  awayFormation: "4-2-3-1",
  homeLineup: [
    player({
      id: "h1",
      name: "P. Foden",
      number: 47,
      position: "F",
      positionLabel: "Attacker",
      grid: "4:1",
      rating: { value: 5.4, tier: "below", source: "match" },
      age: 24,
      heightCm: 171,
      club: { id: "50", name: "Manchester City", logo: null },
    }),
    player({
      id: "h2",
      name: "R. Dias",
      number: 3,
      position: "D",
      positionLabel: "Defender",
      grid: "2:1",
      rating: { value: 7.1, tier: "average", source: "match" },
      age: 27,
    }),
  ],
  awayLineup: [
    player({
      id: "a1",
      name: "B. Saka",
      number: 7,
      position: "F",
      positionLabel: "Attacker",
      grid: "4:1",
      rating: { value: 8.2, tier: "good", source: "match" },
      age: 23,
    }),
  ],
  homeBench: [
    player({
      id: "hb1",
      name: "M. Ortega",
      number: 18,
      position: "G",
      positionLabel: "Goalkeeper",
      rating: { value: 6.0, tier: "below", source: "season" },
    }),
  ],
  awayBench: [
    player({ id: "ab1", name: "L. Trossard", number: 19, position: "F", positionLabel: "Attacker" }),
  ],
  homeCoach: { id: "c1", name: "P. Guardiola", photo: "" },
  awayCoach: { id: "c2", name: "M. Arteta", photo: "" },
  homeSubstitutions: [
    { minute: 62, playerIn: { id: "hb1", name: "M. Ortega" }, playerOut: { id: "h2", name: "R. Dias" } },
  ],
  awaySubstitutions: [],
  homeAbsences: [
    {
      playerId: "hi1",
      name: "K. De Bruyne",
      number: 17,
      photo: null,
      position: "Midfielder",
      type: "injury",
      reason: "Hamstring Injury",
      rating: null,
    },
    {
      playerId: "hi2",
      name: "J. Stones",
      number: 5,
      photo: null,
      position: "Defender",
      type: "suspension",
      reason: "Red Card",
      rating: null,
    },
  ],
  awayAbsences: [],
};

describe("LineupTab", () => {
  it("shows the unavailable banner and empty-state copy when there is no lineup data", () => {
    render(<LineupTab match={match} lineupData={undefined} isLoading={false} />);
    expect(screen.getByText("Lineup not available yet")).toBeInTheDocument();
    expect(screen.getByText("The players are still a mystery")).toBeInTheDocument();
  });

  it("shows the unavailable banner when both lineups are empty", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          status: "probable",
          homeSource: "none",
          awaySource: "none",
          homeTeam: team("Manchester City"),
          awayTeam: team("Arsenal", { attackDirection: "up" }),
          homeLineup: [],
          awayLineup: [],
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Lineup not available yet")).toBeInTheDocument();
  });

  it("renders the confirmed banner, pitch players and formations", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.getByText("Confirmed Lineup")).toBeInTheDocument();
    expect(screen.getAllByText("P. Foden").length).toBeGreaterThan(0);
    expect(screen.getByText("B. Saka")).toBeInTheDocument();
    expect(screen.getByText("4-3-3")).toBeInTheDocument();
    expect(screen.getByText("4-2-3-1")).toBeInTheDocument();
  });

  it("prefers the team formation over the deprecated top-level one", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          homeTeam: { ...lineup.homeTeam, formation: "3-5-2" },
          homeFormation: "4-3-3",
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("3-5-2")).toBeInTheDocument();
    expect(screen.queryByText("4-3-3")).not.toBeInTheDocument();
  });

  it("takes team names and crests from the lineup payload", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          homeTeam: { ...lineup.homeTeam, name: "Man City FC" },
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Man City FC")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show Man City FC lineup" })).toBeInTheDocument();
  });

  it("points each team's arrow along its attackDirection", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.getByLabelText("Attacking down")).toHaveTextContent("↓");
    expect(screen.getByLabelText("Attacking up")).toHaveTextContent("↑");
  });

  it("renders the predicted banner for probable lineups", () => {
    render(
      <LineupTab match={match} lineupData={{ ...lineup, status: "probable" }} isLoading={false} />,
    );
    expect(screen.getByText("Predicted Lineup")).toBeInTheDocument();
    expect(screen.getByText("Predicted — based on last match")).toBeInTheDocument();
    // The pitch still renders — a probable payload carries the previous XI.
    expect(screen.getAllByText("P. Foden").length).toBeGreaterThan(0);
  });

  it("does not caption a confirmed lineup as predicted", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.queryByText("Predicted — based on last match")).not.toBeInTheDocument();
  });

  // The reported bug: after kickoff a stand-in XI was still badged "Predicted".
  // Once the match is under way it is not a prediction, it is missing data.
  it("never says predicted for an unavailable lineup, even though an XI renders", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          status: "unavailable",
          homeSource: "previous_match",
          awaySource: "previous_match",
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Official lineup not published")).toBeInTheDocument();
    expect(screen.getByText("Showing last match XI")).toBeInTheDocument();
    expect(screen.queryByText("Predicted Lineup")).not.toBeInTheDocument();
    expect(screen.queryByText("Predicted — based on last match")).not.toBeInTheDocument();
    // The stand-in XI is still drawn — it is labelled honestly, not hidden.
    expect(screen.getAllByText("P. Foden").length).toBeGreaterThan(0);
  });

  it("marks each stand-in half on the pitch and leaves official halves unmarked", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{ ...lineup, status: "unavailable", awaySource: "previous_match" }}
        isLoading={false}
      />,
    );
    // Home is official, away is a stand-in — one marker, not two.
    expect(screen.getAllByText("Last match")).toHaveLength(1);
  });

  it("labels both halves when neither side is official", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          status: "probable",
          homeSource: "previous_match",
          awaySource: "previous_match",
        }}
        isLoading={false}
      />,
    );
    expect(screen.getAllByText("Last match")).toHaveLength(2);
  });

  it("replaces only the empty half when one side has no XI at all", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          status: "unavailable",
          homeSource: "none",
          homeLineup: [],
          awaySource: "official",
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("No lineup for Manchester City")).toBeInTheDocument();
    // The away half is real and must still render.
    expect(screen.getByText("B. Saka")).toBeInTheDocument();
    expect(screen.queryByText("No lineup for Arsenal")).not.toBeInTheDocument();
  });

  it("notes the bench is a stand-in only for the selected stand-in side", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{ ...lineup, status: "unavailable", homeSource: "previous_match" }}
        isLoading={false}
      />,
    );
    // Home is selected by default and is the stand-in side.
    expect(
      screen.getByText("Bench shown is from Manchester City's last match."),
    ).toBeInTheDocument();

    // Away is official, so switching sides drops the note.
    fireEvent.click(screen.getByRole("button", { name: "Show Arsenal lineup" }));
    expect(
      screen.queryByText("Bench shown is from Arsenal's last match."),
    ).not.toBeInTheDocument();
  });

  it("infers provenance when a payload predates the per-side source fields", () => {
    const legacy = { ...lineup, status: "probable" as const };
    delete (legacy as Partial<MatchLineupResponse>).homeSource;
    delete (legacy as Partial<MatchLineupResponse>).awaySource;

    render(<LineupTab match={match} lineupData={legacy} isLoading={false} />);
    // A non-confirmed status with a populated XI can only be a stand-in.
    expect(screen.getAllByText("Last match")).toHaveLength(2);
    expect(screen.getAllByText("P. Foden").length).toBeGreaterThan(0);
  });

  it("falls back to the cautious banner for an unrecognised status", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{ ...lineup, status: "something_new" as MatchLineupResponse["status"] }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Official lineup not published")).toBeInTheDocument();
    expect(screen.queryByText("Confirmed Lineup")).not.toBeInTheDocument();
  });

  it("shows the performance rating by default and switches stat on tab change", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    // rating.value, one decimal
    expect(screen.getAllByText("5.4").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Age" }));
    expect(screen.getAllByText("24").length).toBeGreaterThan(0);
    expect(screen.queryByText("5.4")).not.toBeInTheDocument();
  });

  it("renders heightCm in metres and the club name", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Height" }));
    expect(screen.getByText("1.71m")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Club" }));
    // Team header also shows the club name, so match the stat pill occurrence.
    expect(screen.getAllByText("Manchester City").length).toBeGreaterThan(1);
  });

  it("has no Market Value tab — the API does not return one", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.queryByRole("button", { name: "Market Value" })).not.toBeInTheDocument();
  });

  it("defaults to the home team panel and toggles to away", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.getByText("P. Guardiola")).toBeInTheDocument();
    // Bench row + the substitution's "in" row.
    expect(screen.getAllByText("M. Ortega")).toHaveLength(2);
    expect(screen.getByText("Injuries & Suspensions")).toBeInTheDocument();
    expect(screen.getByText("K. De Bruyne")).toBeInTheDocument();
    expect(screen.getByText("Substitutions")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show Arsenal lineup" }));
    expect(screen.getByText("M. Arteta")).toBeInTheDocument();
    expect(screen.getByText("L. Trossard")).toBeInTheDocument();
    // Away has no absences or substitutions → both sections hidden.
    expect(screen.queryByText("Injuries & Suspensions")).not.toBeInTheDocument();
    expect(screen.queryByText("Substitutions")).not.toBeInTheDocument();
  });

  it("renders a substitution as an in/out pair with its minute", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    // "M. Ortega" also appears on the bench, "R. Dias" also on the pitch.
    expect(screen.getAllByText("M. Ortega").length).toBe(2);
    expect(screen.getByText("62'")).toBeInTheDocument();
  });

  it("shows the absence reason rather than the bare position", () => {
    render(<LineupTab match={match} lineupData={lineup} isLoading={false} />);
    expect(screen.getByText("Hamstring Injury")).toBeInTheDocument();
    expect(screen.getByText("Red Card")).toBeInTheDocument();
  });

  it("annotates bench players who came on with their minute", () => {
    const bench = player({
      id: "hb2",
      name: "J. Alvarez",
      number: 19,
      position: "F",
      positionLabel: "Attacker",
      events: { ...noEvents, subbedInMinute: 71 },
    });
    render(
      <LineupTab
        match={match}
        lineupData={{ ...lineup, homeBench: [bench] }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Attacker · on 71'")).toBeInTheDocument();
  });

  it("falls back to the raw position code when positionLabel is absent", () => {
    render(
      <LineupTab
        match={match}
        lineupData={{
          ...lineup,
          homeBench: [player({ id: "hb3", name: "S. Ederson", number: 31, position: "G", positionLabel: null })],
        }}
        isLoading={false}
      />,
    );
    expect(screen.getByText("G")).toBeInTheDocument();
  });

  it("renders a real captured payload without crashing", () => {
    const data = lineupFixture as MatchLineupResponse;
    render(<LineupTab match={match} lineupData={data} isLoading={false} />);
    expect(screen.getByText("Confirmed Lineup")).toBeInTheDocument();
    // Team identity and formation come from the payload, not the match summary.
    expect(screen.getByText(data.homeTeam.name)).toBeInTheDocument();
    // Both teams line up 4-2-3-1 in this fixture, so match either header.
    expect(screen.getAllByText(data.homeTeam.formation!).length).toBeGreaterThan(0);
    expect(screen.getByText(data.homeCoach!.name)).toBeInTheDocument();
    // Every starter is on the pitch.
    for (const p of data.homeLineup) {
      expect(screen.getAllByText(p.name).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("Injuries & Suspensions")).toBeInTheDocument();
  });

  it("renders a real captured payload with goals, cards and missed penalties", () => {
    const data = liveLineupFixture as MatchLineupResponse;
    render(<LineupTab match={match} lineupData={data} isLoading={false} />);
    expect(screen.getByText(data.homeTeam.name)).toBeInTheDocument();
    // Sanity-check the badge titles that the events shape drives.
    const scorer = [...data.homeLineup, ...data.homeBench!, ...data.awayLineup, ...data.awayBench!]
      .find((p) => p.events!.goals > 0);
    expect(scorer).toBeDefined();
    expect(screen.getAllByTitle(/^(Goal|\d+ goals)$/).length).toBeGreaterThan(0);
  });
});

describe("LineupTab — players the provider lists without an id", () => {
  const withNullIds = (): MatchLineupResponse => ({
    ...lineup,
    homeLineup: [
      player({ id: "h1", name: "A. Bodart", number: 16, position: "G", grid: "1:1" }),
      // API-Football sometimes lists a player with no id: two such rows must not collide on a key.
      { ...player({ id: "x", name: "L. N'Diaye", number: 8, grid: "3:2" }), id: null, photo: null },
      { ...player({ id: "x", name: "J. Mwanga", number: 6, grid: "3:3" }), id: null, photo: null },
    ],
    homeBench: [{ ...player({ id: "x", name: "Bench NoId", number: 30 }), id: null }],
    homeSubstitutions: [
      { minute: 70, playerIn: { id: null, name: "Bench NoId" }, playerOut: { id: null, name: "L. N'Diaye" } },
    ],
  });

  it("renders every null-id player without duplicate-key warnings", () => {
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => {
      errors.push(a.map(String).join(" "));
    });
    render(<LineupTab match={match} lineupData={withNullIds()} isLoading={false} />);
    spy.mockRestore();
    expect(screen.getAllByText("L. N'Diaye").length).toBeGreaterThan(0);
    expect(screen.getAllByText("J. Mwanga").length).toBeGreaterThan(0);
    expect(errors.filter((e) => /same key|unique "key"/i.test(e))).toEqual([]);
  });
});

describe("LineupTab — formation labels", () => {
  it("shows each team's own formation (Le Havre 3-4-2-1, PSG 4-3-3)", () => {
    const data: MatchLineupResponse = {
      ...lineup,
      homeTeam: team("Le Havre", { formation: "3-4-2-1", attackDirection: "down" }),
      awayTeam: team("Paris Saint Germain", { formation: "4-3-3", attackDirection: "up" }),
      homeFormation: "3-4-2-1",
      awayFormation: "4-3-3",
    };
    render(<LineupTab match={match} lineupData={data} isLoading={false} />);
    const home = screen.getByText("Le Havre", { selector: "span.truncate" }).parentElement!.parentElement!;
    const away = screen.getByText("Paris Saint Germain", { selector: "span.truncate" }).parentElement!.parentElement!;
    expect(home.textContent).toContain("3-4-2-1");
    expect(home.textContent).not.toContain("4-3-3");
    expect(away.textContent).toContain("4-3-3");
  });
});

describe("LineupTab — load failure", () => {
  it("offers a retry on a 503 instead of the 'still a mystery' empty state", () => {
    const onRetry = vi.fn();
    render(<LineupTab match={match} lineupData={undefined} isLoading={false} error={new ApiHttpError(503, "down", "/matches/1/lineup")} onRetry={onRetry} />);
    expect(screen.queryByText(/still a mystery/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("keeps the empty state when there is simply no lineup", () => {
    render(<LineupTab match={match} lineupData={undefined} isLoading={false} />);
    expect(screen.getByText(/still a mystery/i)).toBeTruthy();
  });
});
