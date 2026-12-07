import { AlertTriangle, ChevronLeft, Info, Loader2 } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { bpsToPercent, formatTokenDisplay, formatTokenRounded } from "@/lib/tokenAmount";
import { GOAL_DECIMALS } from "@/config/constants";
import { useState } from "react";
import { TIER1_WITHDRAW_NOTE, type WithdrawImpact } from "@/lib/withdrawImpact";

interface BeforeYouWithdrawScreenProps {
  impact: WithdrawImpact;
  /**
   * When the costs land. The instant channel applies them in the same transaction; a
   * queued withdrawal defers them to release in 24h and a cancellation before then
   * leaves the lock whole — so the "immediately" copy would be a lie on that channel.
   */
  timing: "now" | "on-release";
  /** Return to the withdraw sheet with the amount and channel still filled in. */
  onBack: () => void;
  /** Abandon the withdrawal entirely. */
  onCancel: () => void;
  /** Fire the withdrawal. Only reachable once the impact is acknowledged. */
  onContinue: () => void;
  isSubmitting?: boolean;
  error?: string | null;
}

/** One label/value line in the impact breakdown. Divided except for the last row. */
const ImpactRow = ({
  label,
  value,
  unit,
  note,
  last = false,
}: {
  label: string;
  value: string;
  unit: string;
  note?: string;
  last?: boolean;
}) => (
  <div
    className={`flex h-9 w-full items-center justify-between py-1 ${
      last ? "" : "border-b border-[rgba(241,249,255,0.07)]"
    }`}
  >
    <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
      {label}
    </span>
    <div className="flex items-center gap-1">
      {note && (
        <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
          {note}
        </span>
      )}
      <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
        {value}
      </span>
      <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#9FBAD4]">
        {unit}
      </span>
    </div>
  </div>
);

/**
 * The confirmation step between entering a vault withdrawal and signing it.
 *
 * Withdrawing LP principal unlocks a slice of the veGOAL lock, burns the early-unlock
 * penalty on it, burns the same share of Multiplier Points and wipes any still-vesting
 * crisis esGOAL. None of it is reversible and none of it is opt-out, so the amounts get
 * a screen of their own and a single acknowledgement before the transaction goes out.
 */
export const BeforeYouWithdrawScreen = ({
  impact,
  timing,
  onBack,
  onCancel,
  onContinue,
  isSubmitting = false,
  error,
}: BeforeYouWithdrawScreenProps) => {
  useScrollLock(true);

  const [acknowledged, setAcknowledged] = useState(false);
  const canContinue = acknowledged && !isSubmitting;

  const rows = [
    impact.unlockedGoal > 0n && {
      label: "$GOAL auto-unlocked:",
      value: formatTokenDisplay(impact.unlockedGoal, GOAL_DECIMALS),
      unit: "$GOAL",
    },
    impact.unlockedGoal > 0n && {
      label: "Unlock penalty:",
      note: `(${bpsToPercent(impact.penaltyBps)})`,
      value: `-${formatTokenDisplay(impact.penaltyGoal, GOAL_DECIMALS)}`,
      unit: "$GOAL",
    },
    impact.mpsBurned > 0n && {
      label: "MPs burned:",
      // Display-only statistic, so round rather than truncate — 0.9863 MPs is "0.99".
      value: `-${formatTokenRounded(impact.mpsBurned, GOAL_DECIMALS)}`,
      unit: "MPs",
    },
    impact.crisisEsGoal > 0n && {
      label: "Rescue esGOAL forfeited:",
      value: formatTokenDisplay(impact.crisisEsGoal, GOAL_DECIMALS),
      unit: "esGOAL",
    },
  ].filter(Boolean) as { label: string; value: string; unit: string; note?: string }[];

  return (
    <div
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain"
      style={{
        background:
          "linear-gradient(156.93deg, rgb(19, 40, 63) 0%, rgb(7, 15, 24) 54.709%)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Before you withdraw"
    >
      <div className="mx-auto w-full max-w-[430px] px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.875rem+env(safe-area-inset-top,0px))]">
        <button
          type="button"
          onClick={onBack}
          disabled={isSubmitting}
          className="flex items-center gap-1 text-[#9FBAD4] transition-colors hover:text-[#F1F9FF] disabled:opacity-50"
          aria-label="Back to the withdraw sheet"
        >
          <ChevronLeft className="size-[18px]" />
          <span className="font-oxanium text-[14px] font-semibold leading-[22px]">Back</span>
        </button>

        <div className="mt-[52px] flex flex-col items-center gap-10">
          {/* Heading */}
          <div className="flex w-full max-w-[281px] flex-col items-center gap-4 text-center">
            <h1 className="font-oxanium text-[24px] font-medium leading-9 text-[#FF9500]">
              Before you withdraw
            </h1>
            <p className="font-oxanium text-[12px] font-normal leading-[18px] text-white">
              {impact.unlockedGoal > 0n
                ? "Withdrawing USDC will automatically unlock a proportional share of your locked $GOAL."
                : rows.length > 0
                  ? "Withdrawing USDC will burn a proportional share of the rewards this position has accrued."
                  : "Withdrawing USDC now can affect a reward that has not been granted yet."}
            </p>
          </div>

          {/* Impact breakdown */}
          <div className="flex w-full flex-col items-center gap-4 px-3">
            <p className="w-full font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
              Please review the impact below before confirming.
            </p>

            {rows.length > 0 && (
              <div className="flex w-full flex-col items-center gap-2 rounded-[10px] border-[0.502px] border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] px-3 py-2">
                {rows.map((row, i) => (
                  <ImpactRow key={row.label} {...row} last={i === rows.length - 1} />
                ))}
              </div>
            )}

            {impact.tier1AtRisk && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(255,149,0,0.1)] px-3.5 py-3">
                <Info className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                  {TIER1_WITHDRAW_NOTE}
                </p>
              </div>
            )}

            {rows.length > 0 && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(255,149,0,0.1)] px-3.5 py-3">
                <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#FF9500]">
                  {timing === "now"
                    ? "This action is irreversible. Once confirmed, the penalty and burns will be applied immediately."
                    : "Once released in 24h, the penalty and burns are irreversible. Cancel the queued withdrawal before then and your position is untouched."}
                </p>
              </div>
            )}

            {error && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
                <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">
                  {error}
                </p>
              </div>
            )}
          </div>

          {/* Acknowledgement + actions */}
          <div className="flex w-full flex-col gap-3">
            <label className="flex cursor-pointer items-center gap-2 px-2">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                disabled={isSubmitting}
                className="size-4 shrink-0 accent-[#00E676]"
              />
              <span className="font-oxanium text-[16px] font-normal leading-6 text-white">
                I understand the impact
              </span>
            </label>

            <button
              type="button"
              onClick={onContinue}
              disabled={!canContinue}
              className={`flex h-[54px] w-full items-center justify-center gap-2 rounded-[10px] font-oxanium text-[16px] font-bold leading-6 transition ${
                canContinue
                  ? "bg-[#00E676] text-[#071019] shadow-[0_0_2px_rgba(0,230,118,0.6),0_0_4px_rgba(0,230,118,0.4)]"
                  : "cursor-not-allowed bg-[#4F545F] text-[#071019]"
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  Submitting…
                </>
              ) : (
                "Continue"
              )}
            </button>

            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="w-full rounded-[10px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] py-[15px] font-oxanium text-[16px] font-bold leading-6 text-[#00E676] disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
