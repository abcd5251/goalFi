import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GoalBoostBanner } from "@/components/dashboard/GoalBoostBanner";

/**
 * The $GOAL row's three designed states — Figma 2494:11034 / 11043 / 11015.
 *
 * Two guarantees are worth holding onto here. The first is that an unknown balance is not
 * treated as an empty one: the row had a single gradient state and so invited a signed-out
 * visitor to stake, which the disabled treatment exists to stop. The second is that none of
 * the three states is a CTA to buy — every affordance leads to the $Goal tab.
 */

const TEASER = "Stake $GOAL for 2.5x Yield Boost!";
const MANAGE = /Manage Token & Staking/;

describe("GoalBoostBanner", () => {
  it("renders the disabled state, inert, while the balance is unknown", () => {
    const onOpenTokenTab = vi.fn();
    render(<GoalBoostBanner balance={null} masked={false} onOpenTokenTab={onOpenTokenTab} />);

    expect(screen.getByText(TEASER)).toBeTruthy();
    // No button at all: there is nothing useful to say about a wallet we cannot read.
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByText(TEASER));
    expect(onOpenTokenTab).not.toHaveBeenCalled();
  });

  it("invites staking only once the wallet is verifiably holding nothing", () => {
    const onOpenTokenTab = vi.fn();
    render(<GoalBoostBanner balance={0} masked={false} onOpenTokenTab={onOpenTokenTab} />);

    fireEvent.click(screen.getByText(TEASER));
    expect(onOpenTokenTab).toHaveBeenCalledTimes(1);
  });

  it("counts a fully locked position as holding, not as a wallet to pitch to", () => {
    render(
      <GoalBoostBanner balance={0} lockedBalance={1000} boost="1.80x" masked={false} onOpenTokenTab={() => {}} />,
    );

    expect(screen.queryByText(TEASER)).toBeNull();
    expect(screen.getByText("$GOAL Balance")).toBeTruthy();
    // The headline stays the WALLET balance; the lock shows up in the boost beside it.
    expect(screen.getByText("0.00")).toBeTruthy();
    expect(screen.getByText("1.80x")).toBeTruthy();
  });

  it("states the balance and the boost, and links to the tab rather than to a trade", () => {
    const onOpenTokenTab = vi.fn();
    render(
      <GoalBoostBanner balance={1500} boost="1.80x" masked={false} onOpenTokenTab={onOpenTokenTab} />,
    );

    expect(screen.getByText("1,500.00")).toBeTruthy();
    expect(screen.getByText("Current Boost")).toBeTruthy();
    // The only affordance manages the token; nothing here offers to buy it.
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toMatch(MANAGE);
    fireEvent.click(buttons[0]);
    expect(onOpenTokenTab).toHaveBeenCalledTimes(1);
  });

  it("em-dashes an unpriced boost and says why, rather than printing 1.0x", () => {
    render(
      <GoalBoostBanner
        balance={1500}
        boost={null}
        boostUnavailableReason="Awaiting $GOAL price feed."
        masked={false}
        onOpenTokenTab={() => {}}
      />,
    );

    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("Awaiting $GOAL price feed.")).toBeTruthy();
  });

  it("masks the balance under privacy mode but keeps the boost readable", () => {
    render(<GoalBoostBanner balance={1500} boost="1.80x" masked onOpenTokenTab={() => {}} />);

    expect(screen.queryByText("1,500.00")).toBeNull();
    expect(screen.getByText("••••")).toBeTruthy();
    expect(screen.getByText("1.80x")).toBeTruthy();
  });
});
