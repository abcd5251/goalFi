/**
 * Whether a wallet may open a veGOAL lock.
 *
 * Mirrors the on-chain gate in `VeGoalLock.lock()` (goalfi-contracts @ 3a28d3d):
 *
 *   if (vault != address(0) && IERC20(vault).balanceOf(msg.sender) == 0) revert NotLp();
 *
 * Locking is exclusively an LP yield-acceleration path — a non-LP position can't exist,
 * so the Lock CTA has to be closed off before the wallet burns gas on a revert. Note the
 * gate only bites once the lock has been wired to a vault; unwired, the contract skips it.
 *
 * `increaseAmount` and `relock` are deliberately NOT gated — the contract doesn't gate
 * them either, so an LP who exits keeps the ability to manage the lock they already have.
 */

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export type LockEligibilityInput = {
  /** `VeGoalLock.vault()` — zero (or unread) means the LP gate is off. */
  lockVault: string | undefined;
  /** The wallet's gUSDC share balance, from `vault.balanceOf`. */
  lpShares: bigint | undefined;
};

export type LockEligibility = {
  /** True when the contract will actually run the LP check. */
  gateActive: boolean;
  /** True when the wallet holds vault shares. */
  isLp: boolean;
  /** False only when we can prove the contract would revert `NotLp`. */
  canLock: boolean;
};

export function deriveLockEligibility({ lockVault, lpShares }: LockEligibilityInput): LockEligibility {
  const gateActive = lockVault !== undefined && lockVault.toLowerCase() !== ZERO_ADDRESS;
  const isLp = lpShares !== undefined && lpShares > 0n;

  // Unknown shares are not proof of a non-LP: a pending or failed read must not lock the
  // user out of their own position. Let it through and let the revert speak.
  const canLock = !gateActive || lpShares === undefined || isLp;

  return { gateActive, isLp, canLock };
}
