import { RetryNotice } from "@/components/RetryNotice";
import { formatBatchTime, tierPositionView, type TierView } from "@/lib/tierPosition";
import type { EsGoalPositionResponse, Line3StatusResponse } from "@/services/riskEngine";
import { Divider, GoalCard, InfoButton } from "./goalUi";

const TIER_NOTE: Record<TierView["key"], string> = {
  tier1: "Granted once on your first LP deposit above the program threshold.",
  tier2:
    "Granted once on your first qualifying $GOAL lock (minimum 500 USDC equivalent, term ≥ 1 year).",
};

const ENDED_NOTE: Record<TierView["key"], string> = {
  tier1: "This bonus is no longer available, the 15M pool has been fully distributed.",
  tier2: "This bonus is no longer available, the 30M pool has been fully distributed.",
};

function amount(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function TierStatus({ tier, masked }: { tier: TierView; masked: boolean }) {
  if (tier.state === "earned" && tier.award) {
    return (
      <div className="flex shrink-0 items-baseline justify-end gap-[8px] text-right">
        <span className="font-oxanium text-[20px] font-bold leading-[24px] text-[#D4FF00]">
          {masked ? "+••••" : `+${amount(tier.award.amountTokens)}`}
        </span>
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
          esGOAL
        </span>
      </div>
    );
  }

  return (
    <span className="shrink-0 font-oxanium text-[14px] font-semibold uppercase leading-[22px] text-[#9FBAD4]">
      {tier.state === "pool-empty"
        ? "Program ended"
        : tier.state === "unknown"
          ? "Unknown"
          : "Not earned yet"}
    </span>
  );
}

function tierDescription(tier: TierView): string {
  if (tier.state === "earned") return "Awarded at the weekly batch";
  if (tier.state === "pool-empty") return ENDED_NOTE[tier.key];
  if (tier.state === "unknown") {
    return "Pool status unavailable, so eligibility cannot be confirmed right now.";
  }
  return TIER_NOTE[tier.key];
}

/** Profile → $Goal → My token incentive position (Figma 2890:5365–5566). */
export function TierPositionCard({
  position,
  status,
  loading,
  unavailableReason,
  masked,
  onRetry,
  onInfo,
}: {
  position: EsGoalPositionResponse | null;
  status: Line3StatusResponse | null;
  loading: boolean;
  unavailableReason: string | null;
  masked: boolean;
  onRetry: () => void;
  onInfo?: () => void;
}) {
  const view = position ? tierPositionView(position, status) : null;
  const nextBatch = view ? formatBatchTime(view.nextBatchAt) : null;
  const programEnded = view?.tiers.every((tier) => tier.state === "pool-empty") ?? false;

  return (
    <GoalCard
      label="My token incentive position"
      ariaLabel="My token incentive position"
      gap={10}
      action={<InfoButton label="About token incentive tiers" onClick={onInfo} />}
    >
      {loading && (
        <p aria-live="polite" className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
          Loading your token incentive position…
        </p>
      )}

      {!loading && unavailableReason && (
        <RetryNotice
          message={unavailableReason}
          retryLabel="Retry token incentive position"
          onRetry={onRetry}
        />
      )}

      {!loading && !unavailableReason && !view && (
        <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
          Your token incentive position is not available yet.
        </p>
      )}

      {!loading && !unavailableReason && view && (
        <>
          {view.tiers.map((tier) => (
            <div key={tier.key} className="flex flex-col gap-[10px]">
              <div className="flex h-[40px] w-full items-center justify-between gap-2 rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px]">
                <p className="min-w-0 font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
                  {tier.label}
                </p>
                <TierStatus tier={tier} masked={masked} />
              </div>
              <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
                {tierDescription(tier)}
              </p>
            </div>
          ))}

          <Divider />

          <div className="flex w-full flex-col rounded-[8px] bg-[rgba(241,249,255,0.07)] p-[4px]">
            <div className="flex h-[28px] items-center px-[8px] py-[2px]">
              <p className="font-oxanium text-[12px] font-bold leading-[18px] text-[#F1F9FF]">
                Tier 3
              </p>
            </div>

            <div className="flex h-[28px] items-center justify-between gap-2 px-[8px] py-[2px]">
              <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                Share of the network
              </span>
              <span className={`font-oxanium text-[14px] font-semibold leading-[22px] ${programEnded ? "text-[#9FBAD4]" : "text-[#F1F9FF]"}`}>
                {masked
                  ? "••%"
                  : view.sharePercent === null
                    ? programEnded
                      ? "0.0%"
                      : "—"
                    : `${view.sharePercent.toFixed(2)}%`}
              </span>
            </div>

            <div className="flex h-[28px] items-center justify-between gap-2 px-[8px] py-[2px]">
              <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                Accrued, awaiting a batch
              </span>
              <span className={`font-oxanium text-[14px] font-semibold leading-[22px] ${programEnded ? "text-[#9FBAD4]" : "text-[#F1F9FF]"}`}>
                {masked
                  ? "•••• esGOAL"
                  : `${view.pendingTokens.toLocaleString(undefined, {
                      minimumFractionDigits: programEnded ? 2 : 0,
                      maximumFractionDigits: 4,
                    })} esGOAL`}
              </span>
            </div>

            {nextBatch && !programEnded && (
              <div className="flex h-[28px] items-center justify-between gap-2 px-[8px] py-[2px]">
                <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                  Next batch
                </span>
                <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                  {nextBatch}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </GoalCard>
  );
}

export default TierPositionCard;
