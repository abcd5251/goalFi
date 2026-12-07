/**
 * Multiplier Points (MPs) — Whitepaper §5.4.
 *
 *   Daily new MPs = veGOAL balance × 0.27397%   (100% APR, linear accrual, not compounding)
 *
 * MPs are NOT a contract. There is no `multiplierPoints()` anywhere in VeGoalLock or the
 * vault, and the risk-engine profile payload carries no MP field — so this is the only
 * source of the number the UI shows. It is derived entirely from data that *is* on-chain:
 * `VeGoalLock.locks(user)` gives `veAmount`, `start` and `end`, which is everything the
 * formula needs.
 *
 * Two consequences of "requires holding veGOAL (i.e. an active lock)" (§5.4):
 *
 *  - Accrual is clamped to the lock window. An expired lock has its weight *frozen*, not
 *    auto-renewed (§5.3), so MPs stop growing at `end` rather than running on forever —
 *    that's why an expired position shows a total but no "+ today".
 *  - Unlocked $GOAL produces zero MPs, which falls out for free: no lock means no
 *    `veAmount`, so the accrual is 0.
 *
 * MPs inherit `veAmount`'s decimals (18) so callers can format them with the same
 * `formatTokenDisplay` helpers as every other token amount.
 */

/**
 * The daily rate as an exact rational: 0.27397% = 27397 / 1e7.
 *
 * Kept as the whitepaper's literal decimal rather than the `1/365` it approximates —
 * §5.4 is the spec, and the two differ in the 6th significant figure. Integer math
 * throughout, because `veAmount` is an 18-decimal bigint and float would round it.
 */
export const MP_DAILY_RATE_NUMERATOR = 27397n;
export const MP_DAILY_RATE_DENOMINATOR = 10_000_000n;

const SECONDS_PER_DAY = 86_400n;

/** The lock fields MP accrual reads, as returned by `VeGoalLock.locks`. */
export type MultiplierPointsLock = {
  veAmount: bigint;
  start: bigint;
  end: bigint;
};

/** Seconds a lock has actually been accruing: elapsed since `start`, frozen at `end`. */
export function accrualSeconds(
  lock: MultiplierPointsLock,
  nowSeconds: bigint = BigInt(Math.floor(Date.now() / 1000)),
): bigint {
  if (lock.end <= lock.start) return 0n;
  const capped = nowSeconds > lock.end ? lock.end : nowSeconds;
  if (capped <= lock.start) return 0n;
  return capped - lock.start;
}

/**
 * MPs accumulated so far, in `veAmount`'s base units.
 *
 * Accrual is per-second rather than per-whole-day: the whitepaper's rate is linear and
 * non-compounding, so prorating within a day is the same line, and a card that only
 * ticked at midnight would sit visibly stale against the "+ today" figure beside it.
 */
export function accruedMultiplierPoints(
  lock: MultiplierPointsLock | undefined,
  nowSeconds?: bigint,
): bigint {
  if (!lock || lock.veAmount <= 0n) return 0n;

  const elapsed = accrualSeconds(lock, nowSeconds);
  if (elapsed <= 0n) return 0n;

  return (
    (lock.veAmount * MP_DAILY_RATE_NUMERATOR * elapsed) /
    (MP_DAILY_RATE_DENOMINATOR * SECONDS_PER_DAY)
  );
}

/**
 * MPs this lock earns over a full day at its current weight — the card's "+ ~0.99 Today".
 *
 * Zero once the lock has expired, matching the frozen-weight rule: the design shows a
 * bare em-dash there rather than a number that would never actually arrive.
 */
export function dailyMultiplierPoints(
  lock: MultiplierPointsLock | undefined,
  nowSeconds: bigint = BigInt(Math.floor(Date.now() / 1000)),
): bigint {
  if (!lock || lock.veAmount <= 0n) return 0n;
  if (lock.end <= nowSeconds) return 0n;

  return (lock.veAmount * MP_DAILY_RATE_NUMERATOR) / MP_DAILY_RATE_DENOMINATOR;
}

/** True while the lock is still accruing — drives whether "+ today" renders at all. */
export function isAccruing(
  lock: MultiplierPointsLock | undefined,
  nowSeconds: bigint = BigInt(Math.floor(Date.now() / 1000)),
): boolean {
  return !!lock && lock.veAmount > 0n && lock.end > nowSeconds;
}

/**
 * MPs destroyed by a withdrawal that takes `ratioBps` of the position's equity.
 *
 * The vault hands `VeGoalLock` the same ratio it hands the MP burn, so a partial exit
 * keeps the rest of the points rather than wiping the balance (see
 * `WithdrawLiquiditySheet`'s loyalty-penalty copy). Derived from `accruedMultiplierPoints`
 * because MPs are not a contract balance — there is nothing on-chain to read the burn from.
 */
export function multiplierPointsBurned(
  lock: MultiplierPointsLock | undefined,
  ratioBps: number,
  nowSeconds?: bigint,
): bigint {
  if (!(ratioBps > 0)) return 0n;
  const accrued = accruedMultiplierPoints(lock, nowSeconds);
  const capped = ratioBps > 10000 ? 10000 : ratioBps;
  return (accrued * BigInt(Math.round(capped))) / 10000n;
}
