import { GoalCard, GradientOutlineButton, HeroRow, MutedButton } from "./goalUi";

/**
 * ESGOAL BALANCE — Figma 2892:5824. esGOAL sitting loose in the wallet, with a Swap into
 * $GOAL.
 *
 * This is claimed-but-uncommitted esGOAL: `EsGoalToken.balanceOf`, i.e. a balance the holder
 * has taken from Sub-Ledger A but not yet put through the vester. The card only appears when
 * that balance is non-zero, matching the design (the screens without it are simply the
 * zero-balance case).
 *
 * "Swap" opens the 100% path — whitepaper §5.6 Option B, a 365-day per-second linear
 * unlock — because that is the only route that converts esGOAL to $GOAL at 1:1, which is
 * the rate the design's Swap sheet quotes. Option A (instant, with a burn) lives on the
 * token-incentive card's "Claim now", where the design puts its burn warning.
 */
export const EsGoalBalanceCard = ({
  balance,
  usdValue,
  busy,
  privacyMode,
  onSwap,
  onCashOut,
}: {
  balance: string;
  /** Formatted `$3.02`, or null when no price feed can convert the balance. */
  usdValue: string | null;
  busy: boolean;
  privacyMode: boolean;
  onSwap: () => void;
  /** Instant 50% cash-out of the liquid balance (`cashOutInstant`). */
  onCashOut?: () => void;
}) => (
  <GoalCard ariaLabel="esGOAL balance" label="esGoal balance">
    <HeroRow
      value={privacyMode ? "••••" : balance}
      unit="esGoal"
      usd={privacyMode ? "$••••" : usdValue}
      tone="lime"
    />

    <GradientOutlineButton onClick={onSwap} disabled={busy} className="w-full">
      Swap
    </GradientOutlineButton>
    {onCashOut && (
      <MutedButton onClick={onCashOut} disabled={busy} className="w-full">
        Claim now
      </MutedButton>
    )}
  </GoalCard>
);
