import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import BottomNav from "./BottomNav";
import { useAppStore } from "@/store/useAppStore";

describe("BottomNav", () => {
  beforeEach(() => {
    useAppStore.setState({
      activeTab: 2,
      betFlowOpen: true,
      betFlowPhase: "confirm",
      betFlowNewOdds: 2.1,
      betFlowError: "stale error",
    });
  });

  it("dismisses the bet confirmation when navigating to another tab", () => {
    render(<BottomNav />);

    fireEvent.click(screen.getByRole("button", { name: /match/i }));

    const state = useAppStore.getState();
    expect(state.activeTab).toBe(1);
    expect(state.betFlowOpen).toBe(false);
    expect(state.betFlowPhase).toBe("confirm");
    expect(state.betFlowNewOdds).toBeNull();
    expect(state.betFlowError).toBeNull();
  });

  it("keeps the confirmation open when tapping the current tab", () => {
    render(<BottomNav />);

    fireEvent.click(screen.getByRole("button", { name: /trade/i }));

    expect(useAppStore.getState().betFlowOpen).toBe(true);
  });
});
