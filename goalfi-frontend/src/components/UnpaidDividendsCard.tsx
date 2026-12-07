import { useState } from "react";
import { Info } from "lucide-react";
import handCoinsIcon from "@/assets/wallet-history/hand-coins.svg";
import type { BoostedYieldPeriod } from "@/lib/boostedYieldPeriod";

interface UnpaidDividendsCardProps {
  /** Accumulated, not-yet-transferred dividends, pre-formatted (e.g. "3.00"). */
  unpaid: string;
  /** Lifetime dividends already transferred, pre-formatted (e.g. "45.00"). */
  totalPaidOut: string;
  /** The newest frozen distribution row; null is the real pending state. */
  period?: BoostedYieldPeriod | null;
  /** Masks period figures in the same way as the rest of Profile. */
  masked?: boolean;
  onInfo?: () => void;
}

const TOKEN_GRADIENT_10 =
  "linear-gradient(90deg, rgba(0,230,118,0.10) 0%, rgba(212,255,0,0.10) 100%)";

const displayPercent = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 0 });

const PayoutStatus = ({ period }: { period: BoostedYieldPeriod | null | undefined }) => {
  const pending = !period || period.paidOutPercent === null;
  const paidInFull = !!period && !period.prorated && (period.paidOutPercent ?? 0) >= 100;
  const label = pending
    ? "Pending Pay out"
    : paidInFull
      ? "Paid in full"
      : `${displayPercent(period.paidOutPercent!)}% Paid out`;
  const tone = pending
    ? "border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)] text-[#FF9500]"
    : paidInFull
      ? "border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676]"
      : "border-[rgba(212,255,0,0.5)] bg-[rgba(212,255,0,0.1)] text-[#D4FF00]";

  return (
    <span
      data-testid="payout-status"
      className={`flex shrink-0 items-center justify-center whitespace-nowrap rounded-[4px] border-[0.502px] px-[4px] py-[5px] font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] ${tone}`}
    >
      {label}
    </span>
  );
};

const YieldDisclosure = ({ period }: { period: BoostedYieldPeriod | null | undefined }) => (
  <div
    id="boosted-yield-disclosure"
    className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#F1F9FF]"
  >
    {period?.prorated && period.paidOutPercent !== null && (
      <p className="mb-[12px]">
        <strong className="font-semibold">Why {displayPercent(period.paidOutPercent)}%, not full:</strong>{" "}
        this period&apos;s sum of all locked LPs&apos; entitlements exceeded the boosted yield pool
        actually available, so everyone is paid pro-rata and no one reaches the theoretical
        ceiling.
      </p>
    )}
    <p className="mb-[12px]">
      <strong className="font-semibold">Theoretical ceiling:</strong> at full lock, boosted yield
      alone can reach up to 1.5x base yield (plus base yield&apos;s own 1x, this is where the
      &quot;2.5x boost&quot; figure comes from).
    </p>
    <p>
      <strong className="font-semibold">How this is calculated:</strong> annualized from this
      period&apos;s actual payout — not a stable guarantee. It fluctuates each period with base
      yield&apos;s performance and whether network-wide lock demand exceeds the dividend pool.
    </p>
  </div>
);

/** Figma 2878:4987 / 2878:4913, including all three payout-badge states. */
export const UnpaidDividendsCard = ({
  unpaid,
  totalPaidOut,
  period,
  masked = false,
  onInfo,
}: UnpaidDividendsCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const paid = period ? `$${period.paidUsd.toFixed(2)}` : "—";
  const annualized = period?.annualizedReference;

  return (
    <section
      aria-label="Boosted yield and unpaid dividends"
      className="flex w-full flex-col gap-[10px] rounded-[10px] p-[12px]"
      style={{ backgroundImage: TOKEN_GRADIENT_10 }}
    >
      <div className="flex w-full flex-col gap-[12px] rounded-[8px]">
        <div className="flex h-[72px] w-full flex-col gap-[12px]">
          <div className="flex w-full items-center justify-between">
            <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
              Est. Boosted Yield this period
            </p>
            <button
              type="button"
              aria-label={expanded ? "Hide boosted yield details" : "Show boosted yield details"}
              aria-expanded={expanded}
              aria-controls="boosted-yield-disclosure"
              onClick={() => setExpanded((value) => !value)}
              className="relative flex size-[24px] shrink-0 items-center justify-center text-[#9FBAD4] transition-opacity before:absolute before:-inset-2 before:content-[''] hover:opacity-70"
            >
              <Info className="size-[20px]" strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex w-full items-center justify-between px-[4px]">
            <div className="flex items-center gap-[12px] whitespace-nowrap">
              <p className="font-oxanium text-[28px] font-bold leading-[36px] text-[#00E676]">
                {masked && period ? "$••••" : paid}
              </p>
              <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#9FBAD4]">
                USDC
              </p>
            </div>
            <PayoutStatus period={period} />
          </div>
        </div>

        <div className="flex h-[28px] items-center self-start rounded-[4px] bg-[rgba(241,249,255,0.07)] px-[12px] py-[5px]">
          <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
            Annualized reference
          </p>
          <p className="ml-[6px] font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            {masked && annualized !== null && annualized !== undefined
              ? "••%"
              : annualized === null || annualized === undefined
                ? "—"
                : `${(annualized * 100).toFixed(1)}%`}
          </p>
        </div>
      </div>

      {expanded && (
        <>
          <YieldDisclosure period={period} />
          <div className="h-[2px] w-[calc(100%_-_24px)] bg-[rgba(241,249,255,0.07)]" />
        </>
      )}

      <div className="flex w-full flex-col gap-[6px] rounded-[8px] bg-[rgba(212,255,0,0.1)] p-[8px]">
        <div className="flex w-full items-start justify-between">
          <div className="flex items-center gap-[6px]">
            <div className="flex size-[24px] items-center justify-center overflow-clip">
              <img src={handCoinsIcon} alt="" className="size-[21px]" />
            </div>
            <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
              Unpaid dividends
            </p>
          </div>
          <button
            type="button"
            onClick={onInfo}
            aria-label="About unpaid dividends"
            className="relative flex size-[24px] shrink-0 items-center justify-center text-[#9FBAD4] transition-opacity before:absolute before:-inset-2 before:content-[''] hover:opacity-70"
          >
            <Info className="size-[20px]" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex h-[27px] w-full items-center justify-between pl-[24px]">
          <div className="flex items-center gap-[8px] whitespace-nowrap">
            <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
              + ${unpaid}
            </p>
            <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
              USDC
            </p>
          </div>
          <div className="flex items-center gap-[15px] whitespace-nowrap">
            <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
              Total Paid Out
            </p>
            <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
              ${totalPaidOut}
            </p>
          </div>
        </div>
      </div>

      <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
        Pays out next Tuesday · minimum threshold $5.00 USDC
      </p>
    </section>
  );
};

export default UnpaidDividendsCard;
