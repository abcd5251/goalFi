import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TierPositionCard } from "@/components/goal/TierPositionCard";
import type {
  EsGoalPositionResponse,
  EsGoalTierAward,
  Line3StatusResponse,
} from "@/services/riskEngine";

const award = (amountTokens: number): EsGoalTierAward => ({
  awardedAt: 1_787_693_762,
  amountWei: BigInt(amountTokens * 1e6).toString(),
  amountTokens,
  rewardUsd: amountTokens,
  basisUsd: 1_000,
  termYears: 1,
});

const position = (
  tier1: EsGoalTierAward | null,
  tier2: EsGoalTierAward | null,
  over: Partial<EsGoalPositionResponse> = {},
): EsGoalPositionResponse => ({
  wallet: "0xabc0000000000000000000000000000000000001",
  tier1,
  tier2,
  tier3: {
    weightUsd: 170,
    principalUsd: 100,
    veGoalUsd: 70,
    m: 1,
    networkWeightUsd: 100_000,
    sharePercent: 0.17,
    networkWeightAsOf: 1_787_693_762,
  },
  pending: { accruedWei: "2690000000000000000", accruedTokens: 2.69 },
  nextBatchAt: 1_788_000_000,
  currentEpoch: 5,
  ...over,
});

const status = (tier1Remaining = 15_000_000, tier2Remaining = 30_000_000) =>
  ({
    pools: {
      totalTokens: 300_000_000,
      tier1: { capTokens: 15_000_000, paidTokens: 0, remainingTokens: tier1Remaining },
      tier2: { capTokens: 30_000_000, paidTokens: 0, remainingTokens: tier2Remaining },
      tier3: { capTokens: 255_000_000, distributedTokens: 0, remainingTokens: 255_000_000 },
    },
  }) as Line3StatusResponse;

const baseProps = {
  loading: false,
  unavailableReason: null,
  masked: false,
  onRetry: vi.fn(),
};

describe("TierPositionCard Figma states", () => {
  it("shows both bonuses as not earned", () => {
    render(
      <TierPositionCard {...baseProps} position={position(null, null)} status={status()} />,
    );

    expect(screen.getAllByText("Not earned yet")).toHaveLength(2);
    expect(screen.getByText(/first LP deposit above the program threshold/i)).toBeInTheDocument();
    expect(screen.getByText(/minimum 500 USDC equivalent/i)).toBeInTheDocument();
    expect(screen.getByText("0.17%")).toBeInTheDocument();
    expect(screen.getByText("2.69 esGOAL")).toBeInTheDocument();
    expect(screen.getByText("Next batch")).toBeInTheDocument();
  });

  it("shows Tier 1 earned and Tier 2A not earned", () => {
    render(
      <TierPositionCard
        {...baseProps}
        position={position(award(25), null, {
          pending: { accruedWei: "2000000000000000000", accruedTokens: 2 },
        })}
        status={status()}
      />,
    );

    expect(screen.getByText("+25.00")).toBeInTheDocument();
    expect(screen.getByText("Not earned yet")).toBeInTheDocument();
    expect(screen.getByText("2 esGOAL")).toBeInTheDocument();
  });

  it("shows both awarded amounts", () => {
    render(
      <TierPositionCard
        {...baseProps}
        position={position(award(25), award(45))}
        status={status()}
      />,
    );

    expect(screen.getByText("+25.00")).toBeInTheDocument();
    expect(screen.getByText("+45.00")).toBeInTheDocument();
    expect(screen.getAllByText("Awarded at the weekly batch")).toHaveLength(2);
  });

  it("shows the ended programme treatment and suppresses the next batch", () => {
    const endedPosition = position(null, null, {
      tier3: {
        ...position(null, null).tier3,
        weightUsd: 0,
        sharePercent: null,
        networkWeightAsOf: null,
      },
      pending: { accruedWei: "0", accruedTokens: 0 },
    });
    render(
      <TierPositionCard
        {...baseProps}
        position={endedPosition}
        status={status(0, 0)}
      />,
    );

    expect(screen.getAllByText("Program ended")).toHaveLength(2);
    expect(screen.getByText(/15M pool has been fully distributed/i)).toBeInTheDocument();
    expect(screen.getByText(/30M pool has been fully distributed/i)).toBeInTheDocument();
    expect(screen.getByText("0.0%")).toBeInTheDocument();
    expect(screen.getByText("0.00 esGOAL")).toBeInTheDocument();
    expect(screen.queryByText("Next batch")).not.toBeInTheDocument();
  });

  it("makes the info affordance functional", () => {
    const onInfo = vi.fn();
    render(
      <TierPositionCard
        {...baseProps}
        position={position(null, null)}
        status={status()}
        onInfo={onInfo}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "About token incentive tiers" }));
    expect(onInfo).toHaveBeenCalledOnce();
  });
});
