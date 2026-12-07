import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DividendRecordsCard } from "@/components/dashboard/DividendRecordsCard";
import type { DividendLedgerResponse } from "@/services/riskEngine";

/**
 * Token doc §XII's Real Yield track is "the NAV growth curve + the shareholder dividend pool's
 * acceleration-dividend records". The curve cannot stand in for the records: Line ② pays USDC
 * to the wallet and never touches the share price.
 */

const ledger = (over: Partial<DividendLedgerResponse> = {}): DividendLedgerResponse => ({
  wallet: "0x1111111111111111111111111111111111111111",
  distributions: [
    { amountUsd: 12.5, token: "USDC", atUnix: 1_787_000_000, roundId: 4, tx: "0xabc", claimed: true, entitlementUsd: null, haircutApplied: null, haircutRatio: null, periodStartUnix: null, periodEndUnix: null },
    { amountUsd: 7.25, token: "USDC", atUnix: 1_786_400_000, roundId: 3, tx: "0xdef", claimed: true, entitlementUsd: null, haircutApplied: null, haircutRatio: null, periodStartUnix: null, periodEndUnix: null },
  ],
  paidUsd: 19.75,
  claimedUsd: 19.75,
  accruedUsd: 3.1,
  ...over,
});

const props = {
  loading: false,
  unavailableReason: null,
  masked: false,
  gateOpen: null,
  reserveHealthPercent: null,
  onRetry: vi.fn(),
};

describe("DividendRecordsCard", () => {
  it("lists the payouts newest first, with the paid and accrued totals", () => {
    render(<DividendRecordsCard {...props} data={ledger()} />);

    expect(screen.getByText("$19.75")).toBeInTheDocument();
    // The sub-5-USDC balance rolls forward per LP Setup §IV — it is not lost, so it is shown.
    expect(screen.getByText("$3.10")).toBeInTheDocument();
    const amounts = screen.getAllByText(/^\+ \$/).map((node) => node.textContent);
    expect(amounts).toEqual(["+ $12.50", "+ $7.25"]);
  });

  it("explains an empty history instead of implying a failure", () => {
    render(<DividendRecordsCard {...props} data={ledger({ distributions: [], paidUsd: 0 })} />);

    expect(screen.getByText(/No dividend has been paid to this wallet yet/i)).toBeInTheDocument();
    expect(screen.getByText(/20% health/i)).toBeInTheDocument();
  });

  it("hides the figures under privacy mode", () => {
    render(<DividendRecordsCard {...props} data={ledger()} masked />);

    expect(screen.queryByText("$19.75")).not.toBeInTheDocument();
    expect(screen.getAllByText(/\$••••/).length).toBeGreaterThan(0);
  });

  it("offers a retry when the endpoint is unreachable", () => {
    render(
      <DividendRecordsCard {...props} data={null} unavailableReason="The dividend record is waiting." />,
    );

    expect(screen.getByText("The dividend record is waiting.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry dividend records" })).toBeInTheDocument();
  });
});

/**
 * `/vault/health` reports the §5.5 gate, so the empty state can name the reason rather than
 * leaving the LP to wonder whether the dividend engine ever ran for them. What it must not do
 * is assert a gate state it did not read.
 */
describe("DividendRecordsCard gate copy", () => {
  const empty = () => ledger({ distributions: [], paidUsd: 0 });

  it("cites where the reserve actually sits when the gate is shut", () => {
    render(
      <DividendRecordsCard {...props} data={empty()} gateOpen={false} reserveHealthPercent={0.51} />,
    );
    expect(screen.getByText(/it is at 0\.51%/i)).toBeInTheDocument();
    expect(screen.getByText(/no batch has run/i)).toBeInTheDocument();
  });

  it("says the next batch can pay once the gate is open", () => {
    render(
      <DividendRecordsCard {...props} data={empty()} gateOpen reserveHealthPercent={22.4} />,
    );
    expect(screen.getByText(/gate is open/i)).toBeInTheDocument();
    expect(screen.queryByText(/no batch has run/i)).toBeNull();
  });

  it("falls back to the generic sentence rather than asserting an unread gate state", () => {
    render(<DividendRecordsCard {...props} data={empty()} />);
    expect(screen.getByText(/only funds once the platform reserve passes 20% health/i)).toBeInTheDocument();
    expect(screen.queryByText(/gate is open/i)).toBeNull();
  });

  it("omits the percentage when the gate is shut but health is unreadable", () => {
    render(<DividendRecordsCard {...props} data={empty()} gateOpen={false} reserveHealthPercent={null} />);
    expect(screen.getByText(/no batch has run/i)).toBeInTheDocument();
    expect(screen.queryByText(/it is at/i)).toBeNull();
  });
});
