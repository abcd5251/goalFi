import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AiSmartParlayCard from "@/components/AiSmartParlayCard";

describe("smart parlay leg links", () => {
  it("opens the leg's match when its title is tapped", () => {
    const onOpenMatch = vi.fn();
    render(
      <AiSmartParlayCard
        legs={[
          { match: "Manchester City vs Brighton", pick: "Under 2.5", odds: 3100, matchId: "11" },
          { match: "Real Betis vs Malaga", pick: "Under 2.5", odds: 2700 },
        ]}
        totalOdds={8370}
        onBuy={() => {}}
        onOpenMatch={onOpenMatch}
        canBuy
        buying={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Manchester City vs Brighton/ }));
    expect(onOpenMatch).toHaveBeenCalledWith("11");
    expect(screen.queryByRole("button", { name: /Real Betis vs Malaga/ })).toBeNull();
  });
});
