/**
 * The irreversible costs a vault principal withdrawal applies, in base units.
 *
 * Every field is derived from a source the withdraw sheet already reads — the veGOAL
 * auto-unlock preview (`previewAutoUnlock`), the MP accrual formula
 * (`multiplierPointsBurned`) and the wallet's still-vesting crisis positions. Nothing
 * here is a contract read of its own.
 *
 * A zero field means "nothing at stake", and `BeforeYouWithdrawScreen` omits its row
 * rather than rendering 0.00: a disclosure screen that lists costs the user is not
 * paying trains them to press through it.
 */
export type WithdrawImpact = {
  /** Locked $GOAL the withdrawal releases (`AutoUnlockPreview.unlockedGoal`). */
  unlockedGoal: bigint;
  /** Portion of `unlockedGoal` burned by the early-unlock penalty. */
  penaltyGoal: bigint;
  /** The penalty rate actually charged, in bps — the 10% cap after time decay. */
  penaltyBps: number;
  /** Multiplier Points destroyed by the proportional loyalty burn. */
  mpsBurned: bigint;
  /** Unclaimed crisis-rescue esGOAL wiped in full (§10.3). */
  crisisEsGoal: bigint;
  /**
   * The wallet's Tier 1 first-deposit award is still waiting on the weekly batch, which only
   * grants it if the wallet still holds vault shares (§9.1.2), and this withdrawal empties them. Carries no amount on purpose: none
   * has been decided, so the disclosure must not name one.
   */
  tier1AtRisk?: boolean;
};

/** The Tier 1 disclosure, shared by the withdraw sheet and its confirmation step. */
export const TIER1_WITHDRAW_NOTE =
  "Your first-deposit reward is decided at the next weekly batch, and only if you still have liquidity in the vault then. Withdrawing everything now means it won't be granted.";

/**
 * True when there is any irreversible cost worth interrupting the flow for.
 *
 * `penaltyBps` is deliberately not consulted: it is a rate, and with no lock to apply it
 * to there is nothing to disclose — an LP with no lock and no crisis position should not
 * be made to acknowledge an empty screen.
 */
export function hasWithdrawImpact(impact: WithdrawImpact): boolean {
  return (
    impact.unlockedGoal > 0n ||
    impact.mpsBurned > 0n ||
    impact.crisisEsGoal > 0n ||
    !!impact.tier1AtRisk
  );
}
