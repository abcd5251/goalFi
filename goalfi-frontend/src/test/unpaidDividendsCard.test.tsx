import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UnpaidDividendsCard } from "@/components/UnpaidDividendsCard";
import type { BoostedYieldPeriod } from "@/lib/boostedYieldPeriod";

const proratedPeriod: BoostedYieldPeriod = {
  paidUsd: 18.6,
  entitlementUsd: 22.68,
  paidOutPercent: 82,
  prorated: true,
  periodStartUnix: 1_788_000_000,
  periodEndUnix: 1_788_604_800,
  periodDays: 7,
  annualizedReference: 0.092,
};

const renderCard = (period: BoostedYieldPeriod | null = proratedPeriod, onInfo = vi.fn()) =>
  render(
    <UnpaidDividendsCard
      unpaid="3.00"
      totalPaidOut="45.00"
      period={period}
      onInfo={onInfo}
    />,
  );

describe("UnpaidDividendsCard Figma states", () => {
  it("renders the compact prorated state and toggles the disclosure", () => {
    renderCard();

    expect(screen.getByText("$18.60")).toBeInTheDocument();
    expect(screen.getByText("9.2%")).toBeInTheDocument();
    expect(screen.getByTestId("payout-status")).toHaveTextContent("82% Paid out");
    expect(screen.queryByText(/Why 82%, not full:/i)).not.toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: "Show boosted yield details" });
    fireEvent.click(toggle);
    expect(screen.getByText(/Why 82%, not full:/i)).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(toggle);
    expect(screen.queryByText(/Why 82%, not full:/i)).not.toBeInTheDocument();
  });

  it("renders the pending payout badge when there is no completed period", () => {
    renderCard(null);
    expect(screen.getByTestId("payout-status")).toHaveTextContent("Pending Pay out");
  });

  it("renders the paid-in-full badge for a fully covered period", () => {
    renderCard({ ...proratedPeriod, paidOutPercent: 100, prorated: false });
    expect(screen.getByTestId("payout-status")).toHaveTextContent("Paid in full");
  });

  it("keeps the unpaid-dividends info action functional", () => {
    const onInfo = vi.fn();
    renderCard(proratedPeriod, onInfo);
    fireEvent.click(screen.getByRole("button", { name: "About unpaid dividends" }));
    expect(onInfo).toHaveBeenCalledOnce();
  });
});
