import {
  GoalSheet,
  SheetCancelButton,
  SheetDivider,
  SheetPrimaryButton,
  SheetSummary,
  SheetSummaryRow,
} from "./goalSheetUi";
import { WarningNote } from "@/components/goal/goalUi";
import { GOAL_DECIMALS } from "@/config/constants";
import { formatTokenDisplay } from "@/lib/tokenAmount";

/**
 * Swap — whitepaper §5.6 Option B, the patient path.
 *
 * This is the only route that converts esGOAL to $GOAL at 1:1, which is the rate the
 * design's Swap sheet quotes, so it maps to `EsGoalVester.startVesting(esAmount, false)`:
 * the full balance, released per-second over `VEST_DURATION`. The 50%-burn alternative is
 * Option A, and it lives on the REWARDS card's "Claim now" where the design puts its
 * warning.
 *
 * `crisis` is hardcoded false — §5.6 tags a grant at issuance and the flag is owner-driven,
 * so a holder-initiated vest is never a crisis grant.
 *
 * The design's sheet is just the receive row and two buttons. The vesting window is stated
 * alongside it because "you will receive 15.12 $Goal" with no timeframe reads as instant,
 * which is precisely the other option's behaviour.
 */
export const SwapEsGoalSheet = ({
  esAmount,
  vestDurationDays,
  busy,
  onClose,
  onConfirm,
}: {
  /** esGOAL balance being swapped, in base units. */
  esAmount: bigint;
  /** `VEST_DURATION` in whole days, or `undefined` while the read is in flight. */
  vestDurationDays: number | undefined;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) => (
  <GoalSheet title="Swap" onClose={onClose}>
    <div className="flex flex-col gap-[24px]">
      <SheetSummary active={esAmount > 0n}>
        <SheetSummaryRow
          label="You will receive"
          value={formatTokenDisplay(esAmount, GOAL_DECIMALS)}
          unit="$Goal"
          tone="green"
        />
      </SheetSummary>

      <WarningNote>
        {vestDurationDays !== undefined
          ? `Released linearly over ${vestDurationDays} days at 100% — no burn. Withdrawing LP principal during the window forfeits the unvested remainder.`
          : "Released linearly at 100% — no burn. Withdrawing LP principal during the window forfeits the unvested remainder."}
      </WarningNote>

      <div>
        <SheetDivider />
        <div className="flex flex-col gap-[12px]">
          <SheetPrimaryButton disabled={busy || esAmount <= 0n} onClick={onConfirm}>
            {busy ? "Confirming…" : "Confirm"}
          </SheetPrimaryButton>
          <SheetCancelButton onClick={onClose} />
        </div>
      </div>
    </div>
  </GoalSheet>
);
