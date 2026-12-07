import type { ParlayLeg } from "@/types/domain";

export type ParlayKickoffStatus =
  | { kind: "ok" }
  /** The earliest leg's betting window closes in `secondsLeft`. */
  | { kind: "closing"; leg: ParlayLeg; secondsLeft: number }
  /** Betting on `leg` has already closed (kickoff is inside the lock). */
  | { kind: "closed"; leg: ParlayLeg };

/** Warn from this far out; a stake can take a minute to review and sign. */
export const KICKOFF_WARNING_SECONDS = 5 * 60;

/**
 * Where the parlay stands against the pre-kickoff lock (V3.2 §2.6: betting closes
 * `closeBeforeKickoffSec` before kickoff). The engine refuses a closed leg at signing; this
 * tells the player first. Legs without a kickoff time are skipped — the engine still checks.
 */
export function parlayKickoffStatus(
  legs: readonly ParlayLeg[],
  nowSec: number,
  closeBeforeKickoffSec: number,
  warnWithinSeconds = KICKOFF_WARNING_SECONDS,
): ParlayKickoffStatus {
  let earliest: { leg: ParlayLeg; secondsLeft: number } | null = null;
  for (const leg of legs) {
    if (leg.kickoffTime === undefined) continue;
    const secondsLeft = leg.kickoffTime - closeBeforeKickoffSec - nowSec;
    if (!earliest || secondsLeft < earliest.secondsLeft) earliest = { leg, secondsLeft };
  }
  if (!earliest) return { kind: "ok" };
  if (earliest.secondsLeft <= 0) return { kind: "closed", leg: earliest.leg };
  if (earliest.secondsLeft <= warnWithinSeconds) return { kind: "closing", ...earliest };
  return { kind: "ok" };
}
