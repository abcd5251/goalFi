import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" }),
}));
const balanceRead = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useVaultReads", () => ({ usePollUsdcBalance: balanceRead }));
vi.mock("@/components/SignInToBetButton", () => ({ SignInToBetButton: () => null }));
const parlayConfig = vi.hoisted(() => ({ current: { minStake: 1, maxStake: null as number | null, currentMaxPayout: 0 } }));
vi.mock("@/hooks/useParlayConfig", () => ({ useParlayConfig: () => parlayConfig.current }));
vi.mock("@/hooks/useVaultPaused", () => ({ useVaultPaused: () => ({ paused: false, refetch: vi.fn() }) }));
vi.mock("@/hooks/useRiskPreview", () => ({ useRiskPreview: () => ({ status: "idle" }) }));

import DigitalKeyboardDrawer from "@/components/DigitalKeyboardDrawer";
import { useAppStore } from "@/store/useAppStore";

const openBetFlow = vi.fn();

beforeEach(() => {
  openBetFlow.mockReset();
  parlayConfig.current = { minStake: 1, maxStake: null, currentMaxPayout: 0 };
  balanceRead.mockReturnValue({ data: 100_000_000n });
  useAppStore.setState({
    drawerOpen: true,
    drawerMatch: "Arsenal vs Hull City",
    drawerMatchId: "1",
    drawerMarket: "Arsenal",
    drawerOdds: 2_000_000,
    drawerSingleBlocked: false,
    bettingPaused: false,
    matches: [],
    openBetFlow,
  } as never);
});

/** The field takes 2 decimals, so the $0.01 default floor is unreachable by typing; the check
 *  matters once the engine serves a higher one (mocked here as $1). QA case 29: a single below the minimum stake is blocked before signing, with a message. */
describe("single bet minimum stake", () => {
  it("blocks Continue and says why when the stake is below the minimum", () => {
    render(<DigitalKeyboardDrawer />);
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "0.50" } });

    expect(screen.getByText(/Minimum stake is \$1\./i)).toBeTruthy();
    const button = screen.getByRole("button", { name: /^continue$/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(openBetFlow).not.toHaveBeenCalled();
  });

  it("lets a stake at the engine minimum through", () => {
    render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "1" } });

    expect(screen.queryByText(/Minimum stake is/i)).toBeNull();
    const button = screen.getByRole("button", { name: /^continue$/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(openBetFlow).toHaveBeenCalledTimes(1);
  });
});

describe("single bet wallet balance", () => {
  it("shows the balance error as the amount crosses the available balance in either direction", () => {
    balanceRead.mockReturnValue({ data: 250_000_000n });
    render(<DigitalKeyboardDrawer />);
    const field = screen.getByRole("textbox", { name: "Stake (USDC)" });

    fireEvent.change(field, { target: { value: "300" } });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Stake exceeds your available USDC balance/)).toBeVisible();

    fireEvent.change(field, { target: { value: "200" } });
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(/Stake exceeds your available USDC balance/)).toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();

    fireEvent.change(field, { target: { value: "250.01" } });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Deposit USDC" })).toBeEnabled();
  });

  it("shows the zero-balance message after the read resolves, even with an empty field", () => {
    balanceRead.mockReturnValue({ data: undefined });
    const { rerender } = render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    expect(screen.getByText("Checking USDC balance…")).toBeVisible();
    expect(screen.queryByText(/Your USDC balance is/)).toBeNull();

    balanceRead.mockReturnValue({ data: 0n });
    rerender(<DigitalKeyboardDrawer />);
    expect(screen.getByText(/Your USDC balance is/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Deposit USDC" })).toBeEnabled();
  });
});

describe("single bet maximum stake (QA #28)", () => {
  it("blocks Continue and names the limit when the stake is above the engine maximum", () => {
    parlayConfig.current = { minStake: 1, maxStake: 40, currentMaxPayout: 0 };
    render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "40.01" } });

    expect(screen.getByText("Maximum stake is $40.")).toBeVisible();
    const button = screen.getByRole("button", { name: /^continue$/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(openBetFlow).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "40" } });
    expect(screen.queryByText(/Maximum stake is/)).toBeNull();
    expect(screen.getByRole("button", { name: /^continue$/i })).toBeEnabled();
  });
});

describe("single bet over the payout cap (QA #27)", () => {
  beforeEach(() => {
    parlayConfig.current = { minStake: 1, maxStake: null, currentMaxPayout: 100 };
    useAppStore.setState({ drawerOdds: 3_000 } as never);
  });

  it("blocks a stake whose payout is over the cap and names the largest stake that fits", () => {
    render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "50" } });

    expect(screen.getByText("Max payout reached. Max stake at these odds is $33.33.")).toBeVisible();
    const button = screen.getByRole("button", { name: /^continue$/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(openBetFlow).not.toHaveBeenCalled();
  });

  it("lets a stake under the cap through", () => {
    render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "30" } });

    expect(screen.queryByText(/Max payout reached/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    expect(openBetFlow).toHaveBeenCalledTimes(1);
  });

  it("allows the suggested max stake itself", () => {
    render(<DigitalKeyboardDrawer />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "33.33" } });
    expect(screen.queryByText(/Max payout reached/)).toBeNull();
    expect(screen.getByRole("button", { name: /^continue$/i })).toBeEnabled();
  });
});

describe("single bet while the vault is paused (QA #53)", () => {
  it("shows the paused state instead of Continue", () => {
    useAppStore.setState({ bettingPaused: true } as never);
    render(<DigitalKeyboardDrawer />);
    expect(screen.queryByRole("button", { name: /^continue$/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Betting is paused" })).toBeDisabled();
  });
});
