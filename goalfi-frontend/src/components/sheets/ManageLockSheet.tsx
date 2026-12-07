import { useMemo, useState } from "react";
import {
  AmountField,
  GoalSheet,
  LockPeriodPicker,
  SheetCancelButton,
  SheetConfirmButton,
  SheetDivider,
  SheetPrimaryButton,
  SheetSummary,
  SheetSummaryRow,
} from "./goalSheetUi";
import { MutedNote, WarningNote } from "@/components/goal/goalUi";
import { LOCK_YEARS, type LockYears, type VeGoalLock } from "@/hooks/useVeGoal";
import { GOAL_DECIMALS } from "@/config/constants";
import { applyBps, bpsToPercent, formatTokenAmount, formatTokenDisplay, formatTokenRounded, parseTokenAmount } from "@/lib/tokenAmount";
import { formatLockDate } from "@/lib/lockDate";
import { BOOST_PRORATA_NOTE, formatBoost, projectedBoostFromFactor } from "@/lib/boostMultiplier";
import { decayedPenaltyBps, previewAutoUnlock } from "@/lib/autoUnlockPreview";
import { accruedMultiplierPoints } from "@/lib/multiplierPoints";

const BALANCE_PRECISION = 6;

/** Manage Lock's two tabs. Exported so callers can open the sheet on the right one. */
export type ManageLockTab = "relock" | "unlock";

/**
 * Manage Lock — the two things a wallet can do to a live position.
 *
 * **Re-lock** tops the position up and/or extends its term. Whitepaper §5.3 forbids a
 * re-lock that pulls the unlock date *earlier* ("only permitted if the resulting unlock
 * date is on or after the current one"), since that would be a way to shrink the
 * early-unlock penalty, so a term that would shorten the lock is rejected here rather
 * than at the revert. On a live lock the tab opens on "Keep current end date": a plain
 * `increaseAmount` top-up that adds to the principal and leaves the unlock date where it is,
 * so an LP adding $GOAL never moves their end date without choosing a 1–4Y term themselves.
 *
 * **Unlock** is early exit. The contract's `earlyUnlock()` takes no arguments and always
 * releases the *whole* position — there is no partial early exit on-chain (the only
 * proportional unwind is the automatic one a vault withdrawal triggers). So the amount
 * field shows the full locked balance read-only instead of offering an edit that the
 * contract would silently widen to everything.
 */
export const ManageLockSheet = ({
  lock,
  balance,
  ratios,
  yearSeconds,
  penaltyBps,
  busy,
  initialTab = "relock",
  boostContext,
  expired = false,
  onClose,
  onRelock,
  onIncrease,
  onEarlyUnlock,
}: {
  lock: VeGoalLock;
  /** Spendable $GOAL available to add, in base units. */
  balance: bigint;
  ratios: Record<number, number | undefined>;
  yearSeconds: bigint | undefined;
  /** `EARLY_UNLOCK_PENALTY_BPS` — the 10% cap before time decay. */
  penaltyBps: number | undefined;
  busy: boolean;
  /**
   * Which tab to open on. The card's "Early unlock" button passes `"unlock"`; everything
   * that tops a lock up or extends it leaves the default.
   */
  initialTab?: ManageLockTab;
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
  /**
   * The lock's term has ended. `increaseAmount` reverts on an ended lock, so there is no
   * "keep current end date" option, and there is no early unlock to offer either — the card's
   * own "Withdraw $GOAL" returns the principal with no penalty.
   */
  expired?: boolean;
  onClose: () => void;
  onRelock: (addAmount: string, years: LockYears) => void;
  /**
   * Top the lock up and leave its end date alone — `increaseAmount` on its own. Without it the
   * sheet only offers the explicit 1–4Y re-lock.
   */
  onIncrease?: (addAmount: string) => void;
  onEarlyUnlock: () => void;
}) => {
  const [tab, setTab] = useState<ManageLockTab>(expired ? "relock" : initialTab);
  const [addAmount, setAddAmount] = useState("");
  // Adding $GOAL to a live lock defaults to keeping its end date: §5.3 lets the LP choose a
  // longer term, but nothing about a top-up should move the unlock date unless they do.
  const canKeepEnd = !expired && !!onIncrease;
  const [term, setTerm] = useState<LockYears | "keep">(canKeepEnd ? "keep" : 4);
  const keepEnd = canKeepEnd && term === "keep";
  const years: LockYears = term === "keep" ? 4 : term;

  const added = useMemo(() => {
    try {
      return parseTokenAmount(addAmount, GOAL_DECIMALS);
    } catch {
      return 0n;
    }
  }, [addAmount]);

  const ratioBps = ratios[years];
  const insufficient = added > balance;

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
  const newEnd = yearSeconds !== undefined
    ? nowSeconds + yearSeconds * BigInt(years)
    : undefined;
  // §5.3: a re-lock may never shorten the remaining term. Keeping the end date cannot.
  const shortensTerm = !keepEnd && newEnd !== undefined && newEnd < lock.end;

  // A top-up that keeps the end date is `increaseAmount` alone, which weights the added $GOAL
  // at the lock's own ratio pro-rated by the time left: amount × ratio × (end − now) /
  // (end − start) (VeGoalLock, goalfi-contracts #56). Same integer maths, so the preview
  // matches what the contract mints.
  const keepAddedVe =
    lock.end > nowSeconds && lock.end > lock.start
      ? (added * BigInt(lock.ratioBps) * (lock.end - nowSeconds)) / (10_000n * (lock.end - lock.start))
      : 0n;
  const keepVeAmount = lock.veAmount + keepAddedVe;

  // veGOAL weight the position would carry after the re-lock, at the new term's ratio.
  // Full ratio on the added $GOAL too: the contract's `increaseAmount` alone only grants
  // amount × ratio × timeLeft / term (goalfi-contracts #56), but this sheet always sends it
  // batched with `relock`, which re-weights the whole principal at ratioForYears(years).
  // A standalone top-up preview must use the prorated formula instead.
  const newVeAmount = ratioBps !== undefined ? applyBps(lock.amount + added, ratioBps) : undefined;

  const touched = keepEnd
    ? added > 0n
    : added > 0n || newEnd === undefined || newEnd !== lock.end;
  const projectedVe = keepEnd ? keepVeAmount : newVeAmount;
  // A re-lock replaces the veGOAL balance outright, so the projected weight is the NEW
  // veGOAL plus the MPs the wallet keeps — not the old balance plus a delta.
  const accruedMpTokens = Number(accruedMultiplierPoints(lock)) / 1e18;

  const projectedBoost = touched && !shortensTerm && projectedVe !== undefined
    ? projectedBoostFromFactor({
        factor: boostContext?.factor,
        weightTokens:
          boostContext?.mpTokens === undefined
            ? undefined
            : Number(projectedVe) / 1e18 + boostContext.mpTokens,
        goalUsdPrice: boostContext?.goalUsdPrice,
        principalUsd: boostContext?.principalUsd,
      })
    : undefined;

  const effectivePenaltyBps = penaltyBps !== undefined ? decayedPenaltyBps(lock, penaltyBps) : undefined;
  // Same integer maths as the contract (and as the LP-withdraw warning): rounding the
  // decayed rate to whole bps first would quote up to half a bp of principal off.
  const penaltyGoal = penaltyBps !== undefined
    ? previewAutoUnlock({ withdrawShares: 1, equityShares: 1, lock, penaltyBps })?.penaltyGoal ?? 0n
    : undefined;
  const returnedGoal = penaltyGoal !== undefined ? lock.amount - penaltyGoal : undefined;
  // Early exit burns the position, and MPs only exist while veGOAL does (§5.4).
  const mpsBurned = accruedMultiplierPoints(lock);

  return (
    <GoalSheet title="Manage Lock" onClose={onClose}>
      <div className="flex flex-col gap-[24px]">
        {/* ── Tabs ── */}
        <div className="flex items-center gap-0 overflow-hidden rounded-[8px]">
          <button
            type="button"
            onClick={() => setTab("relock")}
            aria-pressed={tab === "relock"}
            className={`flex h-[40px] flex-1 items-center justify-center rounded-l-[8px] font-oxanium text-[16px] font-semibold leading-[24px] transition ${
              tab === "relock"
                ? "bg-[#00E676] text-[#071019]"
                : "bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
            }`}
          >
            Re-lock
          </button>
          {!expired && (
            <button
              type="button"
              onClick={() => setTab("unlock")}
              aria-pressed={tab === "unlock"}
              className={`flex h-[40px] flex-1 items-center justify-center rounded-r-[8px] font-oxanium text-[16px] font-semibold leading-[24px] transition ${
                tab === "unlock"
                  ? "border border-[rgba(234,25,85,0.5)] bg-[rgba(234,25,85,0.12)] text-[#EA1955]"
                  : "bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
              }`}
            >
              Unlock
            </button>
          )}
        </div>

        {tab === "relock" ? (
          <>
            <div className="flex flex-col gap-[16px]">
              <AmountField
                label={keepEnd ? "Add $Goal" : "Add $Goal (optional)"}
                value={addAmount}
                onChange={setAddAmount}
                unit="$Goal"
                availableLabel={`${formatTokenDisplay(balance, GOAL_DECIMALS, BALANCE_PRECISION)} $Goal`}
                onMax={() => setAddAmount(formatTokenAmount(balance, GOAL_DECIMALS, BALANCE_PRECISION))}
              />

              {canKeepEnd && (
                <button
                  type="button"
                  onClick={() => setTerm("keep")}
                  aria-pressed={keepEnd}
                  className={`flex h-[48px] w-full flex-col items-center justify-center rounded-[8px] transition-all active:scale-[0.98] ${
                    keepEnd
                      ? "bg-[#00E676] text-[#071019]"
                      : "bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] hover:bg-[rgba(241,249,255,0.12)]"
                  }`}
                >
                  <span className="font-oxanium text-[16px] font-semibold leading-[24px]">
                    Keep current end date
                  </span>
                  <span className="font-oxanium text-[12px] font-normal leading-[18px]">
                    {formatLockDate(lock.end)}
                  </span>
                </button>
              )}

              <LockPeriodPicker
                label={canKeepEnd ? "Or re-lock for a new period" : "New lock period"}
                years={LOCK_YEARS}
                ratios={ratios}
                selected={keepEnd ? -1 : years}
                onSelect={(y) => setTerm(y as LockYears)}
              />
            </div>

            {keepEnd ? (
              <SheetSummary active={touched}>
                {/* `increaseAmount` adds to the principal and leaves `end` alone — the two
                    things this path promises, stated as before → after. */}
                <SheetSummaryRow
                  label="$GOAL locked"
                  value={`${formatTokenDisplay(lock.amount, GOAL_DECIMALS)} → ${formatTokenDisplay(lock.amount + added, GOAL_DECIMALS)}`}
                  unit="$Goal"
                  tone="lime"
                />
                <SheetSummaryRow
                  label="veGOAL"
                  value={`${formatTokenDisplay(lock.veAmount, GOAL_DECIMALS)} → ${formatTokenDisplay(keepVeAmount, GOAL_DECIMALS)}`}
                  unit="veGoal"
                  tone="lime"
                />
                <SheetSummaryRow
                  label="New Projected Boost"
                  value={formatBoost(projectedBoost)}
                  tone={projectedBoost === undefined ? "muted" : "lime"}
                />
                <SheetSummaryRow
                  label="Unlock date"
                  value={formatLockDate(lock.end)}
                  tone="lime"
                />
              </SheetSummary>
            ) : (
              <SheetSummary active={touched && !shortensTerm}>
                {/* Before/after veGOAL weight — the two figures the design puts side by side. */}
                <SheetSummaryRow
                  label="Total Locked"
                  value={formatTokenDisplay(lock.veAmount, GOAL_DECIMALS)}
                  unit="veGoal"
                  tone="lime"
                />
                <SheetSummaryRow
                  label="New Lock"
                  value={newVeAmount !== undefined ? formatTokenDisplay(newVeAmount, GOAL_DECIMALS) : "0.00"}
                  unit="veGoal"
                  tone={newVeAmount !== undefined ? "lime" : "muted"}
                />
                <SheetSummaryRow
                  label="New Projected Boost"
                  value={formatBoost(projectedBoost)}
                  tone={projectedBoost === undefined ? "muted" : "lime"}
                />
                <SheetSummaryRow
                  label="New Unlock date"
                  value={shortensTerm ? "—" : formatLockDate(newEnd)}
                  tone={shortensTerm ? "muted" : "lime"}
                />
              </SheetSummary>
            )}

            {/* Token doc §5.1 / §12.1: the 2.5x figure may never be quoted without saying it is
                a ceiling that pro-rates. `LockGoalSheet` already pairs the two; this sheet
                quotes the same `projectedBoostFromFactor` row and was missing it, which is
                worse here than there — an LP topping up an existing lock is sizing real money
                against a number they already half-trust. */}
            {projectedBoost !== undefined && <MutedNote>{BOOST_PRORATA_NOTE}</MutedNote>}

            {/* MPs have no on-chain accumulator — `multiplierPoints.ts` derives them from
                `locks(user).start`, and a re-lock resets `start`, so the displayed balance
                drops to zero. LP Setup V1.7 §VI only burns MPs on a *withdrawal or
                unstake*, so this is not a penalty the doc asks for — but until the engine
                accumulates MPs, the balance really is unrecoverable, and an LP topping up
                a lock should not discover that afterwards. */}
            {/* A top-up that keeps the end date leaves `start` alone, so MPs carry on. */}
            {!keepEnd && touched && !shortensTerm && accruedMpTokens > 0 && (
              <WarningNote>
                {`Re-locking restarts Multiplier Point accrual: your ${accruedMpTokens.toFixed(2)} MPs reset to zero and rebuild from today at the new weight.`}
              </WarningNote>
            )}

            {shortensTerm && (
              <WarningNote>
                A re-lock can't end earlier than your current unlock date
                {` (${formatLockDate(lock.end)})`}. Pick a longer term.
              </WarningNote>
            )}

            {insufficient && (
              <WarningNote>That is more $GOAL than this wallet holds.</WarningNote>
            )}

            <div>
              <SheetDivider />
              <div className="flex flex-col gap-[12px]">
                {keepEnd ? (
                  <SheetConfirmButton
                    disabled={busy || added <= 0n || insufficient}
                    onClick={() => onIncrease?.(addAmount)}
                  >
                    {busy ? "Confirming…" : "Confirm Add to Lock"}
                  </SheetConfirmButton>
                ) : (
                  <SheetConfirmButton
                    disabled={busy || shortensTerm || insufficient}
                    onClick={() => onRelock(addAmount, years)}
                  >
                    {busy ? "Confirming…" : "Confirm Re-Lock"}
                  </SheetConfirmButton>
                )}
                <SheetCancelButton onClick={onClose} />
              </div>
            </div>
          </>
        ) : (
          <>
            <AmountField
              label="Amount to unlock"
              value={formatTokenAmount(lock.amount, GOAL_DECIMALS, BALANCE_PRECISION)}
              unit="$Goal"
              availableLabel={`${formatTokenDisplay(lock.amount, GOAL_DECIMALS, BALANCE_PRECISION)} $Goal`}
              readOnly
            />

            <WarningNote>
              Early unlock applies a penalty based on remaining lock time, starts at{" "}
              {penaltyBps !== undefined ? bpsToPercent(penaltyBps) : "—"} and
              decreases as you approach your unlock date. It releases the whole position — the
              contract has no partial early exit.
            </WarningNote>

            <SheetSummary active={false}>
              <SheetSummaryRow
                label="Early unlock penalty"
                value={effectivePenaltyBps !== undefined ? bpsToPercent(effectivePenaltyBps) : "—"}
                tone="red"
              />
              <SheetSummaryRow
                label="MPs to be burned"
                value={formatTokenRounded(mpsBurned, GOAL_DECIMALS)}
                tone="red"
              />
            </SheetSummary>

            <div className="flex h-[44px] items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px]">
              <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#F1F9FF]">
                You will receive
              </p>
              <div className="flex items-baseline gap-[8px]">
                <p className="font-oxanium text-[16px] font-bold leading-[24px] text-[#D4FF00]">
                  {returnedGoal !== undefined ? formatTokenDisplay(returnedGoal, GOAL_DECIMALS) : "—"}
                </p>
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
                  $Goal
                </p>
              </div>
            </div>

            <div>
              <SheetDivider />
              <div className="flex flex-col gap-[12px]">
                <SheetPrimaryButton
                  disabled={busy || effectivePenaltyBps === undefined}
                  onClick={onEarlyUnlock}
                >
                  {busy ? "Confirming…" : "Confirm Early Unlock"}
                </SheetPrimaryButton>
                <SheetCancelButton onClick={onClose} />
              </div>
            </div>
          </>
        )}
      </div>
    </GoalSheet>
  );
};
