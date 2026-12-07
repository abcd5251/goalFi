import { RetryNotice } from "@/components/RetryNotice";
import { Loader2 } from "lucide-react";
import { PrimaryButton, TOKEN_GRADIENT_10 } from "./goalUi";
import { formatPoolTokens, line3View } from "@/lib/line3Status";
import { formatTokenDisplay } from "@/lib/tokenAmount";
import { GOAL_DECIMALS } from "@/config/constants";
import type { ClaimableAllocation } from "@/hooks/useEsGoal";
import type { Line3StatusResponse } from "@/services/riskEngine";

const progressLabel = (percent: number) =>
  `${percent === 0 ? "0.0" : Number(percent.toFixed(1))}% distributed`;

const batchLabel = (unixSeconds: number) => {
  const date = new Date(unixSeconds * 1_000);
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  const month = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  return `${day} ${month}, ${time}`;
};

const TierLabel = ({ label }: { label: string }) => {
  const [name, detail] = label.split(" · ");
  return (
    <p className="h-[15px] whitespace-nowrap font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-white">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">
        <span className="font-semibold">{name}</span>
        {detail ? ` · ${detail}` : null}
      </span>
    </p>
  );
};

/** Profile → $Goal's live Sub-Ledger A card (Figma 2878:4842 and its state variants). */
export function TokenIncentiveCard({
  data,
  loading,
  unavailableReason,
  masked,
  allocations,
  allocationsLoading,
  claiming,
  claimingEpoch = null,
  nextBatchAt,
  onClaim,
  onRetry,
}: {
  data: Line3StatusResponse | null;
  loading: boolean;
  unavailableReason: string | null;
  masked: boolean;
  allocations: ClaimableAllocation[];
  allocationsLoading: boolean;
  claiming: boolean;
  /** The week whose claim is in flight. Only that row shows the spinner; the rest are just held. */
  claimingEpoch?: number | null;
  /** Clock-derived next batch, shown only after the programme has demonstrably accrued. */
  nextBatchAt?: number | null;
  onClaim: (allocation: ClaimableAllocation) => void;
  onRetry: () => void;
}) {
  const view = data ? line3View(data) : null;
  const exhausted = view?.phase === "exhausted";

  return (
    <section
      className="flex w-full flex-col gap-[10px] rounded-[10px] p-[12px]"
      style={{ backgroundImage: TOKEN_GRADIENT_10 }}
      aria-label="Token incentive programme"
    >
      <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
        Token incentive - Sub-Ledger A
      </p>

      <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
        A time-limited subsidy from a pre-allocated 300M $GOAL pool — not platform yield, and
        not a long-term rate. It ends when the pool is distributed.
      </p>

      {loading && (
        <p aria-live="polite" className="font-oxanium text-[10px] leading-[12px] text-[#9FBAD4]">
          Loading token incentive status…
        </p>
      )}

      {!loading && unavailableReason && (
        <RetryNotice message={unavailableReason} retryLabel="Retry token incentive status" onRetry={onRetry} />
      )}

      {!loading && !unavailableReason && !view && (
        <p className="font-oxanium text-[10px] leading-[12px] text-[#9FBAD4]">
          Token incentive status is not available yet.
        </p>
      )}

      {!loading && !unavailableReason && view && data && (
        <>
          <div className="h-[2px] w-full bg-[rgba(241,249,255,0.07)]" />

          <div className="flex flex-col pb-[8px]">
            <div className="flex flex-col gap-[6px] px-[4px]">
              <div className="flex items-center justify-between px-[6px] font-oxanium text-[12px] leading-[18px] text-[#F1F9FF]">
                <p className="capitalize">
                  <span className="sr-only">{formatPoolTokens(data.distributedTokens)} distributed</span>
                  <span aria-hidden="true">
                    <span className={data.distributedTokens <= 0 ? "text-[#9FBAD4]" : undefined}>
                      {formatPoolTokens(data.distributedTokens)}
                    </span>{" "}
                    distributed
                  </span>
                </p>
                <p className="flex items-center gap-[6px] whitespace-nowrap">
                  <span className="sr-only">
                    {formatPoolTokens(data.remainingTokens)} left of {formatPoolTokens(data.pools.totalTokens)}
                  </span>
                  <span aria-hidden="true" className="flex items-center gap-[6px]">
                    <span className={data.remainingTokens <= 0 ? "text-[#9FBAD4]" : view.progressPercent >= 75 ? "text-[#FF9500]" : "text-[#00E676]"}>
                      {formatPoolTokens(data.remainingTokens)}
                    </span>
                    <span>Left of</span>
                    <span className="text-[#00E676]">{formatPoolTokens(data.pools.totalTokens)}</span>
                  </span>
                </p>
              </div>

              <div
                className="flex h-[10px] w-full gap-[4px] overflow-hidden rounded-[5px]"
                role="progressbar"
                aria-label="Token incentive distribution progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={view.progressPercent}
              >
                {view.progressPercent > 0 && (
                  <div
                    className={exhausted ? "h-full bg-[#626574]" : "h-full bg-gradient-to-r from-[#00E676] to-[#FF9500]"}
                    style={{ flexBasis: `${view.progressPercent}%` }}
                  />
                )}
                {view.progressPercent < 100 && (
                  <div className="h-full min-w-0 flex-1 bg-[rgba(0,207,255,0.2)]" style={{ flexBasis: `${100 - view.progressPercent}%` }} />
                )}
              </div>

              <p className="w-full text-center font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                {progressLabel(view.progressPercent)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-[4px]">
            {view.tiers.map((tier) => (
              <div key={tier.key} className="min-w-0 rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[8px] py-[6px]">
                <TierLabel label={tier.label} />
                <div className="text-center">
                  <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                    {formatPoolTokens(tier.consumed)}
                  </p>
                  <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
                    of {formatPoolTokens(tier.cap)}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            <span className="sr-only">{view.note}</span>
            <span aria-hidden="true">
              The {data.rate.apyCeilingPercent}% network yield ceiling is capping today&apos;s distribution. The remainder carries forward and is released as the pool grows.
            </span>
          </p>

          <div className="h-[2px] w-full rounded-[2px] bg-[rgba(241,249,255,0.07)]" />

          <div className="font-oxanium text-[#F1F9FF]">
            <div className="flex h-[28px] items-center justify-between">
              <span className="text-[12px] leading-[18px]">Reference daily rate</span>
              <span className="text-[14px] font-semibold leading-[22px]">{formatPoolTokens(data.rate.dailyTargetTokens)} $GOAL</span>
            </div>
            <div className="flex h-[28px] items-center justify-between">
              <span className="text-[12px] leading-[18px]">
                <span className="sr-only">Carried forward by the {data.rate.apyCeilingPercent}% ceiling</span>
                <span aria-hidden="true">Carried forward</span>
              </span>
              <span className="text-[14px] font-semibold leading-[22px]">{formatPoolTokens(data.rate.carriedTokens)} $GOAL</span>
            </div>
          </div>

          <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            Cadence Accrues {data.cadence.accrual}, paid {data.cadence.payout}, vests {data.cadence.unlockDays} days
          </p>

          {view.pendingTokens !== null && (
            <div className="flex min-h-[40px] items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px] py-[8px]">
              <p className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">Your accrual</p>
              <p className="flex items-center gap-[5px] text-right font-oxanium">
                <span className="sr-only">
                  {masked ? "•••• esGOAL" : `${view.pendingTokens.toLocaleString(undefined, { maximumFractionDigits: 4 })} esGOAL`}
                </span>
                <span aria-hidden="true" className="flex items-center gap-[5px]">
                  <span className={`text-[20px] font-bold leading-[24px] ${exhausted ? "text-[#9FBAD4]" : "text-[#D4FF00]"}`}>
                    {masked ? "••••" : view.pendingTokens.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                  </span>
                  <span className="text-[12px] leading-[18px] text-[#9FBAD4]">esGOAL</span>
                </span>
              </p>
            </div>
          )}

          {allocationsLoading && allocations.length === 0 ? (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">Checking for published batches…</p>
          ) : allocations.length > 0 ? (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#00E676]">Ready to claim</p>
          ) : exhausted ? (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#FF9500]">
              Not claimable yet, vesting starts when the batch is published.
            </p>
          ) : nextBatchAt ? (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#D4FF00]">
              Awaiting batch, Next batch: {batchLabel(nextBatchAt)}
            </p>
          ) : (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px] text-[#FF9500]">
              Not claimable yet, vesting starts when the batch is published.
            </p>
          )}

          {allocations.length > 0 && (
            <div className="flex flex-col gap-[6px] border-t border-[rgba(241,249,255,0.07)] pt-[8px]">
              {allocations.map((allocation) => (
                <div key={allocation.epoch} className="flex items-center justify-between gap-2 rounded-[8px] bg-[rgba(0,230,118,0.08)] px-2 py-2">
                  <div className="min-w-0">
                    <p className="font-oxanium text-[10px] leading-[12px] text-[#9FBAD4]">Week {allocation.epoch}</p>
                    <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#00E676]">
                      {masked ? "•••• esGOAL" : `${formatTokenDisplay(BigInt(allocation.amount), GOAL_DECIMALS)} esGOAL`}
                    </p>
                  </div>
                  <PrimaryButton onClick={() => onClaim(allocation)} disabled={claiming} className="h-[32px] shrink-0 px-4 text-[14px]">
                    {claiming && claimingEpoch === allocation.epoch ? <Loader2 className="size-4 animate-spin" /> : "Claim"}
                  </PrimaryButton>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default TokenIncentiveCard;
