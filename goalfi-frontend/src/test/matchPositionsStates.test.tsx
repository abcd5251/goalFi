import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import MatchPositionsSection from "@/components/match/MatchPositionsSection";
import { EMPTY_POSITIONS } from "@/lib/matchPositions";
import type { Match } from "@/types/domain";

const match = { id: "1", homeTeam: "A", awayTeam: "B" } as Match;

describe("MatchPositionsSection empty and failed states", () => {
  it("says there is no position once the read succeeded empty", () => {
    render(<MatchPositionsSection match={match} positions={EMPTY_POSITIONS} loaded />);
    expect(screen.getByText("No position on this match")).toBeTruthy();
  });

  it("renders nothing while signed out or still loading", () => {
    const { container } = render(<MatchPositionsSection match={match} positions={EMPTY_POSITIONS} />);
    expect(container.firstChild).toBeNull();
  });

  it("offers a retry instead of looking like no bets when the read failed", () => {
    const onRetry = vi.fn();
    render(<MatchPositionsSection match={match} positions={EMPTY_POSITIONS} failed onRetry={onRetry} />);
    expect(screen.queryByText("No position on this match")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
