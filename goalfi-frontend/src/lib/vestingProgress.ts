/**
 * Vesting progress for the $Goal tab's REWARDS card — Whitepaper §5.6.
 *
 * Both esGOAL categories unlock over the same 365-day window, so both the "Token
 * Incentive" (Sub-Ledger A, `normal` tag) and "Crisis Rescue Subsidy" (`crisis` tag)
 * blocks read their `45/365 Days` / `12.3% unlocked · 87.7% remaining` line from here.
 * What differs between them is the *penalty*, not the schedule:
 *
 *  - normal tag: holder may cash out instantly for a fixed 50% burn (Option A), or wait
 *    the full 365 days for 100% (Option B).
 *  - crisis tag: no instant option at all. Withdrawing any USDC principal during the
 *    window burns 100% of the remaining balance, not a proportional slice.
 *
 * The duration is read from `EsGoalVester.VEST_DURATION` rather than hardcoded to 365, so
 * a contract-side change to the window doesn't silently leave the UI quoting the old one.
 */

const SECONDS_PER_DAY = 86_400n;

export type VestingProgress = {
  /** Whole days elapsed, capped at the vest duration — the numerator of "45/365". */
  daysVested: number;
  /** Total days in the window — the denominator. */
  totalDays: number;
  /** 0–100. Time-based, matching the contract's per-second linear release. */
  percentUnlocked: number;
  /** `100 - percentUnlocked`, so the two always sum to exactly 100 on screen. */
  percentRemaining: number;
  /** True once the full window has elapsed. */
  complete: boolean;
};

/**
 * Progress of one vest position.
 *
 * Returns `undefined` when the vester's `VEST_DURATION` hasn't been read yet — the card
 * shows a dash rather than a percentage derived from a guessed window.
 */
export function vestingProgress(
  position: { start: bigint },
  vestDurationSeconds: bigint | undefined,
  nowSeconds: bigint = BigInt(Math.floor(Date.now() / 1000)),
): VestingProgress | undefined {
  if (vestDurationSeconds === undefined || vestDurationSeconds <= 0n) return undefined;

  const elapsedRaw = nowSeconds - position.start;
  const elapsed = elapsedRaw < 0n ? 0n : elapsedRaw > vestDurationSeconds ? vestDurationSeconds : elapsedRaw;

  const totalDays = Number(vestDurationSeconds / SECONDS_PER_DAY);
  const daysVested = Number(elapsed / SECONDS_PER_DAY);

  // Percent tracks seconds, not the floored day count: at 45.9 days the contract has
  // released 12.58%, and quoting 12.33% off whole days would understate what is claimable.
  const percentUnlocked = (Number(elapsed) / Number(vestDurationSeconds)) * 100;

  return {
    daysVested,
    totalDays,
    percentUnlocked,
    percentRemaining: 100 - percentUnlocked,
    complete: elapsed >= vestDurationSeconds,
  };
}

/**
 * `00/365` — the day counter, zero-padded to two digits as the design shows it
 * (`00/365`, `12/365`, `45/365`). Padding to the denominator's full width instead would
 * render day 45 as "045".
 */
export function formatDaysVested(progress: VestingProgress | undefined): string {
  if (!progress) return "—";
  return `${String(progress.daysVested).padStart(2, "0")}/${progress.totalDays}`;
}

/** `12.3` — one decimal, the precision the design's percentages use. */
export function formatVestPercent(value: number): string {
  return value.toFixed(1);
}
