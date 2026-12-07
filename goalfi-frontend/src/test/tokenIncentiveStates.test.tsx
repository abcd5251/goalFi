import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TokenIncentiveVestingCard, type VestTrack } from "@/components/goal/TokenIncentiveVestingCard";
import { ClaimEsGoalSheet } from "@/components/sheets/ClaimEsGoalSheet";

const rewardProps = {
  boostedYield: null,
  boostedYieldProrated: undefined,
  boostedYieldUnavailableReason: "Unavailable",
  boostedYieldBasisNote: null,
  boostedPeriod: null,
  goalUsdPrice: 0.205,
  instantPenaltyBps: 5000,
  busy: false,
  privacyMode: false,
  onClaimNow: vi.fn(),
  onVest: vi.fn(),
  onYieldInfo: vi.fn(),
};

const partial: VestTrack = {
  id: 1n,
  amount: "30.24",
  closed: false,
  progress: {
    daysVested: 109,
    totalDays: 365,
    percentUnlocked: 29.9,
    percentRemaining: 70.1,
    complete: false,
  },
};

const complete: VestTrack = {
  id: 2n,
  amount: "1,400.00",
  closed: false,
  progress: {
    daysVested: 365,
    totalDays: 365,
    percentUnlocked: 100,
    percentRemaining: 0,
    complete: true,
  },
};

describe("Figma token-incentive states", () => {
  it("renders the unpublished/empty state", () => {
    render(<TokenIncentiveVestingCard {...rewardProps} incentive={null} />);

    expect(screen.getByText("0.00")).toBeInTheDocument();
    expect(screen.getByText("0.0% unlocked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Claim now" })).toBeDisabled();
    expect(screen.getByText(/Not claimable yet/)).toBeInTheDocument();
    expect(screen.queryByText(/Claiming burns 50%/)).not.toBeInTheDocument();
  });

  it("renders the actively vesting state and opens claim", () => {
    const onClaimNow = vi.fn();
    render(<TokenIncentiveVestingCard {...rewardProps} incentive={partial} onClaimNow={onClaimNow} />);

    expect(screen.getByText("+ 30.24")).toBeInTheDocument();
    expect(screen.getByText("109")).toBeInTheDocument();
    expect(screen.getByText("256")).toBeInTheDocument();
    // No early exit on a vesting position: the vester can't do it, so no button promises it.
    expect(screen.queryByRole("button", { name: "Claim now" })).not.toBeInTheDocument();
    expect(screen.getByText(/Vesting in progress/)).toBeInTheDocument();
    expect(onClaimNow).not.toHaveBeenCalled();
  });

  it("renders the fully vested state as a single full-width claim action", () => {
    render(<TokenIncentiveVestingCard {...rewardProps} incentive={complete} />);

    expect(screen.getByText("1,400.00")).toBeInTheDocument();
    expect(screen.getByText("100% Unlocked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Claim Now" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Continue vesting" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Claiming burns 50%/)).not.toBeInTheDocument();
  });
});

describe("Figma claim-sheet states", () => {
  it("quotes the burn for an early claim", () => {
    render(
      <ClaimEsGoalSheet
        esAmount={3024n * 10n ** 16n}
        penaltyBps={5000}
        progress={partial.progress}
        busy={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getAllByText("15.12")).toHaveLength(2);
    expect(screen.getByText("Will be burned")).toBeInTheDocument();
    expect(screen.getByText(/50%/)).toBeInTheDocument();
  });

  it("removes the burn quote for a fully vested claim", () => {
    render(
      <ClaimEsGoalSheet
        esAmount={1400n * 10n ** 18n}
        penaltyBps={5000}
        progress={complete.progress}
        busy={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByText("1,400.00")).toBeInTheDocument();
    expect(screen.getByText("100% Unlocked")).toBeInTheDocument();
    expect(screen.queryByText("Will be burned")).not.toBeInTheDocument();
    expect(screen.queryByText(/Claiming burns/)).not.toBeInTheDocument();
  });
});
