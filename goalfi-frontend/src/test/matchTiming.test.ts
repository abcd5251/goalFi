import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BETTING_LOCKDOWN_SEC,
  BETTING_WARNING_SEC,
  getBettingCloseUtc,
  getMsUntilBettingClose,
  getMsUntilKickoff,
  isBettingLocked,
  isBettingWarning,
  isKickoffPast,
  resolveEarliestKickoff,
} from "@/lib/matchTiming";

const NOW_SEC = 1_800_000_000;

describe("matchTiming", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_SEC * 1000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("locks at T-60 and warns from T-120", () => {
    expect(BETTING_LOCKDOWN_SEC).toBe(60);
    expect(BETTING_WARNING_SEC).toBe(120);
  });

  it("prefers the earliest kickoff of a parlay, including a 0 timestamp", () => {
    expect(resolveEarliestKickoff({ kickoffUtc: 500, earliestKickoff: 400 })).toBe(400);
    expect(resolveEarliestKickoff({ kickoffUtc: 500 })).toBe(500);
    expect(resolveEarliestKickoff({ kickoffUtc: 500, earliestKickoff: undefined })).toBe(500);
    // `??`, not `||`: a 0 earliest kickoff is still a value.
    expect(resolveEarliestKickoff({ kickoffUtc: 500, earliestKickoff: 0 })).toBe(0);
  });

  it("computes close time and remaining milliseconds against the clock", () => {
    const kickoff = NOW_SEC + 600;
    expect(getBettingCloseUtc(kickoff)).toBe(kickoff - 60);
    expect(getMsUntilKickoff(kickoff)).toBe(600_000);
    expect(getMsUntilBettingClose(kickoff)).toBe(540_000);
    expect(getMsUntilKickoff(NOW_SEC - 5)).toBe(-5_000);
  });

  it("treats kickoff as past from the exact second", () => {
    expect(isKickoffPast(NOW_SEC + 1)).toBe(false);
    expect(isKickoffPast(NOW_SEC)).toBe(true);
    expect(isKickoffPast(NOW_SEC - 1)).toBe(true);
  });

  it("warns only inside (0, 120s] before kickoff", () => {
    expect(isBettingWarning(NOW_SEC + 121)).toBe(false);
    expect(isBettingWarning(NOW_SEC + 120)).toBe(true);
    expect(isBettingWarning(NOW_SEC + 61)).toBe(true);
    expect(isBettingWarning(NOW_SEC + 1)).toBe(true);
    expect(isBettingWarning(NOW_SEC)).toBe(false);
    expect(isBettingWarning(NOW_SEC - 30)).toBe(false);
  });

  it("locks betting from exactly T-60, millisecond-accurate", () => {
    expect(isBettingLocked(NOW_SEC + 61)).toBe(false);
    expect(isBettingLocked(NOW_SEC + 60)).toBe(true);
    vi.setSystemTime(NOW_SEC * 1000 - 1);
    expect(isBettingLocked(NOW_SEC + 60)).toBe(false);
    expect(isBettingLocked(NOW_SEC - 3600)).toBe(true);
  });

  it("always locks a live match regardless of the clock", () => {
    expect(isBettingLocked(NOW_SEC + 86_400, true)).toBe(true);
    expect(isBettingLocked(NOW_SEC + 86_400, false)).toBe(false);
  });

  it.each([NaN, Infinity, -Infinity])("locks when the kickoff time is unknown (%s)", (kickoff) => {
    expect(isBettingLocked(kickoff)).toBe(true);
  });
});
