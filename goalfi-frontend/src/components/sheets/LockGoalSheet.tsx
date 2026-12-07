import { useMemo, useState } from "react";
import {
  AmountField,
  GoalSheet,
  LockPeriodPicker,
  SheetCancelButton,
  SheetConfirmButton,
  SheetDivider,
  SheetSummary,
  SheetSummaryRow,
} from "./goalSheetUi";
import { MutedNote, WarningNote } from "@/components/goal/goalUi";
import { TierRewardNote } from "@/components/TierRewardNote";
import { LOCK_YEARS, type LockYears } from "@/hooks/useVeGoal";
import { GOAL_DECIMALS } from "@/config/constants";
import { applyBps, formatTokenAmount, formatTokenDisplay, parseTokenAmount } from "@/lib/tokenAmount";
import { formatLockDate } from "@/lib/lockDate";
import { BOOST_PRORATA_NOTE, formatBoost, projectedBoostFromFactor } from "@/lib/boostMultiplier";

/** Decimals the Max button fills. Matches the staking card's spendable-balance precision. */
const BALANCE_PRECISION = 6;

/**
 * Lock $Goal — opens a fresh veGOAL position via `VeGoalLock.lock(amount, years)`.
 *
 * The veGOAL preview is the contract's own arithmetic (`amount × ratioForYears(y) / 1e4`),
 * so what the sheet quotes is what the position will hold. Projected Boost is quoted off
 * the risk-engine's own `Factor` (see `projectedBoostFromFactor`), which keeps it on the
 * same basis as the live multiplier on the $Goal card. It still falls back to "—" when a
 * feed is missing — a guessed multiplier is exactly the number an LP would size a
 * four-year commitment against.
 */
export const LockGoalSheet = ({
  balance,
  ratios,
  yearSeconds,
  busy,
  boostContext,
  wallet,
  onClose,
  onConfirm,
}: {
  /** Spendable $GOAL, in base units. */
  balance: bigint;
  /** Whose Sub-Ledger A tier position to read for the Tier 2A reward note. */
  wallet?: `0x${string}`;
  /** veGOAL ratio in bps per term, from `ratioForYears`. */
  ratios: Record<number, number | undefined>;
  /** `VeGoalLock.YEAR()` in seconds, for an exact expiry preview. */
  yearSeconds: bigint | undefined;
  busy: boolean;
  /**
   * Inputs for the Projected Boost row: the engine's `Factor`, this wallet's current MPs,
   * the $GOAL price and the LP principal. Undefined members make the row fall back to the
   * design's em-dash rather than a guessed multiplier.
   */
  boostContext?: {
    factor: number | undefined;
    /** Accrued Multiplier Points, token units — carried across a re-lock's new veGOAL. */
    mpTokens: number | undefined;
    /** veGOAL held today, token units. */
    veTokens: number | undefined;
    goalUsdPrice: number | undefined;
    principalUsd: number | undefined;
  };
  onClose: () => void;
  onConfirm: (amount: string, years: LockYears) => void;
}) => {
  const [amount, setAmount] = useState("");
  const [years, setYears] = useState<LockYears>(4);

  const parsed = useMemo(() => {
    try {
      return parseTokenAmount(amount, GOAL_DECIMALS);
    } catch {
      return 0n;
    }
  }, [amount]);

  const ratioBps = ratios[years];
  const vePreview = ratioBps !== undefined ? applyBps(parsed, ratioBps) : undefined;
  const insufficient = parsed > balance;
  const hasAmount = parsed > 0n;

  // The pending lock's veGOAL is the weight this projection adds.
  // A fresh lock adds `vePreview` on top of whatever weight the wallet already carries.
  const projectedBoost = hasAmount && vePreview !== undefined
    ? projectedBoostFromFactor({
        factor: boostContext?.factor,
        weightTokens:
          boostContext?.veTokens === undefined || boostContext?.mpTokens === undefined
            ? undefined
            : boostContext.veTokens + boostContext.mpTokens + Number(vePreview) / 1e18,
        goalUsdPrice: boostContext?.goalUsdPrice,
        principalUsd: boostContext?.principalUsd,
      })
    : undefined;

  const expiry = yearSeconds !== undefined
    ? BigInt(Math.floor(Date.now() / 1000)) + yearSeconds * BigInt(years)
    : undefined;

  return (
    <GoalSheet title="Lock $Goal" onClose={onClose}>
      <div className="flex flex-col gap-[24px]">
        <div className="flex flex-col gap-[16px]">
          <AmountField
            value={amount}
            onChange={setAmount}
            unit="$Goal"
            availableLabel={`${formatTokenDisplay(balance, GOAL_DECIMALS, BALANCE_PRECISION)} $Goal`}
            onMax={() => setAmount(formatTokenAmount(balance, GOAL_DECIMALS, BALANCE_PRECISION))}
            autoFocus
          />

          <LockPeriodPicker
            label="Lock period"
            years={LOCK_YEARS}
            ratios={ratios}
            selected={years}
            onSelect={(y) => setYears(y as LockYears)}
          />
        </div>

        <SheetSummary active={hasAmount}>
          <SheetSummaryRow
            label="You receive"
            value={vePreview !== undefined && hasAmount ? formatTokenDisplay(vePreview, GOAL_DECIMALS) : "0.00"}
            unit="veGoal"
            tone={hasAmount ? "lime" : "muted"}
          />
          <SheetSummaryRow
            label="Projected Boost"
            value={formatBoost(projectedBoost)}
            tone={projectedBoost === undefined ? "muted" : "lime"}
          />
          <SheetSummaryRow
            label="Lock expires"
            value={hasAmount ? formatLockDate(expiry) : "—"}
            tone={hasAmount ? "lime" : "muted"}
          />
        </SheetSummary>

        {/* §5.1: the projected boost may never be quoted without this — an LP sizing a
            multi-year lock against "2.50x" has to know the figure is pro-rated when
            network-wide demand outruns the dividend pool. */}
        {projectedBoost !== undefined && <MutedNote>{BOOST_PRORATA_NOTE}</MutedNote>}

        {amount.trim() !== "" && !hasAmount && (
          <WarningNote>Enter an amount greater than 0 $GOAL to lock.</WarningNote>
        )}

        {insufficient && (
          <WarningNote>
            That is more $GOAL than this wallet holds — the lock would revert.
          </WarningNote>
        )}

        {/* Line ③'s first-lock reward (§9.1.3). Renders nothing unless the programme is
            producing and Tier 2A still has pool room — see TierRewardNote. */}
        <TierRewardNote wallet={wallet} tier="tier2" />

        <div>
          <SheetDivider />
          <div className="flex flex-col gap-[12px]">
            <SheetConfirmButton
              disabled={busy || !hasAmount || insufficient}
              onClick={() => onConfirm(amount, years)}
            >
              {busy ? "Confirming…" : `Confirm Lock for ${years}Y`}
            </SheetConfirmButton>
            <SheetCancelButton onClick={onClose} />
          </div>
        </div>
      </div>
    </GoalSheet>
  );
};
