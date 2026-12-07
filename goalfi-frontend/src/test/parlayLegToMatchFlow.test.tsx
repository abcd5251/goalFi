import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AiSmartParlayCard from "@/components/AiSmartParlayCard";
import { useAppStore } from "@/store/useAppStore";

// Tapping a leg must land the user on that match, via the same store request every other
// "open this match" entry point uses (Trade, Profile, the bet confirmation's "View match").
describe("parlay leg -> match tab", () => {
  beforeEach(() => useAppStore.setState({ requestedMatchDetail: null }));

  it("requests that match's Market tab and switches to the Match tab", () => {
    const before = useAppStore.getState().activeTab;
    render(
      <AiSmartParlayCard
        legs={[{ match: "Real Betis vs Malaga", pick: "Under 2.5", odds: 2700, matchId: "1570435" }]}
        totalOdds={2700}
        onBuy={() => {}}
        onOpenMatch={(id) => useAppStore.getState().requestMatchDetail(id, "Market")}
        canBuy
        buying={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Real Betis vs Malaga/ }));
    const state = useAppStore.getState();
    expect(state.requestedMatchDetail).toEqual({ matchId: "1570435", subTab: "Market" });
    expect(state.activeTab).not.toBe(before);
  });

  it("does nothing for a leg with no match id", () => {
    const onOpenMatch = vi.fn();
    render(
      <AiSmartParlayCard
        legs={[{ match: "Unknown vs Unknown", pick: "Under 2.5", odds: 2000 }]}
        totalOdds={2000}
        onBuy={() => {}}
        onOpenMatch={onOpenMatch}
        canBuy
        buying={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /Unknown vs Unknown/ })).toBeNull();
  });
});
