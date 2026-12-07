import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" }),
}));
vi.mock("@/hooks/useVaultReads", () => ({ usePollUsdcBalance: () => ({ data: 1_000_000_000n }) }));
vi.mock("@/components/SignInToBetButton", () => ({ SignInToBetButton: () => null }));
vi.mock("@/hooks/useVaultPaused", () => ({ useVaultPaused: () => ({ paused: false, refetch: vi.fn() }) }));
vi.mock("@/hooks/useSelectionStatuses", () => ({ useSelectionStatuses: () => ({ statuses: [], refresh: vi.fn() }) }));
vi.mock("@/hooks/useParlayLegCounts", () => ({ useParlayLegCounts: () => [3, 5] }));
// An engine without the quote endpoint: the drawer prices the legs itself.
vi.mock("@/hooks/useParlayQuote", () => ({
  useParlayQuote: () => ({ status: "unavailable", expired: false, acceptPending: vi.fn(), retry: vi.fn() }),
}));
const parlayConfig = vi.hoisted(() => ({
  current: { minStake: 1, maxStake: 200 as number | null, currentMaxPayout: 0, quoteTtlSeconds: 15, closeBeforeKickoffSec: 60 },
}));
vi.mock("@/hooks/useParlayConfig", () => ({ useParlayConfig: () => parlayConfig.current }));

import ParlayStakeDrawer from "@/components/ParlayStakeDrawer";
import { useAppStore } from "@/store/useAppStore";

const openBetFlow = vi.fn();
const leg = (n: number) => ({ id: `leg-${n}`, matchId: String(n), matchLabel: `Home ${n} vs Away ${n}`, selection: `Home ${n}`, odds: 1_500 });

beforeEach(() => {
  openBetFlow.mockReset();
  parlayConfig.current = { minStake: 1, maxStake: 200, currentMaxPayout: 0, quoteTtlSeconds: 15, closeBeforeKickoffSec: 60 };
  useAppStore.setState({
    parlayStakeDrawerOpen: true,
    parlayStakeDrawerLegs: [leg(1), leg(2), leg(3)],
    parlayCart: [],
    matches: [],
    bettingPaused: false,
    openBetFlow,
  } as never);
});

const confirm = () => screen.getByRole("button", { name: "Confirm Parlay" });
const typeStake = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });

describe("parlay stake limits (QA #28)", () => {
  it("blocks a stake below the minimum with a message", () => {
    render(<ParlayStakeDrawer />);
    typeStake("0.50");
    expect(screen.getByText("Minimum stake is $1.")).toBeVisible();
    expect(confirm()).toBeDisabled();
  });

  it("blocks a stake above the maximum with a message", () => {
    render(<ParlayStakeDrawer />);
    typeStake("200.01");
    expect(screen.getByText("Maximum stake is $200.")).toBeVisible();
    expect(confirm()).toBeDisabled();
  });

  it("lets a stake inside the range through", () => {
    render(<ParlayStakeDrawer />);
    typeStake("20");
    expect(screen.queryByText(/(Minimum|Maximum) stake is/)).toBeNull();
    fireEvent.click(confirm());
    expect(openBetFlow).toHaveBeenCalledTimes(1);
  });
});

describe("parlay stake at the payout cap (QA #27)", () => {
  it("refuses a stake at or above the cap itself and names the cap", () => {
    parlayConfig.current = { ...parlayConfig.current, maxStake: null, currentMaxPayout: 100 };
    render(<ParlayStakeDrawer />);
    typeStake("100");
    expect(screen.getByText("Stake must be below the $100 payout cap.")).toBeVisible();
    expect(confirm()).toBeDisabled();
    fireEvent.click(confirm());
    expect(openBetFlow).not.toHaveBeenCalled();
  });
});

describe("parlay while the vault is paused (QA #53)", () => {
  it("shows the paused state instead of Confirm Parlay", () => {
    useAppStore.setState({ bettingPaused: true } as never);
    render(<ParlayStakeDrawer />);
    expect(screen.queryByRole("button", { name: "Confirm Parlay" })).toBeNull();
    expect(screen.getByRole("button", { name: "Betting is paused" })).toBeDisabled();
  });
});
