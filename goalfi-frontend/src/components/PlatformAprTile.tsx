import { Info } from "lucide-react";
import { WindowSelector } from "@/components/WindowSelector";
import {
  APR_WINDOWS,
  PLATFORM_APR_LOSS_NOTE,
  VOLATILITY_NOTE,
  aprBasisLabel,
  formatAsOf,
  formatRatePct,
  isLossRate,
  isVolatileWindow,
  isWindowDisabled,
  rateColor,
  rateSurface,
  SURFACE_NEUTRAL,
  resolveAprWindow,
  windowLabel,
  type AprWindow,
} from "@/lib/aprWindows";
import type { PlatformApr } from "@/hooks/usePlatformApr";

/**
 * Platform APR — "is this business profitable overall" (APR spec §2, §3).
 *
 * This is the aggregate return of the pool across all LPs, and it is NOT the same number as
 * any individual's Your APR; the two diverge because deposit timing, size and dividend-claim
 * timing differ per user. §5's tooltip on the Your APR side is what explains that to users.
 *
 * The tile deliberately offers no Real-time window (§3.2): the NAV chart beside it does, but
 * annualizing a movement that happened seconds ago produces an exaggerated, meaningless rate.
 */

interface PlatformAprTileProps {
  apr: PlatformApr;
  selectedWindow: AprWindow;
  onSelectWindow: (window: AprWindow) => void;
  masked?: boolean;
  onInfo?: () => void;
}

export const PlatformAprTile = ({
  apr,
  selectedWindow,
  onSelectWindow,
  masked = false,
  onInfo,
}: PlatformAprTileProps) => {
  const windows = apr.data?.windows;
  // AC6: a pool under a year old has no 1Y rate, so the requested window may not be servable.
  // Fall back rather than print a figure extrapolated from a few weeks of data.
  const effectiveWindow = resolveAprWindow(selectedWindow, windows);
  const rate = windows?.[effectiveWindow];
  const hasRate = Number.isFinite(rate as number);
  const volatile = isVolatileWindow(effectiveWindow, apr.data?.volatileWindows);
  const asOf = formatAsOf(apr.data?.asOf);

  return (
    /* Tinted by sign, like the figure inside it. A green card holding a red number is a mixed
       signal at the moment the LP most needs a clear one. Masked keeps the neutral wash so
       privacy mode never leaks the direction of the number it is hiding. */
    <div
      className="rounded-[8px] px-2 py-[9px] flex flex-col gap-[6px]"
      style={{ backgroundColor: hasRate && !masked ? rateSurface(rate) : SURFACE_NEUTRAL }}
    >
      <div className="flex items-start justify-between gap-1">
        <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] leading-[16px] text-[#F1F9FF]">
          {aprBasisLabel(effectiveWindow)}
        </p>
        {onInfo && (
          <button
            type="button"
            onClick={onInfo}
            aria-label="How Platform APR is calculated"
            className="relative shrink-0 before:absolute before:-inset-2 before:content-['']"
          >
            <Info className="size-[16px] text-[#9FBAD4]" />
          </button>
        )}
      </div>

      {/* Figma 2769:5299 puts the window row directly under the title and the figure below it,
          so the pills read as the question and the percentage as the answer. */}
      <WindowSelector
        ariaLabel="Platform APR window"
        windows={APR_WINDOWS}
        selected={effectiveWindow}
        onSelect={onSelectWindow}
        labelFor={windowLabel}
        isDisabled={(window) => isWindowDisabled(window, windows)}
      />

      {/* Coloured by sign. The pool's realized rate can be negative — V1.3 removed smoothing,
          so a bad run of settlements shows up here directly — and green would deny it. */}
      <p
        className="font-oxanium text-[24px] font-bold leading-[32px]"
        style={{ color: hasRate && !masked ? rateColor(rate) : "#F1F9FF" }}
      >
        {masked ? "••••••••" : hasRate ? formatRatePct(rate as number) : "—"}
      </p>

      {!hasRate && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          {apr.unavailableReason ??
            (apr.loading
              ? "Loading…"
              : "Not enough settlement history to annualize this window yet.")}
        </p>
      )}

      {/* A negative headline is answered on the card face, not only behind the (i). */}
      {hasRate && !masked && isLossRate(rate) && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          {PLATFORM_APR_LOSS_NOTE}
        </p>
      )}

      {/* §3.2: 7D can swing sharply on a single upset, so the figure is labelled rather than
          quietly presented as equivalent to the 30D / 1Y / All references. */}
      {hasRate && volatile && !masked && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#FFB74D]">
          {VOLATILITY_NOTE}
        </p>
      )}

      {/* §3.3: "as of" now means the most recent settlement, not a daily refresh time. */}
      {asOf && (
        <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
          as of {asOf} (last settlement)
        </p>
      )}
    </div>
  );
};

export default PlatformAprTile;
