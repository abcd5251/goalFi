import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { Match } from "@/types/domain";
import { PrematchBettingClosesStrip } from "./PrematchBettingClosesStrip";

const now = Date.parse("2026-10-26T00:00:00Z");
const match = (fields: Partial<Match> = {}) => ({
  kickoffUtc: now / 1000 + 999999,
  bettingClosesAt: new Date(now + (83 * 3600 + 21 * 60 + 7) * 1000).toISOString(),
  bettingClosed: false,
  ...fields,
}) as Match;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });

it("counts down from the API deadline with days and padded seconds", () => {
  render(<PrematchBettingClosesStrip match={match()} />);
  expect(screen.getByText("3d 11h 21m 07s")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("3d 11h 21m 06s")).toBeInTheDocument();
});

it.each([
  { bettingClosed: true },
  { bettingClosesAt: null },
  { bettingClosesAt: undefined },
  { bettingClosesAt: "invalid" },
  { bettingClosesAt: new Date(now).toISOString() },
])("hides unavailable or closed countdowns: %j", (fields) => {
  const { container } = render(<PrematchBettingClosesStrip match={match(fields)} />);
  expect(container).toBeEmptyDOMElement();
});

it("rolls over from days to hours and hides at expiry", () => {
  const { rerender, container } = render(<PrematchBettingClosesStrip match={match({ bettingClosesAt: new Date(now + 86400000).toISOString() })} />);
  expect(screen.getByText("1d 0h 00m 00s")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(screen.getByText("23h 59m 59s")).toBeInTheDocument();
  rerender(<PrematchBettingClosesStrip match={match({ bettingClosesAt: new Date(Date.now() + 1000).toISOString() })} />);
  expect(screen.getByText("00m 01s")).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1000); });
  expect(container).toBeEmptyDOMElement();
});
