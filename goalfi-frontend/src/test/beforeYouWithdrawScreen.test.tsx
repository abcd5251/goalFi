import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BeforeYouWithdrawScreen } from "@/components/sheets/BeforeYouWithdrawScreen";
import { hasWithdrawImpact, type WithdrawImpact } from "@/lib/withdrawImpact";

/**
 * The "Before you withdraw" step (Figma 2458-10799) is the last thing between an LP and
 * an irreversible vault exit, so it has to state only costs the withdrawal actually
 * applies — a screen padded with 0.00 rows teaches the user to press through it.
 */

const GOAL = 10n ** 18n;

const impact = (over: Partial<WithdrawImpact> = {}): WithdrawImpact => ({
  unlockedGoal: 150n * GOAL,
  penaltyGoal: (1125n * GOAL) / 100n,
  penaltyBps: 750,
  mpsBurned: (9863n * GOAL) / 100n,
  crisisEsGoal: 180n * GOAL,
  ...over,
});

const renderScreen = (
  over: Partial<WithdrawImpact> = {},
  props: Partial<Parameters<typeof BeforeYouWithdrawScreen>[0]> = {},
) => {
  const handlers = {
    onBack: vi.fn(),
    onCancel: vi.fn(),
    onContinue: vi.fn(),
  };
  render(
    <BeforeYouWithdrawScreen
      impact={impact(over)}
      timing="now"
      {...handlers}
      {...props}
    />,
  );
  return handlers;
};

/** The value cell rendered beside a breakdown label. */
const row = (label: string) =>
  screen.getByText(label).parentElement?.lastElementChild?.textContent;

describe("BeforeYouWithdrawScreen", () => {
  it("quotes the design's four costs", () => {
    renderScreen();

    expect(screen.getByRole("heading", { name: "Before you withdraw" })).toBeInTheDocument();
    expect(row("$GOAL auto-unlocked:")).toBe("150$GOAL");
    expect(row("Unlock penalty:")).toBe("(7.5%)-11.25$GOAL");
    expect(row("MPs burned:")).toBe("-98.63MPs");
    expect(row("Rescue esGOAL forfeited:")).toBe("180esGOAL");
  });

  it("omits the rows whose cost this withdrawal does not carry", () => {
    // An LP with no lock burns no $GOAL and no points — only the crisis subsidy is at stake.
    renderScreen({ unlockedGoal: 0n, penaltyGoal: 0n, mpsBurned: 0n });

    expect(screen.queryByText("$GOAL auto-unlocked:")).toBeNull();
    expect(screen.queryByText("Unlock penalty:")).toBeNull();
    expect(screen.queryByText("MPs burned:")).toBeNull();
    expect(screen.getByText("Rescue esGOAL forfeited:")).toBeInTheDocument();
    // …and the heading copy stops promising a $GOAL unlock that will not happen.
    expect(screen.queryByText(/unlock a proportional share of your locked \$GOAL/)).toBeNull();
  });

  it("keeps the unlock rows on an expired lock, at a zero penalty", () => {
    // Free to unlock, but still a real unlock — dropping the row would hide it entirely.
    renderScreen({ penaltyGoal: 0n, penaltyBps: 0 });

    expect(row("Unlock penalty:")).toBe("(0%)-0$GOAL");
  });

  it("does not sign until the impact is acknowledged", () => {
    const { onContinue } = renderScreen();

    const proceed = screen.getByRole("button", { name: "Continue" });
    expect(proceed).toBeDisabled();
    fireEvent.click(proceed);
    expect(onContinue).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: /I understand the impact/i }));
    fireEvent.click(proceed);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("separates going back to edit from abandoning the withdrawal", () => {
    const { onBack, onCancel } = renderScreen();

    fireEvent.click(screen.getByRole("button", { name: /Back to the withdraw sheet/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("says the costs land immediately only on the instant channel", () => {
    renderScreen({}, { timing: "now" });
    expect(screen.getByText(/will be applied immediately/)).toBeInTheDocument();
  });

  it("defers the costs to release on the queued channel", () => {
    // A queued withdrawal unlocks nothing until release, and cancelling before then
    // leaves the lock whole — "immediately" would tell the LP they had already paid.
    renderScreen({}, { timing: "on-release" });

    expect(screen.queryByText(/will be applied immediately/)).toBeNull();
    expect(screen.getByText(/Once released in 24h/)).toBeInTheDocument();
    expect(screen.getByText(/your position is untouched/)).toBeInTheDocument();
  });

  it("locks the controls down while the transaction is in flight", () => {
    renderScreen({}, { isSubmitting: true });

    expect(screen.getByText("Submitting…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Back to the withdraw sheet/i })).toBeDisabled();
  });

  it("surfaces a failed submission without leaving the step", () => {
    renderScreen({}, { error: "Vault paused" });

    expect(screen.getByText("Vault paused")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Before you withdraw" })).toBeInTheDocument();
  });
});

describe("hasWithdrawImpact", () => {
  it("is true when any irreversible cost applies", () => {
    expect(hasWithdrawImpact(impact())).toBe(true);
    expect(hasWithdrawImpact(impact({ unlockedGoal: 0n, mpsBurned: 0n }))).toBe(true);
    expect(hasWithdrawImpact(impact({ crisisEsGoal: 0n, mpsBurned: 0n }))).toBe(true);
  });

  it("is false when there is nothing to disclose, so the step is skipped", () => {
    // A penalty rate alone is not a cost: with no lock there is nothing to apply it to.
    expect(
      hasWithdrawImpact({
        unlockedGoal: 0n,
        penaltyGoal: 0n,
        penaltyBps: 1000,
        mpsBurned: 0n,
        crisisEsGoal: 0n,
      }),
    ).toBe(false);
  });
});
