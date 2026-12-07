import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MatchOverview,
  resolveMatchPhase,
  StadiumInfoCard,
  FormCard,
  HeadToHeadCard,
  StandingsCard,
  TopStatsCard,
  PlayerRatingsCard,
  EventsCard,
  HighlightCard,
  NextMatchCard,
  OfficialPostCard,
  MatchDataCard,
  adaptMomentum,
  hasMomentumSignal,
  adaptRatings,
  adaptHighlight,
  eventMinuteOrder,
} from "./MatchOverview";
import type { Match, MatchFixtureStatus } from "@/types/domain";
import type {
  MatchPollResponse,
  MatchAIRecommendResponse,
  MatchOfficialPost,
  MatchStadiumInfo,
  MatchTeamForm,
  MatchHeadToHead,
  MatchStandingRow,
  MatchTopStat,
  MatchMomentum,
  MatchOverviewEvent,
  MatchPlayerRating,
  MatchHighlight,
  MatchNextFixture,
} from "@/lib/api";

// A grab-bag of well-typed sample data reused across the card tests. It used to
// be a single MatchOverviewResponse; that aggregate endpoint is gone, so the
// shape is now assembled from the granular per-resource types.
interface OverviewFixture {
  officialPost: MatchOfficialPost;
  stadium: MatchStadiumInfo;
  homeForm: MatchTeamForm;
  awayForm: MatchTeamForm;
  headToHead: MatchHeadToHead;
  standings: MatchStandingRow[];
  topStats: MatchTopStat[];
  momentum: MatchMomentum;
  events: MatchOverviewEvent[];
  playerRatings: { home: MatchPlayerRating[]; away: MatchPlayerRating[] };
  highlight: MatchHighlight;
  nextMatches: MatchNextFixture[];
}

const status = (short: string, elapsed: number | null = null): MatchFixtureStatus => ({
  long: short,
  short,
  elapsed,
  extra: null,
});

const makeMatch = (short: string, elapsed: number | null = null): Match =>
  ({
    id: "m1",
    homeTeam: "Manchester City",
    awayTeam: "Arsenal",
    homelogo: "🔵",
    awayLogo: "🔴",
    homeScore: 3,
    awayScore: 2,
    isLive: short === "2H",
    kickoffUtc: Math.floor(Date.now() / 1000) + 3600,
    status: status(short, elapsed),
    radarHome: [80, 80, 80, 80, 80],
    radarAway: [70, 70, 70, 70, 70],
  }) as unknown as Match;

const overview: OverviewFixture = {
  officialPost: { title: "Can the Champions be Stopped?", postedAgo: "2h ago", image: "https://x/i.png" },
  stadium: {
    name: "Azteca Stadium",
    city: "City of Mexico, Mexico",
    capacity: 110000,
    surface: "Grass",
    referee: "Drew Fischer",
    weatherIcon: "🌤️",
    weatherTemp: "25ºC/67ºF",
  },
  homeForm: {
    team: "Manchester City",
    logo: "🔵",
    results: [
      { result: "L", homeGoals: 0, awayGoals: 1, wasHome: true, opponentName: "Spurs" },
      { result: "D", homeGoals: 3, awayGoals: 3, wasHome: false },
      { result: "W", homeGoals: 3, awayGoals: 1, wasHome: true },
    ],
  },
  awayForm: {
    team: "Arsenal",
    logo: "🔴",
    results: [{ result: "D", homeGoals: 1, awayGoals: 1, wasHome: true }],
  },
  headToHead: {
    homeWins: 46,
    draws: 21,
    awayWins: 34,
    lastMeeting: {
      competition: "Premier League",
      date: "June 18 - 2026",
      homeTeam: "Manchester City",
      awayTeam: "Arsenal",
      homeScore: 2,
      awayScore: 1,
    },
  },
  standings: [
    {
      team: "Manchester City",
      competition: "Premier League",
      ranking: 2,
      played: 18,
      won: 7,
      drawn: 4,
      lost: 3,
      goalsFor: 22,
      goalsAgainst: 10,
      goalDiff: 12,
      points: 44,
    },
    {
      team: "Arsenal",
      competition: "Premier League",
      ranking: 6,
      played: 18,
      won: 4,
      drawn: 6,
      lost: 5,
      goalsFor: 14,
      goalsAgainst: 8,
      goalDiff: 6,
      points: 32,
    },
  ],
  topStats: [
    { label: "Ball Possession", home: "45%", away: "40%", homeValue: 45, awayValue: 40, kind: "possession" },
    { label: "Total Shots", home: "5", away: "3" },
    { label: "Fouls", home: "2", away: "4", kind: "cards", homeYellow: 2, awayYellow: 1, awayRed: 1 },
  ],
  momentum: {
    points: [
      { minute: 5, value: 0.6 },
      { minute: 30, value: -0.4 },
      { minute: 70, value: 0.9 },
    ],
    halfTimeMinute: 45,
    fullTimeMinute: 90,
    goals: [{ minute: 12, side: "home" }],
  },
  events: [
    { minute: "12'", side: "home", type: "goal", primary: "P. Foden", secondary: "1 - 0" },
    { minute: "35'", side: "away", type: "sub", primary: "M. Grealish", secondary: "P. Foden" },
    { minute: "67'", side: "home", type: "yellow", primary: "Rodri" },
  ],
  playerRatings: {
    home: [
      { name: "P. Foden", position: "Midfielder", rating: 5.4 },
      { name: "G. Donnarumma", position: "Goalkeeper", rating: 7.9 },
    ],
    away: [{ name: "B. Saka", position: "Forward", rating: 8.4, mvp: true }],
  },
  highlight: { title: "UCL Quarter-Final Extended Highlights", postedAgo: "2h ago" },
  nextMatches: [
    {
      competition: "Premier League",
      homeTeam: "Manchester City",
      awayTeam: "New Castle Utd.",
      date: "17/05",
      time: "12:30",
      timezone: "UTC",
    },
  ],
};

const poll: MatchPollResponse = {
  matchId: "m1",
  totalVotes: 570,
  counts: { home: 300, draw: 100, away: 170 },
  percentages: { home: 54, draw: 18, away: 28 },
  closesAt: "",
  isClosed: false,
  resultsRevealed: false,
  yourVote: "draw",
};

const ai: MatchAIRecommendResponse = {
  matchId: "m1",
  selectionLabel: "Manchester City Win",
  rationale: "The model's most likely result, and the market's favourite too.",
  conviction: "clear",
  odds: 1820,
  bettingClosed: false,
};

function renderOverview(match: Match, aiOverride: Partial<MatchAIRecommendResponse> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(["matchBriefing", "m1"], {
    matchId: "m1", status: "ready", headline: overview.officialPost!.title,
    excerpt: overview.officialPost!.body ?? null, body: null,
    imageUrl: overview.officialPost!.image ?? null, generatedAt: null,
  });
  qc.setQueryData(["matchInfo", "m1"], {
    matchId: "m1",
    stadium: { name: overview.stadium!.name, city: "City of Mexico", country: "Mexico", capacity: 110000, surface: "Grass" },
    referee: { name: "Drew Fischer", country: null }, weather: { main: "Clear", tempC: 25 },
  });
  qc.setQueryData(["matchForm", "m1"], {
    matchId: "m1",
    home: [{ fixtureId: 1, date: null, venue: "home", teamScore: 0, opponentScore: 1, result: "L", opponent: { id: null, name: "Spurs", logo: "⚪" } }],
    away: [{ fixtureId: 2, date: null, venue: "home", teamScore: 1, opponentScore: 1, result: "D", opponent: { id: null, name: "Chelsea", logo: "🔵" } }],
  });
  qc.setQueryData(["matchH2h", "m1"], {
    matchId: "m1", h2h: { totalMeetings: 101, homeTeamWins: 46, draws: 21, awayTeamWins: 34,
      lastMeeting: { date: "2026-06-18", league: "Premier League", homeTeam: "Manchester City", awayTeam: "Arsenal", homeLogo: "🔵", awayLogo: "🔴", homeScore: 2, awayScore: 1 } },
  });
  qc.setQueryData(["matchStandings", "m1"], {
    matchId: "m1",
    home: { leagueName: "Premier League", leagueLogo: "🔵", group: null, rank: 2, played: 18, win: 7, draw: 4, lose: 3, goalsFor: 22, goalsAgainst: 10, goalsDiff: 12, points: 44 },
    away: { leagueName: "Premier League", leagueLogo: "🔴", group: null, rank: 6, played: 18, win: 4, draw: 6, lose: 5, goalsFor: 14, goalsAgainst: 8, goalsDiff: 6, points: 32 },
  });
  qc.setQueryData(["matchStats", "m1"], {
    matchId: "m1", lastSyncedAt: null, stats: {
      ballPossession: { home: 45, away: 40 }, expectedGoals: { home: 1.4, away: 2.1 }, totalShots: { home: 5, away: 3 },
      shotsOnTarget: null, shotsInsideBox: null, corners: null, fouls: { home: 2, away: 4 },
      yellowCards: { home: 2, away: 1 }, redCards: { home: 0, away: 1 },
    },
  });
  qc.setQueryData(["matchTimeline", "m1"], {
    events: [{ id: "e1", min: "12'", icon: "⚽", text: "P. Foden", side: "home", type: "goal" }],
  });
  qc.setQueryData(["matchNextMatch", "m1"], {
    matchId: "m1", away: null, home: { fixtureId: 2, date: "2026-05-17T15:00:00Z", league: { id: 39, name: "Premier League", logo: "" },
      homeTeam: { id: 42, name: "New Castle Utd.", logo: "⚫" }, awayTeam: { id: 50, name: "Manchester City", logo: "🔵" } },
  });
  qc.setQueryData(["matchMomentum", "m1"], {
    matchId: "m1", momentum: {
      points: [{ minute: 5, value: 18 }, { minute: 30, value: -12 }, { minute: 70, value: 27 }],
      goals: [{ minute: 12, side: "home" }], maxMinute: 90, isLive: false, isFinal: true, lastSyncedAt: null,
    },
  });
  qc.setQueryData(["matchRatings", "m1"], {
    matchId: "m1", ratings: {
      home: [{ playerId: 1, name: "P. Foden", photo: "", position: "Midfielder", rating: 5.4, mvp: false }],
      away: [{ playerId: 2, name: "B. Saka", photo: "", position: "Forward", rating: 8.4, mvp: true }],
      isFinal: true, lastSyncedAt: null,
    },
  });
  qc.setQueryData(["matchHighlight", "m1"], {
    matchId: "m1", highlight: { title: "UCL Quarter-Final Extended Highlights", postedAgo: "2h ago" },
  });
  qc.setQueryData(["matchPoll", "m1"], poll);
  qc.setQueryData(["matchAIRecommend", "m1"], { ...ai, ...aiOverride });
  return render(
    <QueryClientProvider client={qc}>
      <MatchOverview match={match} />
    </QueryClientProvider>,
  );
}

describe("resolveMatchPhase", () => {
  it("classifies scheduled / live / finished matches", () => {
    expect(resolveMatchPhase(makeMatch("NS"))).toBe("prematch");
    expect(resolveMatchPhase(makeMatch("2H", 67))).toBe("live");
    expect(resolveMatchPhase(makeMatch("FT", 90))).toBe("postmatch");
  });
});

describe("MatchOverview section cards", () => {
  it("StadiumInfoCard renders venue facts", () => {
    render(<StadiumInfoCard stadium={overview.stadium!} />);
    expect(screen.getByText("Stadium & Match Info")).toBeInTheDocument();
    expect(screen.getByText("Azteca Stadium")).toBeInTheDocument();
    expect(screen.getByText("110,000")).toBeInTheDocument();
    expect(screen.getByText("Drew Fischer")).toBeInTheDocument();
  });

  it("FormCard shows both teams and results", () => {
    render(<FormCard home={overview.homeForm!} away={overview.awayForm!} />);
    expect(screen.getByText("Manchester City")).toBeInTheDocument();
    expect(screen.getByText("Arsenal")).toBeInTheDocument();
    expect(screen.getByText("0 - 1")).toBeInTheDocument();
  });

  it("HeadToHeadCard shows win/draw counts and last meeting", () => {
    render(<HeadToHeadCard h2h={overview.headToHead!} homeLogo="🔵" awayLogo="🔴" />);
    expect(screen.getByText("46")).toBeInTheDocument();
    expect(screen.getByText("21")).toBeInTheDocument();
    expect(screen.getByText("34")).toBeInTheDocument();
    expect(screen.getByText("Last Meeting")).toBeInTheDocument();
  });

  it("StandingsCard renders the table with GD formatting and points", () => {
    render(<StandingsCard standings={overview.standings!} />);
    expect(screen.getAllByText("MP").length).toBe(2);
    expect(screen.getByText("+12")).toBeInTheDocument();
    expect(screen.getByText("44")).toBeInTheDocument();
    expect(screen.getByText("32")).toBeInTheDocument();
  });

  it("TopStatsCard renders stat labels and values", () => {
    render(<TopStatsCard stats={overview.topStats!} homeLogo="🔵" awayLogo="🔴" />);
    expect(screen.getByText("Ball Possession")).toBeInTheDocument();
    expect(screen.getByText("Total Shots")).toBeInTheDocument();
    expect(screen.getByText("Fouls")).toBeInTheDocument();
  });

  it("PlayerRatingsCard renders ratings and MVP badge", () => {
    render(<PlayerRatingsCard ratings={overview.playerRatings!} />);
    expect(screen.getByText("Players Ratings")).toBeInTheDocument();
    expect(screen.getByText("8.4")).toBeInTheDocument();
    expect(screen.getByText("MVP")).toBeInTheDocument();
  });

  it("EventsCard renders events and kick-off divider", () => {
    render(<EventsCard events={overview.events!} finished />);
    expect(screen.getByText("Events")).toBeInTheDocument();
    expect(screen.getByText("Kick Off")).toBeInTheDocument();
    expect(screen.getAllByText("P. Foden").length).toBeGreaterThan(0);
  });

  /**
   * The API sends one ascending list; direction is the renderer's job, and it
   * differs by phase (Figma 2221:6065). These pin both directions because the
   * previous layout left the newest event stranded in the middle of the card.
   */
  const chronology: MatchOverviewEvent[] = [
    { minute: "12'", side: "home", type: "goal", primary: "Early goal" },
    { minute: "45+2", side: "away", type: "goal", primary: "Stoppage goal" },
    { minute: "45'", side: "home", type: "yellow", primary: "First-half card" },
    { minute: "67'", side: "away", type: "goal", primary: "Second-half goal" },
    { minute: "90+5", side: "home", type: "goal", primary: "Winner" },
  ];

  const renderedOrder = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("span"))
      .map((el) => el.textContent ?? "")
      .filter((text) => chronology.some((e) => e.primary === text));

  it("EventsCard puts the newest event on top while the match is live", () => {
    const { container } = render(<EventsCard events={chronology} finished={false} />);
    expect(renderedOrder(container)).toEqual([
      "Winner",
      "Second-half goal",
      "Stoppage goal",
      "First-half card",
      "Early goal",
    ]);
    // Live cards close on Kick Off and never claim a full-time result.
    expect(screen.getByText("Kick Off")).toBeInTheDocument();
    expect(screen.queryByText(/^FT /)).not.toBeInTheDocument();
  });

  it("EventsCard reads top to bottom once the match is finished", () => {
    const { container } = render(
      <EventsCard events={chronology} finished finalScore="3-2" />,
    );
    expect(renderedOrder(container)).toEqual([
      "Early goal",
      "First-half card",
      "Stoppage goal",
      "Second-half goal",
      "Winner",
    ]);
    expect(screen.getByText("FT 3-2")).toBeInTheDocument();
  });

  // The feed stamps shootout kicks "120+N'", which used to file them under
  // extra time and add them to the match score of a 0-0 draw.
  const shootoutEvents: MatchOverviewEvent[] = [
    { minute: "39'", side: "home", type: "yellow", primary: "Yellow card — B. Jordao (CSKA Sofia)" },
    { minute: "120+1'", side: "away", type: "goal", primary: "Penalty goal — J. Mouaddib (Qarabag)" },
    { minute: "120+2'", side: "home", type: "missed-pen", primary: "Missed penalty — J. Gbamin (CSKA Sofia)" },
    { minute: "120+3'", side: "away", type: "goal", primary: "Penalty goal — R. Cephas (Qarabag)" },
  ];

  it("EventsCard puts a shootout after extra time with its own tally", () => {
    const { container } = render(
      <EventsCard events={shootoutEvents} finished shootout finalScore="0-0" />,
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("Penalties")).toBeGreaterThan(text.indexOf("B. Jordao"));
    expect(text.indexOf("Penalties")).toBeLessThan(text.indexOf("J. Mouaddib"));
    expect(screen.queryByText("Extra time")).not.toBeInTheDocument();
    expect(screen.getByText("0 - 2")).toBeInTheDocument();
    expect(screen.getByText("FT 0-0 (0-2 pens)")).toBeInTheDocument();
    expect(screen.queryByText("J. Mouaddib (P)")).not.toBeInTheDocument();
  });

  it("EventsCard keeps the newest shootout kick on top while it is live", () => {
    const { container } = render(<EventsCard events={shootoutEvents} finished={false} shootout />);
    const text = container.textContent ?? "";
    expect(text.indexOf("R. Cephas")).toBeLessThan(text.indexOf("J. Gbamin"));
    expect(text.indexOf("J. Gbamin")).toBeLessThan(text.indexOf("J. Mouaddib"));
    expect(text.indexOf("Penalties")).toBeLessThan(text.indexOf("B. Jordao"));
    expect(text.indexOf("Kick Off")).toBeGreaterThan(text.indexOf("B. Jordao"));
  });

  // Real timeline prose, as /matches/:id/timeline sends it (Uzbekistan 3-1 Iran).
  const feed: MatchOverviewEvent[] = [
    { minute: "10'", side: "home", type: "goal", primary: "Goal — E. Shomurodov (Uzbekistan)" },
    { minute: "49'", side: "away", type: "own-goal", primary: "Own goal — J. Urozov (Iran)" },
    { minute: "58'", side: "home", type: "goal", primary: "Penalty goal — E. Shomurodov (Uzbekistan)" },
    { minute: "89'", side: "home", type: "sub", primary: "E. Shomurodov ⇢ K. Norchaev (Uzbekistan)" },
    { minute: "90+4'", side: "home", type: "goal", primary: "Goal — K. Norchaev (Uzbekistan) · assist: M. Makhamadzhonov" },
  ];

  it("EventsCard shows the player, the running score and the substitution pair", () => {
    render(<EventsCard events={feed} finished finalScore="3-1" secondHalfAddedTime={7} />);
    // Scorer at 10', then the player going off at 89'.
    expect(screen.getAllByText("E. Shomurodov")).toHaveLength(2);
    expect(screen.getByText("J. Urozov (OG)")).toBeInTheDocument();
    expect(screen.getByText("E. Shomurodov (P)")).toBeInTheDocument();
    expect(screen.getByText("1 - 0")).toBeInTheDocument();
    expect(screen.getByText("1 - 1")).toBeInTheDocument();
    expect(screen.getByText("3 - 1")).toBeInTheDocument();
    // Who came on, then who went off; team suffix and assist are dropped.
    expect(screen.getAllByText("K. Norchaev")).toHaveLength(2); // on at 89', scores at 90+4'
    expect(screen.queryByText(/Uzbekistan|assist/)).not.toBeInTheDocument();
  });

  it("EventsCard draws stoppage time as a pill behind an added-time divider", () => {
    render(<EventsCard events={feed} finished finalScore="3-1" secondHalfAddedTime={7} />);
    expect(screen.getByText("90’")).toBeInTheDocument();
    expect(screen.getByText("+4")).toBeInTheDocument();
    expect(screen.getByText("+7’ added")).toBeInTheDocument();
    expect(screen.getByText("Half time")).toBeInTheDocument();
    expect(screen.getByText("FT 3-1")).toBeInTheDocument();
  });

  it("EventsCard does not invent an added-time figure the feed never sent", () => {
    render(<EventsCard events={feed} finished={false} />);
    expect(screen.getByText("Added time")).toBeInTheDocument();
  });

  it("eventMinuteOrder sorts stoppage time after its own minute", () => {
    expect(eventMinuteOrder("45'")).toBeLessThan(eventMinuteOrder("45+2"));
    expect(eventMinuteOrder("45+2")).toBeLessThan(eventMinuteOrder("46'"));
  });

  it("HighlightCard renders title and label", () => {
    render(<HighlightCard highlight={overview.highlight!} />);
    expect(screen.getByText("Highlights")).toBeInTheDocument();
    expect(screen.getByText("UCL Quarter-Final Extended Highlights")).toBeInTheDocument();
  });

  it("NextMatchCard renders fixture", () => {
    render(<NextMatchCard fixtures={overview.nextMatches!} />);
    expect(screen.getByText("Next Match")).toBeInTheDocument();
    expect(screen.getByText("New Castle Utd.")).toBeInTheDocument();
    expect(screen.getByText("17/05")).toBeInTheDocument();
  });

  it("OfficialPostCard renders the AI GoalFi Official post", () => {
    render(<OfficialPostCard post={overview.officialPost!} />);
    expect(screen.getByText("AI GoalFi Official")).toBeInTheDocument();
    expect(screen.getByText("Can the Champions be Stopped?")).toBeInTheDocument();
  });

  it("MatchDataCard shows a LIVE label only when live", () => {
    const { rerender } = render(
      <MatchDataCard momentum={overview.momentum} stats={overview.topStats} live homeLogo="🔵" awayLogo="🔴" />,
    );
    expect(screen.getByText("Match Momentum")).toBeInTheDocument();
    expect(screen.getByText("Top Stats")).toBeInTheDocument();
    expect(screen.getByText(/LIVE/)).toBeInTheDocument();
    rerender(
      <MatchDataCard momentum={overview.momentum} stats={overview.topStats} live={false} homeLogo="🔵" awayLogo="🔴" />,
    );
    expect(screen.queryByText(/LIVE/)).not.toBeInTheDocument();
  });
});

describe("MatchOverview composition by phase", () => {
  it("prematch shows the poll and prematch sections but no live-only sections", () => {
    renderOverview(makeMatch("NS"));
    expect(screen.getByText("Who will win?")).toBeInTheDocument();
    expect(screen.getByText("AI GoalFi Official")).toBeInTheDocument();
    expect(screen.getByText("Stadium & Match Info")).toBeInTheDocument();
    expect(screen.getByText("AI recommends")).toBeInTheDocument();
    expect(screen.queryByText("Top Stats")).not.toBeInTheDocument();
    expect(screen.queryByText("Players Ratings")).not.toBeInTheDocument();
  });

  it("live shows match data with momentum and events, no highlights/ratings", () => {
    renderOverview(makeMatch("2H", 67));
    expect(screen.getByText("Top Stats")).toBeInTheDocument();
    expect(screen.getByText("Match Momentum")).toBeInTheDocument();
    expect(screen.getByText("Events")).toBeInTheDocument();
    expect(screen.getByText("Who will win?")).toBeInTheDocument();
    // Ratings and highlights are post-match only.
    expect(screen.queryByText("Highlights")).not.toBeInTheDocument();
    expect(screen.queryByText("Players Ratings")).not.toBeInTheDocument();
    // Live poll shows the cast vote, not the AI recommendation.
    expect(screen.queryByText("AI recommends")).not.toBeInTheDocument();
  });

  it("postmatch shows momentum, ratings, highlights and next match", () => {
    renderOverview(makeMatch("FT", 90));
    expect(screen.getByText("Next Match")).toBeInTheDocument();
    expect(screen.getByText("Top Stats")).toBeInTheDocument();
    expect(screen.getByText("Match Momentum")).toBeInTheDocument();
    expect(screen.getByText("Players Ratings")).toBeInTheDocument();
    expect(screen.getByText("Highlights")).toBeInTheDocument();
  });
});

/**
 * `/ai-recommend` publishes three states the panel has to tell apart, and the one that used
 * to be wrong is the middle one: betting open with no live quote for this market. The card
 * was gated on `odds != null`, so the selection and the reasoning vanished with the price.
 * They are the model's read and stand on their own; the price and the CTA do not.
 */
describe("AI recommends panel", () => {
  it("shows the price and a live CTA when the market is open and quoted", () => {
    renderOverview(makeMatch("NS"));
    expect(screen.getByText("Manchester City Win")).toBeInTheDocument();
    expect(screen.getByText("1.82")).toBeInTheDocument();
    expect(screen.getByText("Bet →")).toBeInTheDocument();
  });

  it("badges the conviction band in place of the withdrawn mode badge", () => {
    renderOverview(makeMatch("NS"), { conviction: "level" });
    expect(screen.getByText("Level")).toBeInTheDocument();
    expect(screen.queryByText("Predicted")).not.toBeInTheDocument();
  });

  it("renders the pick and its rationale without a price when the market is unquoted", () => {
    renderOverview(makeMatch("NS"), { odds: null });
    expect(screen.getByText("Manchester City Win")).toBeInTheDocument();
    expect(
      screen.getByText("The model's most likely result, and the market's favourite too."),
    ).toBeInTheDocument();
    // No price borrowed from anywhere, and nothing to press.
    expect(screen.queryByText("1.82")).not.toBeInTheDocument();
    expect(screen.queryByText("Bet →")).not.toBeInTheDocument();
    expect(screen.queryByText("Closed")).not.toBeInTheDocument();
  });

  it("keeps a closed fixture's indicative price but offers no bet", () => {
    renderOverview(makeMatch("NS"), { bettingClosed: true });
    expect(screen.getByText("1.82")).toBeInTheDocument();
    expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.queryByText("Bet →")).not.toBeInTheDocument();
  });

  it("drops the panel entirely when there is no pick", () => {
    renderOverview(makeMatch("NS"), { selectionLabel: null, rationale: null, conviction: null, odds: null });
    expect(screen.queryByText("AI recommends")).not.toBeInTheDocument();
  });
});

describe("adaptMomentum", () => {
  it("normalises raw values into [-1, 1] against the series peak", () => {
    const result = adaptMomentum({
      matchId: "m1",
      momentum: {
        points: [{ minute: 5, value: 20 }, { minute: 30, value: -40 }, { minute: 70, value: 10 }],
        goals: [{ minute: 12, side: "home" }], maxMinute: 92, isLive: false, isFinal: true, lastSyncedAt: null,
      },
    });
    expect(result?.fullTimeMinute).toBe(92);
    expect(result?.points.map((p) => p.value)).toEqual([0.5, -1, 0.25]);
    expect(result?.goals).toEqual([{ minute: 12, side: "home" }]);
  });

  it("returns undefined when momentum is null or empty", () => {
    expect(adaptMomentum({ matchId: "m1", momentum: null })).toBeUndefined();
    expect(adaptMomentum({ matchId: "m1", momentum: { points: [], goals: [], maxMinute: 90, isLive: false, isFinal: false, lastSyncedAt: null } })).toBeUndefined();
    expect(adaptMomentum(undefined)).toBeUndefined();
  });

  it("does not divide by zero when every value is zero", () => {
    const result = adaptMomentum({
      matchId: "m1",
      momentum: { points: [{ minute: 1, value: 0 }, { minute: 2, value: 0 }], goals: [], maxMinute: 90, isLive: true, isFinal: false, lastSyncedAt: null },
    });
    expect(result?.points.every((p) => p.value === 0)).toBe(true);
  });
});

describe("adaptRatings", () => {
  it("maps home/away entries to player ratings and preserves MVP", () => {
    const result = adaptRatings({
      matchId: "m1",
      ratings: {
        home: [{ playerId: 1, name: "P. Foden", photo: "p.png", position: "Midfielder", rating: 5.4, mvp: false }],
        away: [{ playerId: 2, name: "B. Saka", photo: "s.png", position: "Forward", rating: 8.4, mvp: true }],
        isFinal: true, lastSyncedAt: null,
      },
    });
    expect(result?.home[0]).toEqual({ name: "P. Foden", position: "Midfielder", rating: 5.4, photo: "p.png", mvp: false });
    expect(result?.away[0].mvp).toBe(true);
  });

  it("returns undefined when ratings are null or both sides empty", () => {
    expect(adaptRatings({ matchId: "m1", ratings: null })).toBeUndefined();
    expect(adaptRatings({ matchId: "m1", ratings: { home: [], away: [], isFinal: false, lastSyncedAt: null } })).toBeUndefined();
  });
});

describe("adaptHighlight", () => {
  it("returns the highlight only when it carries a title", () => {
    expect(adaptHighlight({ matchId: "m1", highlight: { title: "Extended Highlights", postedAgo: "2h ago" } }))
      .toEqual({ title: "Extended Highlights", thumbnail: undefined, videoUrl: undefined, postedAgo: "2h ago" });
    expect(adaptHighlight({ matchId: "m1", highlight: null })).toBeUndefined();
    expect(adaptHighlight({ matchId: "m1", highlight: {} })).toBeUndefined();
  });
});

describe("matches with no momentum data", () => {
  it("counts null, empty and all-zero series as no signal", () => {
    expect(hasMomentumSignal(undefined)).toBe(false);
    expect(hasMomentumSignal({ points: [], goals: [] } as never)).toBe(false);
    expect(hasMomentumSignal({ points: [{ minute: 1, value: 0 }, { minute: 2, value: 0 }], goals: [{ minute: 7, side: "away" }] } as never)).toBe(false);
    expect(hasMomentumSignal({ points: [{ minute: 1, value: 0.4 }], goals: [] } as never)).toBe(true);
  });

  it("says there is no data instead of drawing a flat line", () => {
    render(
      <MatchDataCard
        momentum={{ points: [{ minute: 1, value: 0 }, { minute: 90, value: 0 }], goals: [{ minute: 7, side: "away" }] } as never}
        stats={[]}
        live={false}
      />,
    );
    expect(screen.getByText("No data to show for this match.")).toBeTruthy();
    expect(screen.queryByText("Match Momentum")).toBeNull();
  });

  it("still shows top stats when only the momentum is missing", () => {
    render(<MatchDataCard momentum={undefined} stats={[{ label: "Shots", home: 3, away: 5 }] as never} live={false} />);
    expect(screen.queryByText("No data to show for this match.")).toBeNull();
  });
});
