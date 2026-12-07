/**
 * Lock-date formatting for the $Goal tab.
 *
 * The design renders expiry as `04 AGO, 2028` — a zero-padded day, an uppercase
 * three-letter month, then the year. "AGO" is the designer's own locale (agosto); this
 * renders the same shape with the abbreviation the surrounding English UI expects, since
 * every other string on the screen is English.
 */

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** `04 AUG, 2028` from a unix-seconds timestamp. Em-dash for a missing or bogus value. */
export function formatLockDate(unixSeconds: bigint | number | undefined): string {
  if (unixSeconds === undefined) return "—";

  const seconds = Number(unixSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";

  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "—";

  const day = String(date.getDate()).padStart(2, "0");
  return `${day} ${MONTHS[date.getMonth()]}, ${date.getFullYear()}`;
}

/**
 * Whole days from now until `end`, or `null` when there is no end.
 *
 * Rounds up, so a lock with 20 hours left reads "1 day" rather than "0 days" — the copy
 * it feeds ("expires in N days") should never undercount the time a user has left to act.
 */
export function daysUntil(
  end: bigint | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): number | null {
  if (end === undefined) return null;

  const remaining = Number(end) - nowSeconds;
  if (!Number.isFinite(remaining)) return null;

  return remaining <= 0 ? 0 : Math.ceil(remaining / 86_400);
}
