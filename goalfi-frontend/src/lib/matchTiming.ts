/** Seconds before kickoff when betting hard-locks (T-60). */
export const BETTING_LOCKDOWN_SEC = 60;

/** Seconds before kickoff when warning UI starts (T-120). */
export const BETTING_WARNING_SEC = 120;

export type KickoffSource = {
  earliestKickoff?: number;
  kickoffUtc: number;
};

export function resolveEarliestKickoff(source: KickoffSource): number {
  return source.earliestKickoff ?? source.kickoffUtc;
}

export function getBettingCloseUtc(earliestKickoff: number): number {
  return earliestKickoff - BETTING_LOCKDOWN_SEC;
}

export function getMsUntilKickoff(earliestKickoff: number): number {
  return earliestKickoff * 1000 - Date.now();
}

export function getMsUntilBettingClose(earliestKickoff: number): number {
  return getBettingCloseUtc(earliestKickoff) * 1000 - Date.now();
}

export function isKickoffPast(earliestKickoff: number): boolean {
  return getMsUntilKickoff(earliestKickoff) <= 0;
}

/** Warning window: within 2 minutes of kickoff, before hard lockdown. */
export function isBettingWarning(earliestKickoff: number): boolean {
  const msToKickoff = getMsUntilKickoff(earliestKickoff);
  return msToKickoff > 0 && msToKickoff <= BETTING_WARNING_SEC * 1000;
}

/** Fails closed: an unknown kickoff (NaN, ±Infinity) is locked, as `isBettingClosed` already does. */
export function isBettingLocked(earliestKickoff: number, isLive = false): boolean {
  if (isLive) return true;
  if (!Number.isFinite(earliestKickoff)) return true;
  return getMsUntilBettingClose(earliestKickoff) <= 0;
}
