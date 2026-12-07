import { useRef } from "react";
import {
  resolveEarliestKickoff,
  getBettingCloseUtc,
  isBettingWarning,
  isBettingLocked,
  BETTING_LOCKDOWN_SEC,
  type KickoffSource,
} from "@/lib/matchTiming";
import { formatCountdownClock, formatCountdownVerbose } from "@/lib/timeUtils";
import { useNowDerived } from "@/hooks/useNowTick";

/**
 * Whole seconds left until betting closes.
 *
 * Floored, so the rendered clock matches a raw-millisecond countdown to the second,
 * and clamped at kickoff because nothing this hook exposes changes after that — which
 * is what lets the shared clock stop waking locked cards altogether.
 */
function secondsUntilClose(closeMs: number, now: number): number {
  return Math.max(-BETTING_LOCKDOWN_SEC, Math.floor((closeMs - now) / 1000));
}

export function useKickoffCountdown(source: KickoffSource, isLive = false) {
  const earliestKickoff = resolveEarliestKickoff(source);
  const closeMs = getBettingCloseUtc(earliestKickoff) * 1000;

  // Read through a ref: the shared clock subscribes once, so the derivation has to
  // see the current kickoff rather than the one captured on the first render.
  const closeMsRef = useRef(closeMs);
  closeMsRef.current = closeMs;

  // One app-wide 1 Hz timer instead of an interval per card, and it only re-renders
  // this consumer when the second it displays actually changes.
  useNowDerived((now) => secondsUntilClose(closeMsRef.current, now));

  const msRemaining = Math.max(0, secondsUntilClose(closeMs, Date.now()) * 1000);

  return {
    earliestKickoff,
    msRemaining,
    countdownClock: formatCountdownClock(msRemaining),
    countdownLabel: formatCountdownVerbose(msRemaining),
    warning: isBettingWarning(earliestKickoff),
    locked: isBettingLocked(earliestKickoff, isLive) || msRemaining <= 0,
    showCountdown: msRemaining > 0 && !isLive,
  };
}
