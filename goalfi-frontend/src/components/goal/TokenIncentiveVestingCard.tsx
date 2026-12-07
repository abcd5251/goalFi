import {
  CardFootnote,
  GOAL_GRADIENT,
  GoalCard,
  HeroRow,
  InfoButton,
  MutedButton,
  ProgressBar,
  ProgressCaption,
  SecondaryButton,
  VestScheduleRow,
  WarningNote,
} from "./goalUi";
import { formatVestPercent, type VestingProgress } from "@/lib/vestingProgress";

/** One esGOAL vesting track, as the cards need to render it. */
export type VestTrack = {
  /** Vester position id, for the claim write. */
  id: bigint;
  /** Formatted esGOAL still owed by this position. */
  amount: string;
  /** Original grant and currently claimable amount, used by the crisis state card. */
  totalAmount?: string;
  claimableAmount?: string;
  unvestedAmount?: string;
  /** `undefined` while `VEST_DURATION` is still being read. */
  progress: VestingProgress | undefined;
  /** True once nothing further is claimable from this position. */
  closed: boolean;
};

/**
 * TOKEN INCENTIVE — Figma 2892:5717. The `normal`-tag esGOAL grant and its 365-day unlock.
 *
 * Two routes out, and they are not symmetrical (whitepaper §5.6):
 *
 *  - **Claim now** — Option A, instant, and it burns the contract-configured share of what
 *    is still unvested. It is painted in `feedback/warning`, not green, and the burn is
 *    stated next to it rather than only inside the confirm sheet.
 *  - **Continue vesting** — Option B, the full amount over the remaining window.
 *
 * Once the position reaches 100% there is nothing left to burn, so the pair collapses into a
 * single gradient "Claim Now": offering an instant cash-out with a 0% penalty beside a
 * "continue" that has nothing left to continue would be two buttons for one outcome.
 *
 * With no track at all the card still renders its empty schedule — the wallet has accrued
 * nothing claimable yet, which is a real state, and the footnote says why rather than
 * leaving a dead pair of buttons unexplained.
 */
export const TokenIncentiveVestingCard = ({
  incentive,
  goalUsdPrice,
  instantPenaltyBps,
  busy,
  privacyMode,
  onClaimNow,
  onVest,
  onInfo,
}: {
  /** The `normal`-tag track, or `null` when the wallet has none. */
  incentive: VestTrack | null;
  goalUsdPrice: number | null;
  instantPenaltyBps: number | undefined;
  busy: boolean;
  privacyMode: boolean;
  onClaimNow: (track: VestTrack) => void;
  onVest: () => void;
  onInfo?: () => void;
}) => {
  const mask = (value: string) => (privacyMode ? "••••" : value);
  const tokenUsd = (amount: string) => {
    if (privacyMode) return "$••••";
    if (goalUsdPrice === null) return null;
    const tokens = Number(amount.replace(/,/g, ""));
    if (!Number.isFinite(tokens)) return null;
    return `$${(tokens * goalUsdPrice).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };
  const penaltyPercent =
    instantPenaltyBps === undefined
      ? null
      : `${(instantPenaltyBps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;

  const progress = incentive?.progress;
  const percent = progress?.percentUnlocked ?? 0;
  const elapsed = progress?.daysVested ?? 0;
  const totalDays = progress?.totalDays ?? 365;
  const complete = progress?.complete ?? false;

  return (
    <GoalCard
      ariaLabel="Token incentive vesting"
      gap={10}
      label="Token incentive"
      action={<InfoButton label="About token incentive vesting" onClick={onInfo} />}
    >
      {/* §5.1 requires Line ③ to be named a time-limited subsidy wherever it is shown. The
          card the pool lives on states it visibly; here it rides along for screen readers so
          the claim actions are never read without it. */}
      <p className="sr-only">
        Time-limited token subsidy from Sub-Ledger A, not platform yield. It stops once the
        pre-allocated pool is distributed.
      </p>

      <div className="flex w-full flex-col gap-[12px] pb-[8px]">
        <HeroRow
          value={
            incentive ? `${complete ? "" : "+ "}${mask(incentive.amount)}` : "0.00"
          }
          unit="esGoal"
          usd={incentive ? tokenUsd(incentive.amount) : "$0.00"}
          tone={incentive ? "lime" : "muted"}
        />

        <div className="flex w-full flex-col gap-[6px] px-[4px]">
          <VestScheduleRow
            elapsed={String(elapsed)}
            remaining={String(Math.max(0, totalDays - elapsed))}
            total={String(totalDays)}
            tone={progress ? "primary" : "muted"}
          />

          <ProgressBar percent={percent} tone="gradient" />

          {complete ? (
            <p className="w-full text-center font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
              100% Unlocked
            </p>
          ) : (
            <ProgressCaption
              unlocked={formatVestPercent(percent)}
              remaining={formatVestPercent(progress ? progress.percentRemaining : 100)}
            />
          )}
        </div>

        {complete && incentive ? (
          <button
            type="button"
            onClick={() => onClaimNow(incentive)}
            disabled={busy || incentive.closed}
            className="flex h-[36px] w-full items-center justify-center rounded-[8px] font-oxanium text-[16px] font-bold leading-[24px] text-[#071019] transition hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#4F545F] disabled:bg-none"
            style={{ backgroundImage: GOAL_GRADIENT }}
          >
            Claim Now
          </button>
        ) : incentive ? (
          // The vester has no function that exits a position that is already vesting:
          // `cashOutInstant` spends liquid wallet esGOAL. So an in-progress position offers no
          // early exit here; the 50% cash-out is on the esGOAL balance card, before vesting.
          <CardFootnote>
            Vesting in progress. Claim 100% when it completes. To cash out early at a
            {penaltyPercent ? ` ${penaltyPercent}` : ""} burn, use the esGOAL balance card before you start vesting.
          </CardFootnote>
        ) : (
          <>
            <div className="flex items-start gap-[12px]">
              <MutedButton onClick={() => {}} disabled className="flex-1">
                Claim now
              </MutedButton>
              <SecondaryButton onClick={onVest} disabled={busy} className="flex-1">
                Continue vesting
              </SecondaryButton>
            </div>

            <CardFootnote>
              Not claimable yet — vesting starts when the batch is published
            </CardFootnote>
          </>
        )}
      </div>
    </GoalCard>
  );
};

export default TokenIncentiveVestingCard;
