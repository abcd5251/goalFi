/**
 * Preview of the veGOAL auto-unlock that a vault withdrawal triggers.
 *
 * Withdrawing LP principal makes the vault call
 * `VeGoalLock.onLpPrincipalWithdrawn(user, ratioBps)`, which releases a *proportional*
 * slice of the lock and charges the decaying early-unlock penalty on that slice. There
 * is no separate user action and no way to opt out, so the withdraw sheet has to show
 * these numbers before the user confirms.
 *
 * Mirrors `VeGoalLock.onLpPrincipalWithdrawn` and `GoalFiVault_V6_1.executeSecureWithdraw`
 * (goalfi-contracts @ 3a28d3d) — integer math and flooring included:
 *
 *   ratioBps = min(10000, gross withdrawal * 10000 / current LP equity)   // vault, floored
 *   unlockAmount = lock.amount * ratioBps / 10000
 *   penalty      = unlockAmount * EARLY_UNLOCK_PENALTY_BPS * remaining / (10000 * total)
 *
 * The penalty is a 10% *cap* that decays linearly to zero at expiry — `remaining / total`
 * of the term left. An already-expired lock carries no penalty. The ratio is computed off
 * the client's share balance rather than on-chain equity, so treat the output as a close
 * estimate of what the vault will compute at execution time, not a guarantee.
 */

/** Share amounts within this tolerance of the full balance count as a full withdrawal. */
const FULL_WITHDRAWAL_EPSILON = 0.000001;

export type LockTerms = {
  amount: bigint;
  veAmount: bigint;
  start: bigint;
  end: bigint;
};

export type AutoUnlockPreview = {
  /** Slice of the lock that unlocks, in bps (10000 = the whole lock). */
  ratioBps: number;
  /** The penalty rate actually charged: the 10% cap decayed by remaining term, in bps. */
  effectivePenaltyBps: number;
  /** Locked $GOAL released from the lock, in base units. */
  unlockedGoal: bigint;
  /** Portion of `unlockedGoal` burned by the early-unlock penalty. */
  penaltyGoal: bigint;
  /** What actually reaches the wallet: `unlockedGoal - penaltyGoal`. */
  returnedGoal: bigint;
  /** veGOAL voting weight burned alongside the released principal. */
  veLost: bigint;
  /** True when the withdrawal unwinds the entire lock. */
  isFullUnlock: boolean;
};

export type AutoUnlockPreviewInput = {
  /** gUSDC shares being withdrawn. The vault ratios off the *gross* amount — the instant
   *  exit fee is charged on top and does not shrink the slice. */
  withdrawShares: number;
  /** The wallet's current withdrawable gUSDC equity. */
  equityShares: number;
  /** The wallet's lock, as read from `VeGoalLock.locks`. */
  lock: LockTerms | undefined;
  /** `VeGoalLock.EARLY_UNLOCK_PENALTY_BPS` — the 10% cap before time decay. */
  penaltyBps: number | undefined;
  /** Unix seconds; defaults to now. Injectable so the decay is testable. */
  nowSeconds?: number;
};

/**
 * The proportional slice of a lock that a withdrawal unwinds, in bps.
 * Floors like the vault's integer division, and clamps to a full unlock.
 */
export function withdrawalRatioBps(withdrawShares: number, equityShares: number): number {
  if (!(withdrawShares > 0)) return 0;
  // The vault treats zero equity as a full unlock (`equityBefore == 0 ? 10000`).
  if (!(equityShares > 0)) return 10000;
  if (withdrawShares >= equityShares - FULL_WITHDRAWAL_EPSILON) return 10000;
  return Math.floor((withdrawShares / equityShares) * 10000);
}

/**
 * The early-unlock penalty rate a lock currently carries, in bps: the contract's cap
 * decayed by how much of the term is left. Zero once the lock has expired.
 */
export function decayedPenaltyBps(
  lock: Pick<LockTerms, "start" | "end">,
  penaltyBps: number,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): number {
  const total = Number(lock.end - lock.start);
  const remaining = Number(lock.end) - nowSeconds;
  if (!(total > 0) || remaining <= 0) return 0;
  return (penaltyBps * Math.min(remaining, total)) / total;
}

/**
 * `null` when there is nothing to warn about — no lock, no amount entered, a dust slice
 * the contract would no-op on, or the penalty rate hasn't been read yet (better to show
 * no numbers than wrong ones).
 */
export function previewAutoUnlock({
  withdrawShares,
  equityShares,
  lock,
  penaltyBps,
  nowSeconds = Math.floor(Date.now() / 1000),
}: AutoUnlockPreviewInput): AutoUnlockPreview | null {
  if (!lock || lock.amount <= 0n) return null;
  if (penaltyBps === undefined || !Number.isFinite(penaltyBps)) return null;

  const ratioBps = withdrawalRatioBps(withdrawShares, equityShares);
  if (ratioBps <= 0) return null;

  const unlockedGoal = (lock.amount * BigInt(ratioBps)) / 10000n;
  // The contract bails on a dust ratio that rounds the slice to nothing.
  if (unlockedGoal <= 0n) return null;

  const total = lock.end - lock.start;
  const remaining = lock.end - BigInt(Math.floor(nowSeconds));
  const isExpired = total <= 0n || remaining <= 0n;

  const penaltyGoal = isExpired
    ? 0n
    : (unlockedGoal * BigInt(Math.round(penaltyBps)) * (remaining > total ? total : remaining)) /
      (10000n * total);

  return {
    ratioBps,
    effectivePenaltyBps: isExpired ? 0 : decayedPenaltyBps(lock, penaltyBps, nowSeconds),
    unlockedGoal,
    penaltyGoal,
    returnedGoal: unlockedGoal - penaltyGoal,
    veLost: (lock.veAmount * BigInt(ratioBps)) / 10000n,
    isFullUnlock: unlockedGoal >= lock.amount,
  };
}
