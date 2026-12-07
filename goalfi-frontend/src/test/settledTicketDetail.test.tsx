import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BetSubmitted, ParlaySubmitted } from "@/components/BetPlacedScreens";
import { BetCard } from "@/components/BetCard";

// QA row 68: tapping a settled ticket must open a detail that says what happened to it.
// Ticket 193873328266 was refunded ($5 stake, would have paid $11.85) and showed
// "Bet Placed" / PENDING / "Potential Payout $11.85".

const single = {
  ticketId: "193873328266",
  matchLabel: "Parma vs Udinese",
  selection: "Parma Win",
  odds: 2370,
  stake: 5_000_000n,
  payout: 11_850_000n,
  onDone: vi.fn(),
  onShare: vi.fn(),
};

const legs = [
  { matchLabel: "Fiorentina vs Atalanta", selection: "Home Win", odds: 2340 },
  { matchLabel: "Parma vs Udinese", selection: "Draw", odds: 3080 },
];
const parlay = {
  ticketId: "p1",
  legs,
  combinedOdds: 7200,
  stake: 5_000_000n,
  payout: 36_000_000n,
  variant: "details" as const,
  onDone: vi.fn(),
  onShare: vi.fn(),
};

describe("single ticket detail by status", () => {
  it("refunded: Refunded title and pill, stake returned, no potential payout", () => {
    render(<BetSubmitted {...single} status="refunded" />);
    expect(screen.getByRole("heading", { name: "Bet Refunded" })).toBeInTheDocument();
    expect(screen.getByText("Refunded")).toBeInTheDocument();
    expect(screen.queryByText("Pending")).toBeNull();
    expect(screen.getByText("$5.00 returned")).toBeInTheDocument();
    expect(screen.queryByText(/potential payout/i)).toBeNull();
    expect(screen.queryByText("$11.85")).toBeNull();
  });

  it("lost: Lost title and pill, paid out $0.00", () => {
    render(<BetSubmitted {...single} status="lost" />);
    expect(screen.getByRole("heading", { name: "Bet Lost" })).toBeInTheDocument();
    expect(screen.getByText("Lost")).toBeInTheDocument();
    expect(screen.getByText("Paid out")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.queryByText(/potential payout/i)).toBeNull();
  });

  it("won: Won title and pill, paid out the payout", () => {
    render(<BetSubmitted {...single} status="won" />);
    expect(screen.getByRole("heading", { name: "Bet Won" })).toBeInTheDocument();
    expect(screen.getByText("Won")).toBeInTheDocument();
    expect(screen.getByText("Paid out")).toBeInTheDocument();
    expect(screen.getByText("$11.85")).toBeInTheDocument();
  });

  it("pending or unknown status keeps the placed screen (regression)", () => {
    render(<BetSubmitted {...single} status="pending" />);
    expect(screen.getByRole("heading", { name: "Bet Placed" })).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Potential Payout")).toBeInTheDocument();
  });

  it("no status at all (just placed) keeps the placed screen", () => {
    render(<BetSubmitted {...single} />);
    expect(screen.getByRole("heading", { name: "Bet Placed" })).toBeInTheDocument();
    expect(screen.getByText("Potential Payout")).toBeInTheDocument();
  });
});

describe("parlay ticket detail by status", () => {
  it("refunded: Parlay Refunded title, stake returned, no potential payout", () => {
    render(<ParlaySubmitted {...parlay} status="refunded" />);
    expect(screen.getByRole("heading", { name: "Parlay Refunded" })).toBeInTheDocument();
    expect(screen.getByText("$5.00 returned")).toBeInTheDocument();
    expect(screen.queryByText(/potential payout/i)).toBeNull();
  });

  it("lost: Parlay Lost title, paid out $0.00", () => {
    render(<ParlaySubmitted {...parlay} status="lost" />);
    expect(screen.getByRole("heading", { name: "Parlay Lost" })).toBeInTheDocument();
    expect(screen.getByText("Paid out")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.queryByText(/potential payout/i)).toBeNull();
  });

  it("won: Parlay Won title, paid out the payout", () => {
    render(<ParlaySubmitted {...parlay} status="won" />);
    expect(screen.getByRole("heading", { name: "Parlay Won" })).toBeInTheDocument();
    expect(screen.getByText("Paid out")).toBeInTheDocument();
    expect(screen.getByText("$36.00")).toBeInTheDocument();
  });

  it("a freshly minted parlay still says Parlay Placed even if a status leaks in", () => {
    render(<ParlaySubmitted {...parlay} variant="minted" status="pending" />);
    expect(screen.getByText(/Parlay Placed Successfully/)).toBeInTheDocument();
  });
});

describe("history list card", () => {
  const base = {
    type: "single" as const,
    match: "Parma vs Udinese",
    selection: "Parma Win",
    odds: 2370,
    stake: 5_000_000n,
    potentialPayout: 11_850_000n,
    onViewDetails: vi.fn(),
  };

  it("refunded card does not show a potential payout", () => {
    render(<BetCard {...base} status="refunded" />);
    expect(screen.queryByText("Potential")).toBeNull();
    expect(screen.queryByText("$11.85")).toBeNull();
    expect(screen.getByText("Returned")).toBeInTheDocument();
  });

  it("lost card reads Paid out $0.00, won card reads Paid out the payout", () => {
    const { unmount } = render(<BetCard {...base} status="lost" />);
    expect(screen.getByText("Paid out")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    unmount();
    render(<BetCard {...base} status="won" />);
    expect(screen.getByText("$11.85")).toBeInTheDocument();
  });

  it("an open card keeps Potential (regression)", () => {
    render(<BetCard {...base} status="pending" />);
    expect(screen.getByText("Potential")).toBeInTheDocument();
  });
});
