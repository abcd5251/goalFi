import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BetCard, type BetCardProps } from "@/components/BetCard";
import type { ParlayLegResult } from "@/lib/parlaySettlement";

const parlay: BetCardProps = {
  type: "parlay",
  match: "4-Leg Parlay",
  legs: 4,
  legsWon: 1,
  odds: 16000,
  stake: 1_000_000n,
  potentialPayout: 16_000_000n,
  status: "lost",
};

describe("BetCard parlay progress", () => {
  it("shows a lost ticket's actual leg results in ticket order", () => {
    const results: ParlayLegResult[] = ["void", "lost", "won", "pending"];
    render(
      <BetCard
        {...parlay}
        legDetails={results.map((result, index) => ({
          matchId: String(index),
          match: "Home vs Away",
          selection: "Home",
          odds: 2000,
          result,
        }))}
      />,
    );

    expect(screen.getByText("1/4 Legs Won")).toBeInTheDocument();
    expect(screen.getByTitle("Leg 1 void")).toHaveClass("bg-[#9FBAD4]");
    expect(screen.getByTitle("Leg 2 lost")).toHaveClass("bg-[#EA1955]");
    expect(screen.getByTitle("Leg 3 won")).toHaveClass("bg-[#00E676]");
    expect(screen.getByTitle("Leg 4 pending")).toHaveClass("bg-transparent");
  });

  it.each(["settling", "won"] as const)("shows aggregate progress for %s tickets with only the count", (status) => {
    render(<BetCard {...parlay} status={status} />);
    expect(screen.getByText("1/4 Legs Won")).toBeInTheDocument();
  });

  it("hides progress for refunded tickets even when the count is present", () => {
    render(<BetCard {...parlay} status="refunded" legsWon={0} />);
    expect(screen.queryByText(/Legs Won/)).toBeNull();
  });
});
