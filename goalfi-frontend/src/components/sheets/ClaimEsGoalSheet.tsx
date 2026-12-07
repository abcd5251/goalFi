import {
  GoalSheet,
  SheetCancelButton,
  SheetPrimaryButton,
  SheetSummary,
  SheetSummaryRow,
} from "./goalSheetUi";
import { WarningNote } from "@/components/goal/goalUi";
import { GOAL_DECIMALS } from "@/config/constants";
import { applyBps, bpsToPercent, formatTokenDisplay } from "@/lib/tokenAmount";
import { formatVestPercent, type VestingProgress } from "@/lib/vestingProgress";

/**
 * Claim now — whitepaper §5.6 Option A, the instant cash-out.
 *
 * `EsGoalVester.cashOutInstant(esAmount)` burns `INSTANT_PENALTY_BPS` of the position and
 * pays the remainder out immediately. The split is read from the contract rather than
 * assumed to be 50/50: §5.6 fixes it at 50%, and the deployed vester agrees, but a sheet
 * that quotes a burn should quote the one that will actually happen.
 *
 * One deliberate divergence from the Figma copy: the design labels the payout leg
 * "esGoal", but `cashOutInstant` transfers **$GOAL** — esGOAL is the burnt side of the
 * trade. Naming the wrong token on a screen whose whole purpose is a 50% haircut would
 * mislead about what the wallet ends up holding, so the unit here says $Goal.
 */
export const ClaimEsGoalSheet = ({
  esAmount,
  penaltyBps,
  progress,
  busy,
  onClose,
  onConfirm,
}: {
  /** esGOAL still owed by the position being cashed out, in base units. */
  esAmount: bigint;
  /** `INSTANT_PENALTY_BPS`, or `undefined` while the read is in flight. */
  penaltyBps: number | undefined;
  progress: VestingProgress | undefined;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) => {
  const fullyVested = progress?.complete === true;
  const burned = fullyVested ? 0n : penaltyBps !== undefined ? applyBps(esAmount, penaltyBps) : undefined;
  const received = fullyVested ? esAmount : burned !== undefined ? esAmount - burned : undefined;
  const formatClaimAmount = (value: bigint | undefined) => {
    if (value === undefined) return "—";
    const formatted = formatTokenDisplay(value, GOAL_DECIMALS);
    const fractionLength = formatted.split(".")[1]?.length ?? 0;
    return fractionLength >= 2
      ? formatted
      : `${formatted}${fractionLength === 0 ? "." : ""}${"0".repeat(2 - fractionLength)}`;
  };

  return (
    <GoalSheet title="Claim now" onClose={onClose}>
      <div
        className={`flex flex-col gap-[16px] ${
          fullyVested ? "min-h-[252px]" : "min-h-[359px]"
        }`}
      >
        {!fullyVested && (
          <WarningNote>
            {penaltyBps !== undefined
              ? `Claiming burns ${bpsToPercent(penaltyBps)} of your remaining esGOAL.`
              : "Claiming burns a share of your remaining esGOAL."}
          </WarningNote>
        )}

        <SheetSummary active={false}>
          <SheetSummaryRow
            label="You will receive"
            value={formatClaimAmount(received)}
            unit="$Goal"
            tone="green"
            emphasis
          />
          {!fullyVested && (
            <SheetSummaryRow
              label="Will be burned"
              value={formatClaimAmount(burned)}
              unit="esGoal"
              tone="red"
              emphasis
            />
          )}
        </SheetSummary>

        <div className="flex flex-col items-center gap-[4px]">
          <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
            Current vesting progress:
          </p>
          <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            {fullyVested ? (
              <span className="text-[#00E676]">100% Unlocked</span>
            ) : progress ? (
              <>
                <span className="text-[#00E676]">
                  {formatVestPercent(progress.percentUnlocked)}% unlocked
                </span>
                {` · ${formatVestPercent(progress.percentRemaining)}% remaining`}
              </>
            ) : (
              "—"
            )}
          </p>
        </div>

        <div className="mt-auto">
          <div className="flex flex-col gap-[12px]">
            <SheetPrimaryButton
              disabled={busy || esAmount <= 0n || (!fullyVested && penaltyBps === undefined)}
              onClick={onConfirm}
            >
              {busy ? "Confirming…" : "Confirm Claim"}
            </SheetPrimaryButton>
            <SheetCancelButton onClick={onClose} />
          </div>
        </div>
      </div>
    </GoalSheet>
  );
};
