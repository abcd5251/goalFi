import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CrisisRescueSubsidyCard } from "@/components/goal/CrisisRescueSubsidyCard";

const baseTrack = {
  id: 1n,
  amount: "300.00",
  totalAmount: "300.00",
  claimableAmount: "0.00",
  unvestedAmount: "300.00",
  closed: false,
};

describe("CrisisRescueSubsidyCard", () => {
  // QA #15: vesting progress and the 100% burn warning only — no way to claim early.
  it("offers no Claim action, only progress and the 100% burn warning", () => {
    render(
      <CrisisRescueSubsidyCard
        track={{ ...baseTrack, claimableAmount: "36.99", unvestedAmount: "263.01", progress: { daysVested: 45, totalDays: 365, percentUnlocked: 12.33, percentRemaining: 87.67, complete: false } }}
        goalUsdPrice={0.2}
        privacyMode={false}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /claim/i })).toBeNull();
    expect(screen.getByText(/No instant claim option/i)).toBeInTheDocument();
    expect(screen.getByText(/will burn 100% of/i)).toBeInTheDocument();
  });

  it("renders zero-day and partial states from contract values", () => {
    const { rerender } = render(
      <CrisisRescueSubsidyCard
        track={{ ...baseTrack, progress: { daysVested: 0, totalDays: 365, percentUnlocked: 0, percentRemaining: 100, complete: false } }}
        goalUsdPrice={0.2}
        privacyMode={false}
      />,
    );
    expect(screen.getByText("~$60.00")).toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "0 esGoal · 300 esGOAL remaining")).toBeInTheDocument();

    rerender(
      <CrisisRescueSubsidyCard
        track={{ ...baseTrack, claimableAmount: "36.99", unvestedAmount: "263.01", progress: { daysVested: 45, totalDays: 365, percentUnlocked: 12.33, percentRemaining: 87.67, complete: false } }}
        goalUsdPrice={0.2}
        privacyMode={false}
      />,
    );
    expect(screen.getByText(/36.99/)).toBeInTheDocument();
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "36.99 esGoal · 263.01 esGOAL remaining")).toBeInTheDocument();
    expect(screen.getByText("320")).toBeInTheDocument();
  });

  it("renders fully unlocked and masked states", () => {
    const { rerender } = render(
      <CrisisRescueSubsidyCard
        track={{ ...baseTrack, claimableAmount: "300.00", unvestedAmount: "0.00", progress: { daysVested: 365, totalDays: 365, percentUnlocked: 100, percentRemaining: 0, complete: true } }}
        goalUsdPrice={0.2}
        privacyMode={false}
      />,
    );
    expect(screen.getByText((_, node) => node?.tagName === "P" && node.textContent === "300 esGOAL Unlocked")).toBeInTheDocument();

    rerender(<CrisisRescueSubsidyCard track={{ ...baseTrack, progress: undefined }} goalUsdPrice={0.2} privacyMode />);
    expect(screen.getAllByText("••••").length).toBeGreaterThan(0);
    expect(screen.getByText("~$••••")).toBeInTheDocument();
  });
});
