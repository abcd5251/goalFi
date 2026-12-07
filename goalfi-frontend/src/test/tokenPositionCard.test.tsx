import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TokenBalanceCard } from "@/components/goal/TokenBalanceCard";

const base = {
  freeBalance: "2,400",
  lockedBalance: "5,000",
  vestingBalance: "1,400",
  goalUsdPrice: 0.2,
  priceChange24hPct: null,
  marketEnabled: true,
  marketDisabledReason: "",
  privacyMode: false,
  onBuy: vi.fn(),
  onSell: vi.fn(),
  onHistory: vi.fn(),
};

describe("TokenBalanceCard", () => {
  it("renders the CEO dashboard's complete token position breakdown", () => {
    render(<TokenBalanceCard {...base} />);

    expect(screen.getByText("1,760.00")).toBeInTheDocument();
    // The caption's running total drops trailing zeros, as Figma 2861:3707 writes it; the
    // tiles below are the 2dp quantities.
    expect(screen.getByText(/8,800 tokens total/)).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Locked")).toBeInTheDocument();
    expect(screen.getByText("Vesting")).toBeInTheDocument();
    expect(screen.getByText("≈ $480.00")).toBeInTheDocument();
    expect(screen.getByText("≈ $1,000.00")).toBeInTheDocument();
    expect(screen.getByText("≈ $280.00")).toBeInTheDocument();
  });

  // The mock's "-3.2% today" is the $GOAL price's own 24h move — the position is valued at
  // that price, so the chip must follow the feed and disappear when the feed can't span a day.
  it("shows the 24h position move, and an unavailable value when history is too short", () => {
    const { rerender } = render(<TokenBalanceCard {...base} priceChange24hPct={-3.2} />);
    expect(screen.getByText("−$58.18 (−3.2%)")).toBeInTheDocument();

    rerender(<TokenBalanceCard {...base} priceChange24hPct={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("keeps sell visible but disabled when the wallet has no free tradable GOAL", () => {
    render(<TokenBalanceCard {...base} freeBalance="0" />);

    expect(screen.getByRole("button", { name: "Buy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sell" })).toBeDisabled();
  });
});

describe("TokenBalanceCard with a stale price feed (risk-engine #107)", () => {
  it("labels a stale price as the last price, with its age, not the current one", () => {
    render(<TokenBalanceCard {...base} goalUsdPrice={0.1} priceStaleAgeSeconds={41 * 86_400 + 60} />);
    expect(screen.queryByText(/Current price/)).toBeNull();
    expect(screen.getByText(/Last price .*\/GOAL \(41 days old, feed not updating\)/)).toBeTruthy();
  });
});
