import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TokenIncentiveCard } from "@/components/goal/TokenIncentiveCard";
import type { Line3StatusResponse } from "@/services/riskEngine";

/**
 * §XII's third yield track. Two things must hold on every render: §5.1's "this is a subsidy,
 * not yield" label ships with the figures, and a zero distribution never reads as a fault.
 */

const status = (over: Partial<Line3StatusResponse> = {}): Line3StatusResponse => ({
  line: 3,
  label: "Token incentive",
  isRealYield: false,
  pools: {
    totalTokens: 300_000_000,
    tier1: { capTokens: 15_000_000, paidTokens: 4_200_000, remainingTokens: 10_800_000 },
    tier2: { capTokens: 30_000_000, paidTokens: 0, remainingTokens: 30_000_000 },
    tier3: { capTokens: 255_000_000, distributedTokens: 0, remainingTokens: 255_000_000 },
  },
  distributedTokens: 4_200_000,
  remainingTokens: 295_800_000,
  progressPercent: 1.4,
  rate: { dailyTargetTokens: 174_657.53, carriedTokens: 523_269.75, apyCeilingPercent: 20 },
  cadence: { accrual: "daily", payout: "weekly", unlockDays: 365 },
  currentEpoch: 5,
  ...over,
});

const props = {
  loading: false,
  unavailableReason: null,
  masked: false,
  allocations: [],
  allocationsLoading: false,
  claiming: false,
  onClaim: vi.fn(),
  onRetry: vi.fn(),
};

/** A published Sub-Ledger A batch: amount in wei, with the engine's Merkle proof. */
const allocation = (epoch: number, amountTokens: bigint) => ({
  epoch,
  account: "0xabc0000000000000000000000000000000000001" as `0x${string}`,
  amount: (amountTokens * 10n ** 18n).toString(),
  proof: ["0x11" as `0x${string}`],
});

describe("TokenIncentiveCard", () => {
  it("labels Line ③ as a time-limited subsidy, never as yield", () => {
    render(<TokenIncentiveCard {...props} data={status()} />);

    expect(screen.getByText(/time-limited subsidy/i)).toBeInTheDocument();
    expect(screen.getByText(/not platform yield/i)).toBeInTheDocument();
    // V3.4 deleted the annual schedule — no copy may imply one.
    expect(screen.queryByText(/Year [1-4]/i)).not.toBeInTheDocument();
  });

  it("shows pool progress and each tier's consumption against its cap", () => {
    render(<TokenIncentiveCard {...props} data={status()} />);

    expect(screen.getByText("1.4% distributed")).toBeInTheDocument();
    expect(screen.getByText("4.2M distributed")).toBeInTheDocument();
    expect(screen.getByText("295.8M left of 300M")).toBeInTheDocument();
    expect(screen.getByText("Tier 1 · first deposit")).toBeInTheDocument();
    expect(screen.getByText("of 15M")).toBeInTheDocument();
  });

  it("explains the ceiling rather than leaving a carried balance unexplained", () => {
    render(<TokenIncentiveCard {...props} data={status()} />);

    expect(screen.getByText(/Carried forward by the 20% ceiling/i)).toBeInTheDocument();
    expect(screen.getByText("523.3K $GOAL")).toBeInTheDocument();
  });

  it("says why nothing has been distributed when the programme is only accruing", () => {
    render(
      <TokenIncentiveCard
        {...props}
        data={status({ distributedTokens: 0, remainingTokens: 300_000_000, progressPercent: 0 })}
      />,
    );

    expect(screen.getByText(/Nothing has been distributed yet/i)).toBeInTheDocument();
  });

  it("marks a wallet's accrual as not yet claimable", () => {
    render(
      <TokenIncentiveCard
        {...props}
        data={status({ wallet: { address: "0xabc", pendingWei: "1", pendingTokens: 12.5 } })}
      />,
    );

    expect(screen.getByText("12.5 esGOAL")).toBeInTheDocument();
    expect(screen.getByText(/Not claimable yet/i)).toBeInTheDocument();
  });

  it("masks the wallet figure under privacy mode, keeping the pool figures", () => {
    render(
      <TokenIncentiveCard
        {...props}
        masked
        data={status({ wallet: { address: "0xabc", pendingWei: "1", pendingTokens: 12.5 } })}
      />,
    );

    expect(screen.queryByText("12.5 esGOAL")).not.toBeInTheDocument();
    expect(screen.getByText("1.4% distributed")).toBeInTheDocument();
  });

  it("offers a retry when the endpoint is unreachable", () => {
    render(<TokenIncentiveCard {...props} data={null} unavailableReason="Waiting for the engine." />);

    expect(screen.getByRole("alert").textContent).toContain("Waiting for the engine.");
    expect(screen.getByRole("button", { name: "Retry token incentive status" })).toBeInTheDocument();
  });

  it("names the loading state for assistive technology", () => {
    render(<TokenIncentiveCard {...props} data={null} loading />);
    expect(screen.getByText("Loading token incentive status…")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  it("shows a neutral answer if no status or explicit error is returned", () => {
    render(<TokenIncentiveCard {...props} data={null} />);
    expect(screen.getByText("Token incentive status is not available yet.")).toBeInTheDocument();
  });
});

/**
 * The claim surface. §9.1/§X: an epoch is claimable only once its weekly Merkle root is
 * on-chain, and the engine serves the proof for `SubLedgerADistributor.claim`. No root has been
 * published on testnet yet, so the empty case is the one an LP actually sees today — and it
 * must show no claim affordance at all, because a Claim button that can only revert is worse
 * than no button.
 */
describe("TokenIncentiveCard claim surface", () => {
  it("offers no claim affordance while no batch has been published", () => {
    render(<TokenIncentiveCard {...props} data={status()} />);
    expect(screen.queryByRole("button", { name: /claim/i })).toBeNull();
  });

  it("lists each published epoch with its amount", () => {
    render(
      <TokenIncentiveCard
        {...props}
        data={status()}
        allocations={[allocation(3, 120n), allocation(4, 85n)]}
      />,
    );
    expect(screen.getByText("Week 3")).toBeTruthy();
    expect(screen.getByText("Week 4")).toBeTruthy();
    expect(screen.getByText("120 esGOAL")).toBeTruthy();
    expect(screen.getByText("85 esGOAL")).toBeTruthy();
  });

  it("claims the epoch that was clicked, not the first one", () => {
    const onClaim = vi.fn();
    const second = allocation(4, 85n);
    render(
      <TokenIncentiveCard
        {...props}
        data={status()}
        allocations={[allocation(3, 120n), second]}
        onClaim={onClaim}
      />,
    );
    screen.getAllByRole("button", { name: /claim/i })[1].click();
    expect(onClaim).toHaveBeenCalledWith(second);
  });

  it("disables every claim while one is in flight", () => {
    render(
      <TokenIncentiveCard
        {...props}
        data={status()}
        allocations={[allocation(3, 120n), allocation(4, 85n)]}
        claiming
      />,
    );
    for (const button of screen.getAllByRole("button")) {
      if (/claim/i.test(button.textContent ?? "")) expect(button).toHaveProperty("disabled", true);
    }
  });

  /** A claimable amount is a real balance, so privacy mode has to cover it too. */
  it("masks a claimable amount under privacy mode", () => {
    render(
      <TokenIncentiveCard {...props} data={status()} masked allocations={[allocation(3, 120n)]} />,
    );
    expect(screen.queryByText("120 esGOAL")).toBeNull();
    expect(screen.getByText("•••• esGOAL")).toBeTruthy();
  });
});

describe("claim spinner with several rows", () => {
  it("spins only the tapped row; the others stay labelled Claim, held", () => {
    render(
      <TokenIncentiveCard
        {...props}
        data={status()}
        allocations={[allocation(3, 120n), allocation(4, 85n), allocation(5, 10n)]}
        claiming
        claimingEpoch={4}
      />,
    );
    const claimButtons = screen
      .getAllByRole("button")
      .filter((b) => /^claim$/i.test((b.textContent ?? "").trim()) || b.querySelector("svg.animate-spin"));
    expect(claimButtons).toHaveLength(3);
    expect(claimButtons.map((b) => !!b.querySelector("svg.animate-spin"))).toEqual([false, true, false]);
    for (const b of claimButtons) expect(b).toHaveProperty("disabled", true);
  });
});
