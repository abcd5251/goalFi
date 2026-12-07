import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MyLockCard } from "@/components/goal/MyLockCard";

/**
 * Test case 85: "2.5x is described as a maximum, not a promise". The tile was labelled the
 * unreadable "Boost m", and nothing beside the number said it was a ceiling.
 */
const noop = vi.fn();
const props = {
  lockedGoal: "87.09",
  lockedUsd: "~$9.00",
  veGoal: "87.09",
  boost: "2.50x",
  multiplierPoints: "15.8",
  dailyMultiplierPoints: "0.24",
  expiryLabel: "27 AUG, 2030",
  lockTermYears: 4,
  ratio: "1.00",
  earlyUnlockPenaltyPercent: "10%",
  daysUntilExpiry: 1000,
  expired: false,
  hasLock: true,
  canLock: true,
  lockBlockedReason: "",
  busy: false,
  privacyMode: false,
  onLock: noop,
  onManage: noop,
  onEarlyUnlock: noop,
  onRelock: noop,
  onWithdraw: noop,
  onInfo: noop,
};

describe("MyLockCard boost tile", () => {
  it("labels the tile 'Boost' rather than a clipped fragment", () => {
    render(<MyLockCard {...props} />);
    expect(screen.getByText("Boost")).toBeTruthy();
    expect(screen.queryByText("Boost m")).toBeNull();
  });

  it("states 2.5x is a ceiling, not a guarantee", () => {
    render(<MyLockCard {...props} />);
    expect(screen.getByText(/capped at 2\.5x.*ceiling, not a guarantee/i)).toBeTruthy();
  });
});
