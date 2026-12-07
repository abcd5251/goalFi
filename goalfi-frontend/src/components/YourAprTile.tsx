import { Info } from "lucide-react";
import {
  formatRatePct,
  isLossRate,
  rateColor,
  rateSurface,
  SURFACE_NEUTRAL,
  YOUR_APR_LOSS_NOTE,
} from "@/lib/aprWindows";
import { yourAprStatusNote } from "@/lib/yourAprStatus";
import type { YourApr } from "@/hooks/useYourApr";

/**
 * Your APR (Live) — "how much has my money actually earned" (APR spec §2, §4).
 *
 * Replaces the generic "EST. APY" tile that §1 retires. Two things make this different from
 * the old number: it is per-wallet rather than pool-wide, and it includes the dividend
 * component that never touches the gUSDC share price (§4.1) — so it is shown as a three-line
 * breakdown, NAV appreciation plus dividend return summing to the headline (§4.6), not as one
 * opaque figure.
 *
 * "Live" means the underlying data is current rather than a stale cached value (§4.5). It does
 * not claim the backend recomputes this continuously for every LP — the figure is computed on
 * demand when the card is opened or refreshed.
 */

interface YourAprTileProps {
  apr: YourApr;
  masked?: boolean;
  /** Explains the calculation basis. */
  onInfo?: () => void;
  /** Explains why this differs from Platform APR (§4.6). */
  onDivergenceInfo?: () => void;
  /** Compact single-row layout for the "no position yet" variant of the card. */
  compact?: boolean;
}

/** `rate` is the number behind `value`, so the row can be coloured by sign. */
const BreakdownRow = ({
  label,
  value,
  rate,
}: {
  label: string;
  value: string;
  rate?: number | null;
}) => (
  <div className="flex items-baseline justify-between gap-2">
    <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
      {label}
    </p>
    <p
      className="font-oxanium text-[10px] font-semibold leading-[14px] tracking-[0.2px]"
      style={{ color: rate === undefined ? "#F1F9FF" : rateColor(rate) }}
    >
      {value}
    </p>
  </div>
);

export const YourAprTile = ({
  apr,
  masked = false,
  onInfo,
  onDivergenceInfo,
  compact = false,
}: YourAprTileProps) => {
  const isLive = apr.status === "live" && Number.isFinite(apr.yourApr as number);
  const note = yourAprStatusNote(apr);
  // §4.2: `simplified` weights every deposit as if it arrived at once, so it must not wear
  // the plain "(Live)" label. An engine that names no method gets neither claim.
  const estimated = isLive && apr.method === "simplified";

  return (
    /* Tinted by sign — see `rateSurface`. Every non-live state keeps the neutral wash: a
       wallet with no position has no result to colour. */
    <div
      className={[
        "rounded-[8px]",
        compact ? "px-4 py-[9px] min-h-[56px]" : "px-2 py-[9px]",
        "flex flex-col gap-[6px]",
      ].join(" ")}
      style={{ backgroundColor: isLive && !masked ? rateSurface(apr.yourApr) : SURFACE_NEUTRAL }}
    >
      <div className="flex items-start justify-between gap-1">
        <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] leading-[16px] text-[#F1F9FF]">
          Your APR {estimated ? "(Estimated)" : isLive ? "(Live)" : ""}
        </p>
        {onInfo && (
          <button
            type="button"
            onClick={onInfo}
            aria-label="How Your APR is calculated"
            className="relative shrink-0 before:absolute before:-inset-2 before:content-['']"
          >
            <Info className="size-[16px] text-[#9FBAD4]" />
          </button>
        )}
      </div>

      {/* Coloured by sign, not painted green unconditionally. A negative APR is a real state —
          the live vault reports one — and the colour is read before the minus sign is. */}
      <p
        className="font-oxanium text-[24px] font-bold leading-[32px]"
        style={{ color: isLive && !masked ? rateColor(apr.yourApr) : "#F1F9FF" }}
      >
        {masked ? "••••••••" : isLive ? formatRatePct(apr.yourApr as number) : "—"}
      </p>

      {/* Same rule as the Platform tile: a loss is explained where it is read. */}
      {isLive && !masked && isLossRate(apr.yourApr) && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          {YOUR_APR_LOSS_NOTE}
        </p>
      )}

      {note && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          {note}
        </p>
      )}

      {/* §4.6: the split is the point of this tile. A single figure hides that the dividend
          half is paid to the wallet and never shows up in the share price.
          
          The labels are Dashboard v9's, settled by Tomás on 2026-09-11 (U4). They name the same
          two components the engine already returns — there is no second decomposition. Line ①
          IS base yield: NAV growth from real house-edge profit, paid to every depositor whether
          locked or not. Line ② IS lock boosted yield: an independent line funded by the Platform
          Reserve, paid to the wallet, which never touches the share price. `navReturn` and
          `dividendReturn` were the engine's names for them; these are the product's. */}
      {isLive && !masked && (
        <div className="flex flex-col gap-[2px] border-t border-[rgba(241,249,255,0.08)] pt-[5px]">
          <BreakdownRow
            label="Base yield"
            value={
              Number.isFinite(apr.navReturn as number)
                ? formatRatePct(apr.navReturn as number)
                : "—"
            }
            rate={apr.navReturn}
          />
          <BreakdownRow
            label="Lock boosted yield"
            value={
              Number.isFinite(apr.dividendReturn as number)
                ? formatRatePct(apr.dividendReturn as number)
                : "—"
            }
            rate={apr.dividendReturn}
          />
          <BreakdownRow
            label="= Your APR"
            value={formatRatePct(apr.yourApr as number)}
            rate={apr.yourApr}
          />
        </div>
      )}

      {/* Says which figure this is, not that it is wrong. `simplified` is publishable — it
          just cannot claim money-weighted precision, because it has no dated cash flows to
          weight against. The number does not change when the ledger lands; this line goes. */}
      {estimated && !masked && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          Estimated: deposits are weighted as a single period. Precision improves once the
          per-deposit ledger produces.
        </p>
      )}

      {/* §4.6: without this line the gap between Your APR and Platform APR reads as a bug. */}
      {onDivergenceInfo && (
        <button
          type="button"
          onClick={onDivergenceInfo}
          className="text-left font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[rgba(212,255,0,0.7)] underline decoration-dotted"
        >
          Why is this different from the Platform APR?
        </button>
      )}
    </div>
  );
};

export default YourAprTile;
