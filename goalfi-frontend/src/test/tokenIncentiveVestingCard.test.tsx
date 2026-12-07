import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TokenIncentiveVestingCard } from "@/components/goal/TokenIncentiveVestingCard";

/**
 * What survived the Rewards card being split in two (Figma 2878:4987 and 2892:5717).
 *
 * The boosted-yield half moved to `UnpaidDividendsCard`, and its states — the frozen payout,
 * the paid-out badge and the "why not full" disclosure — are covered by
 * `unpaidDividendsCard.test.tsx`. What is asserted here is the half that stayed: the Line ③
 * disclosure §5.1 makes mandatory, and the USDC conversion beside the position.
 *
 * The card's three visual states live in `tokenIncentiveStates.test.tsx`.
 */
const base = {
  goalUsdPrice: 0.2,
  instantPenaltyBps: 5000,
  busy: false,
  privacyMode: false,
  onClaimNow: vi.fn(),
  onVest: vi.fn(),
  onInfo: vi.fn(),
};

describe("Token incentive vesting card", () => {
  // §5.1: Line ③ is a pre-allocated subsidy, not platform yield, and V3.4 removed the
  // annual schedule — so the copy must not promise a per-year pace either.
  it("labels the token incentive as a time-limited subsidy", () => {
    const { container } = render(<TokenIncentiveVestingCard {...base} incentive={null} />);

    expect(screen.getByText(/Time-limited token subsidy from Sub-Ledger A/i)).toBeTruthy();
    expect(container.textContent).toMatch(/not platform yield/i);
    expect(container.textContent).not.toMatch(/Year [1-4] of 4/i);
  });

  it("shows the contract penalty and the USDC value beside the instant-claim action", () => {
    render(
      <TokenIncentiveVestingCard
        {...base}
        incentive={{ id: 1n, amount: "1,100", progress: undefined, closed: false }}
      />,
    );

    expect(screen.queryByRole("button", { name: "Claim now" })).not.toBeInTheDocument();
    expect(screen.getByText(/cash out early at a 50% burn/)).toBeInTheDocument();
    expect(screen.getByText("~$220.00")).toBeInTheDocument();
  });

  it("prints an em-dash rather than a zero when no price feed can convert the position", () => {
    render(
      <TokenIncentiveVestingCard
        {...base}
        goalUsdPrice={null}
        incentive={{ id: 1n, amount: "1,100", progress: undefined, closed: false }}
      />,
    );

    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/\$0\.00/)).not.toBeInTheDocument();
  });
});
