import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Match } from "@/types/domain";
import type { ProfileSingleBet } from "@/lib/api";
import { Market1X2 } from "@/components/markets/Market1X2";
import { MarketOddsButton } from "@/components/markets/MarketOddsButton";
import { SettlementRuleTooltip } from "@/components/SettlementRuleNotice";
import { BetSubmitted, ParlaySubmitted } from "@/components/BetPlacedScreens";
import MatchPositionsSection, { SectionDivider } from "@/components/match/MatchPositionsSection";
import { TradeMatchCard } from "@/pages/Trade";
import { useAppStore } from "@/store/useAppStore";

// Design review, Oct 29 (Figma 3562:3700): the 1x2 selected state, the REG TIME tooltip,
// My Bets, the Available Markets divider, and the match links on Bet Placed / Trade.

const match = {
  id: "77",
  homeTeam: "Parma",
  awayTeam: "Udinese",
  homeTeamId: "1",
  awayTeamId: "2",
  homelogo: "",
  awayLogo: "",
  league: "Serie A",
  leagueId: "135",
  leagueBadge: "",
  kickoff: "",
  kickoffUtc: Math.floor(Date.now() / 1000) + 3 * 3600,
  isLive: false,
  status: { short: "NS", long: "Not Started", elapsed: null },
  homeScore: 0,
  awayScore: 0,
  odds: { home: 2870, draw: 3080, away: 2820 },
  handicapOdds: [],
  overUnderOdds: [],
  correctScoreOdds: [],
} as unknown as Match;

/** Painted green only when the class list carries the bare token, not an `active:` variant. */
const isPaintedGreen = (el: HTMLElement) => el.classList.contains("bg-[#00E676]");

describe("1x2 market selected state", () => {
  it("shows no option as selected on its own: Draw looks like Home Win and Away Win", () => {
    render(<Market1X2 match={match} variant="detail" onPick={() => {}} />);
    for (const name of [/home win/i, /draw/i, /away win/i]) {
      expect(isPaintedGreen(screen.getByRole("button", { name }))).toBe(false);
    }
  });

  it("still marks the option the parlay shelf selected (regression)", () => {
    render(
      <Market1X2
        match={match}
        variant="detail"
        onPick={() => {}}
        pickState={(label) => (label === "Draw" ? "selected" : "normal")}
      />,
    );
    expect(isPaintedGreen(screen.getByRole("button", { name: /draw/i }))).toBe(true);
    expect(isPaintedGreen(screen.getByRole("button", { name: /home win/i }))).toBe(false);
  });

  it("turns green while pressed, like the selected state", () => {
    render(<MarketOddsButton label="Draw" odds={3080} onClick={() => {}} />);
    const button = screen.getByRole("button", { name: /draw/i });
    expect(button.className).toContain("active:bg-[#00E676]");
    expect(button.querySelector("span")?.className).toContain("group-active:text-[#071019]");
  });

  it("still reports the pick on tap (regression)", () => {
    const onPick = vi.fn();
    render(<Market1X2 match={match} variant="detail" onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /draw/i }));
    expect(onPick).toHaveBeenCalledWith("Draw", 3080);
  });
});

describe("Match detail → Market call site", () => {
  // The bug lived in the page, not the component: it passed selectedKey="draw" unconditionally.
  it("does not hard-code a selected 1x2 option", () => {
    const source = readFileSync("src/pages/Match.tsx", "utf8");
    expect(source).not.toMatch(/selectedKey=/);
  });
});

describe("REG TIME tooltip", () => {
  const trigger = () => screen.getByRole("button", { name: /90 minutes settlement rule/i });

  it("does not open on hover or focus alone", () => {
    render(<SettlementRuleTooltip />);
    fireEvent.pointerEnter(trigger());
    fireEvent.mouseOver(trigger());
    fireEvent.focus(trigger());
    expect(screen.queryByText(/extra time and penalties/i)).toBeNull();
  });

  it("opens on click and stays open after the pointer leaves", () => {
    render(<SettlementRuleTooltip />);
    fireEvent.click(trigger());
    expect(screen.getByText(/extra time and penalties/i)).toBeInTheDocument();
    fireEvent.pointerLeave(trigger());
    fireEvent.mouseLeave(trigger());
    expect(screen.getByText(/extra time and penalties/i)).toBeInTheDocument();
  });

  it("closes on a second click and on Escape", () => {
    render(<SettlementRuleTooltip />);
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    expect(screen.queryByText(/extra time and penalties/i)).toBeNull();
    fireEvent.click(trigger());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByText(/extra time and penalties/i)).toBeNull();
  });
});

describe("section divider", () => {
  it("renders its title as a level-2 heading between two rules", () => {
    render(<SectionDivider label="Available Markets" />);
    expect(screen.getByRole("heading", { level: 2, name: /available markets/i })).toBeInTheDocument();
  });
});

describe("My Bets on a position", () => {
  const bet: ProfileSingleBet = {
    ticketId: "1",
    match: "Parma vs Udinese",
    matchId: "77",
    selection: "Draw",
    odds: 3700,
    stake: 50_000_000n,
    potentialPayout: 185_000_000n,
    status: "active",
  };

  beforeEach(() => {
    useAppStore.setState({ activeTab: 1, requestedProfileTab: null });
  });

  it("asks Profile for its Bets sub-tab rather than landing on Liquidity Provider", () => {
    render(<MatchPositionsSection match={match} positions={{ singles: [bet], parlays: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: /my bets/i }));
    const state = useAppStore.getState();
    expect(state.requestedProfileTab).toBe("Bets");
    expect(state.activeTab).toBe(4);
  });

  it("renders nothing without positions (regression)", () => {
    const { container } = render(<MatchPositionsSection match={match} positions={{ singles: [], parlays: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("clears a handled request", () => {
    useAppStore.getState().requestProfileTab("Bets");
    act(() => useAppStore.getState().clearRequestedProfileTab());
    expect(useAppStore.getState().requestedProfileTab).toBeNull();
  });
});

describe("Bet Placed match link", () => {
  const single = {
    ticketId: "160936889948",
    matchLabel: "Parma vs Udinese",
    selection: "Parma Win",
    odds: 2870,
    stake: 10_000_000n,
    payout: 28_700_000n,
    onDone: () => {},
    onShare: () => {},
  };

  it("makes the match title the link and drops the bottom 'View match'", () => {
    const onViewMatch = vi.fn();
    render(<BetSubmitted {...single} onViewMatch={onViewMatch} />);
    expect(screen.queryByText(/view match/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /open parma vs udinese/i }));
    expect(onViewMatch).toHaveBeenCalledTimes(1);
  });

  it("leaves the title as plain text when the ticket has no fixture id", () => {
    render(<BetSubmitted {...single} />);
    expect(screen.getByText("Parma vs Udinese")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /open parma vs udinese/i })).toBeNull();
  });

  it("still shows the ticket's own figures (regression)", () => {
    render(<BetSubmitted {...single} />);
    expect(screen.getByText("Parma Win")).toBeInTheDocument();
    expect(screen.getByText("2.87x")).toBeInTheDocument();
    expect(screen.getByText("$10.00 USDC")).toBeInTheDocument();
  });

  it("opens each parlay leg's own match", () => {
    const open = vi.fn();
    render(
      <ParlaySubmitted
        ticketId="p1"
        legs={[
          { matchLabel: "Fiorentina vs Atalanta", selection: "Home Win", odds: 2340, onOpenMatch: () => open("a") },
          { matchLabel: "Parma vs Udinese", selection: "Draw", odds: 3080 },
        ]}
        combinedOdds={7207}
        stake={10_000_000n}
        payout={72_070_000n}
        variant="details"
        onDone={() => {}}
        onShare={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /fiorentina vs atalanta/i }));
    expect(open).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("button", { name: /parma vs udinese/i })).toBeNull();
  });
});

describe("Trade match card", () => {
  it("opens the match from the fixture row", () => {
    const onOpenMatch = vi.fn();
    render(<TradeMatchCard match={match} onPick={() => {}} onOpenMatch={onOpenMatch} />);
    fireEvent.click(screen.getByRole("button", { name: /open parma vs udinese/i }));
    expect(onOpenMatch).toHaveBeenCalledWith("77");
  });

  it("picking odds does not also open the match (regression)", () => {
    const onOpenMatch = vi.fn();
    const onPick = vi.fn();
    render(<TradeMatchCard match={match} onPick={onPick} onOpenMatch={onOpenMatch} />);
    fireEvent.click(screen.getByRole("button", { name: /draw/i }));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onOpenMatch).not.toHaveBeenCalled();
  });

  // Nov 23: the mark is the match list's 🔥, and only on matches the API flags hot.
  it("shows the 🔥 hot mark only on hot matches", () => {
    const { unmount } = render(<TradeMatchCard match={{ ...match, isHot: false }} onPick={() => {}} />);
    expect(screen.queryByRole("img", { name: "Hot odds" })).toBeNull();
    unmount();
    render(<TradeMatchCard match={{ ...match, isHot: true }} onPick={() => {}} />);
    expect(screen.getByRole("img", { name: "Hot odds" })).toHaveTextContent("🔥");
  });
});
