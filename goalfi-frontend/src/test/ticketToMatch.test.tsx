import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BetCard } from "@/components/BetCard";
import { uniquePickableMatches } from "@/components/MatchPickerDrawer";
import { signatureSecondsLeft } from "@/services/riskEngine";

const base = {
  type: "single" as const,
  match: "Arsenal vs Chelsea",
  selection: "Draw",
  odds: 2000,
  stake: 1_000_000n,
  potentialPayout: 2_000_000n,
  status: "pending" as const,
};

describe("ticket card → match (GOA-487)", () => {
  it("opens the match on a card tap and Order Detail on View Details, never both", () => {
    const onOpenMatch = vi.fn();
    const onViewDetails = vi.fn();
    render(<BetCard {...base} onOpenMatch={onOpenMatch} onViewDetails={onViewDetails} />);

    fireEvent.click(screen.getByRole("button", { name: /view details/i }));
    expect(onViewDetails).toHaveBeenCalledTimes(1);
    expect(onOpenMatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("link", { name: /open arsenal vs chelsea/i }));
    expect(onOpenMatch).toHaveBeenCalledTimes(1);
    expect(onViewDetails).toHaveBeenCalledTimes(1);
  });

  it("is not a link when the ticket carries no fixture id", () => {
    render(<BetCard {...base} onViewDetails={() => {}} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("lists each distinct match once, in ticket order", () => {
    expect(
      uniquePickableMatches([
        { matchId: "10", matchLabel: "A vs B" },
        { matchId: "11", matchLabel: "C vs D" },
        { matchId: "10", matchLabel: "A vs B" },
        { matchId: "12" },
      ]),
    ).toEqual([
      { matchId: "10", label: "A vs B" },
      { matchId: "11", label: "C vs D" },
      { matchId: "12", label: "Match #12" },
    ]);
  });
});

describe("signatureSecondsLeft (regression 2.10b)", () => {
  it("ignores a device clock that runs minutes fast", () => {
    // Engine signed at t=1000 with a 30s life; the phone thinks it is t=1300.
    const left = signatureSecondsLeft({ serverTime: 1000 }, 1030n, 5_000, 7_000, 1_300_000);
    expect(left).toBeCloseTo(28, 5);
  });

  it("counts time since the response from the monotonic clock", () => {
    expect(signatureSecondsLeft({ serverTime: 1000 }, 1030n, 0, 31_000)).toBeLessThan(0);
  });

  it("falls back to the device clock when the engine sends no serverTime", () => {
    expect(signatureSecondsLeft({}, 1030, 0, 0, 1_000_000)).toBeCloseTo(30, 5);
  });
});
