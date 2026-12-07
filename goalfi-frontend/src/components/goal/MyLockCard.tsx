import {
  CardFootnote,
  GoalCard,
  GradientButton,
  GradientOutlineButton,
  HeroRow,
  InfoButton,
  MutedNote,
  StatTile,
  StatTileRow,
  WarningNote,
} from "./goalUi";

/** Days left on a lock below which the design surfaces its "renew now" nudge. */
const EXPIRY_WARNING_DAYS = 7;

/**
 * LOCK STATUS — Figma 2861:3775. The veGOAL position, its Multiplier Points, and the
 * lifecycle action.
 *
 * Four states, all four in the design:
 *
 *  - **none**    nothing locked → a single "Lock $Goal" call to action, greyed until the
 *                wallet is actually eligible (§5.3 makes locking LP-only, and the
 *                contract's `lock()` reverts `NotLp` — so the gate is stated up front
 *                rather than discovered by paying gas). No expiry row and no lock term,
 *                because there is no lock for either to describe.
 *  - **active**  "Add to Lock" + "Early Unlock", the lock-term line, and the expiry row.
 *  - **expiring** same, plus the amber renew nudge inside `EXPIRY_WARNING_DAYS`.
 *  - **complete** the term has ended: "Re-lock" and "Withdraw $GOAL" side by side, the
 *                heading reads "Lock complete" and a neutral note says the principal comes
 *                back with no penalty. Not an error — the lock did what it was for. Weight
 *                is frozen, not auto-renewed (§5.3), which is why MPs show a total but the
 *                lock-term line drops its "+ today" accrual.
 *
 * The three tiles sit *below* the card as a sibling row, which is how Figma draws them —
 * they are a readout of the lock, not controls inside it.
 */
export const MyLockCard = ({
  lockedGoal,
  lockedUsd,
  veGoal,
  boost,
  multiplierPoints,
  dailyMultiplierPoints,
  expiryLabel,
  lockTermYears,
  ratio,
  earlyUnlockPenaltyPercent,
  daysUntilExpiry,
  expired,
  hasLock,
  canLock,
  lockBlockedReason,
  busy,
  privacyMode,
  onLock,
  onManage,
  onEarlyUnlock,
  onRelock,
  onWithdraw,
  onInfo,
}: {
  lockedGoal: string;
  lockedUsd: string | null;
  veGoal: string;
  boost: string | null;
  multiplierPoints: string;
  /** Formatted daily accrual, or `null` once the lock has stopped accruing. */
  dailyMultiplierPoints: string | null;
  expiryLabel: string;
  lockTermYears: number | null;
  ratio: string | null;
  earlyUnlockPenaltyPercent: string | null;
  daysUntilExpiry: number | null;
  expired: boolean;
  hasLock: boolean;
  canLock: boolean;
  lockBlockedReason: string;
  busy: boolean;
  privacyMode: boolean;
  onLock: () => void;
  onManage: () => void;
  onEarlyUnlock: () => void;
  onRelock: () => void;
  onWithdraw: () => void;
  onInfo: () => void;
}) => {
  const mask = (value: string) => (privacyMode ? "••••" : value);
  const expiringSoon =
    !expired && daysUntilExpiry !== null && daysUntilExpiry <= EXPIRY_WARNING_DAYS;
  const complete = hasLock && expired;

  const termLabel =
    lockTermYears === null ? "—" : `${lockTermYears} year${lockTermYears === 1 ? "" : "s"}`;

  return (
    <div className="flex w-full flex-col gap-[4px]">
      <GoalCard
        ariaLabel={complete ? "Lock complete" : "Lock status"}
        gap={8}
        label={complete ? "Lock complete" : "Lock status"}
        action={<InfoButton label="How locking and Multiplier Points work" onClick={onInfo} />}
      >
        <HeroRow
          value={mask(lockedGoal)}
          unit="$GOAL"
          usd={privacyMode ? "$••••" : lockedUsd}
        />

        {!hasLock ? (
          <>
            <GradientButton onClick={onLock} disabled={busy || !canLock} className="w-full">
              Lock $Goal
            </GradientButton>
            {!canLock && <WarningNote>{lockBlockedReason}</WarningNote>}
          </>
        ) : expired ? (
          <div className="flex items-center gap-[10px]">
            <GradientButton onClick={onRelock} disabled={busy} className="flex-1">
              Re-lock
            </GradientButton>
            <GradientOutlineButton onClick={onWithdraw} disabled={busy} className="flex-1">
              Withdraw $GOAL
            </GradientOutlineButton>
          </div>
        ) : (
          <div className="flex items-center gap-[10px]">
            <GradientButton onClick={onManage} disabled={busy} className="flex-1">
              Add to Lock
            </GradientButton>
            <GradientOutlineButton onClick={onEarlyUnlock} disabled={busy} className="flex-1">
              Early Unlock
            </GradientOutlineButton>
          </div>
        )}

        {hasLock && (
          <CardFootnote tone="primary">
            {`Lock term: ${termLabel}`}
            {ratio ? ` (ratio ${ratio})` : ""}
            {/* MPs accrue per second while the lock is live and stop dead when it expires,
                so the accrual rides on this line only while it is true. */}
            {dailyMultiplierPoints ? ` · +${mask(dailyMultiplierPoints)} MPs today` : ""}
          </CardFootnote>
        )}

        {hasLock && (
          <div className="flex h-[36px] w-full items-center justify-between rounded-[4px] bg-[rgba(0,207,255,0.1)] px-[8px]">
            <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
              {complete ? "Lock ended" : "Lock expires"}
            </p>
            <p className="font-oxanium text-[16px] font-normal leading-[24px] text-[#D4FF00]">
              {expiryLabel}
            </p>
          </div>
        )}

        {complete && (
          <MutedNote>
            Lock complete. Withdraw your $GOAL with no penalty, or re-lock to keep earning.
          </MutedNote>
        )}

        {expiringSoon && (
          <WarningNote>
            {daysUntilExpiry === 0
              ? "Your lock expires today. Renew now to keep your boost"
              : `Your lock expires in ${daysUntilExpiry} ${
                  daysUntilExpiry === 1 ? "day" : "days"
                }. Renew now to keep your boost`}
          </WarningNote>
        )}

        {hasLock && !expired && (
          <CardFootnote>
            {`Re-lock's new unlock date must be ≥ current date; early unlock deducts a ${
              earlyUnlockPenaltyPercent ?? "configured"
            } × remaining-days-ratio principal penalty`}
          </CardFootnote>
        )}
      </GoalCard>

      <StatTileRow>
        <StatTile label="Boost" value={mask(boost ?? "—")} />
        <StatTile label="veGOAL" value={mask(veGoal)} />
        <StatTile label="MPs accrued" value={mask(multiplierPoints)} />
      </StatTileRow>
      {/* 2.5x is the ceiling at a full 4-year lock, pro-rated down when the dividend pool
          can't cover every lock — never a promise (test case 85). */}
      <CardFootnote>Boost is capped at 2.5x — a ceiling, not a guarantee.</CardFootnote>
    </div>
  );
};
