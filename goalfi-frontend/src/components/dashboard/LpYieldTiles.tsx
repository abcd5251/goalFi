import { formatRatePct, isLossRate, RATE_NEGATIVE } from "@/lib/aprWindows";
import { yourAprStatusNote } from "@/lib/yourAprStatus";
import type { YourApr } from "@/hooks/useYourApr";

/**
 * The three-up yield row under "My LP position" — Figma 2717:4809 / 4816 / 4823.
 *
 * Same three figures the old `YourAprTile` stacked into a breakdown block, laid out as the
 * row the design asks for. Figma leads with the sum: YOUR APR is the headline the LP came
 * for, and BASE YIELD and LOCK BOOSTED YIELD are the two halves it decomposes into
 * (Dashboard v9 U4). Line ① is NAV growth from house-edge profit, paid to every depositor;
 * line ② is funded by the Platform Reserve and paid to the wallet, so it never touches the
 * share price.
 *
 * Figures render in `text/primary` per the design, with one exception: a negative rate is
 * painted red. The row is small enough that a minus sign alone is easy to read past, and a
 * loss shown in the same colour as a gain is the failure this codebase has already fixed once.
 */

const tone = (rate: number | null | undefined): string =>
  isLossRate(rate ?? undefined) ? RATE_NEGATIVE : "#F1F9FF";

const figure = (rate: number | null | undefined, masked: boolean): string => {
  if (masked) return "••••";
  return Number.isFinite(rate as number) ? formatRatePct(rate as number) : "—";
};

function YieldTile({
  label,
  rate,
  masked,
  onClick,
  hint,
  className,
}: {
  label: string;
  rate: number | null | undefined;
  masked: boolean;
  onClick?: () => void;
  hint?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="font-oxanium text-[10px] font-semibold uppercase leading-[10px] tracking-[0.2px] text-[#D4FF00]">
        {label}
      </p>
      <p
        className="font-oxanium text-[14px] font-semibold leading-[22px]"
        style={{ color: masked ? "#F1F9FF" : tone(rate) }}
      >
        {figure(rate, masked)}
      </p>
    </>
  );

  const shell = `flex min-h-[48px] flex-col items-start gap-[2px] rounded-[8px] bg-[rgba(212,255,0,0.1)] px-2 py-[6px] text-left ${className ?? ""}`;

  return onClick ? (
    <button type="button" onClick={onClick} aria-label={hint ?? label} className={shell}>
      {body}
    </button>
  ) : (
    <div className={shell}>{body}</div>
  );
}

export function LpYieldTiles({
  apr,
  masked,
  onInfo,
  onDivergenceInfo,
}: {
  apr: YourApr;
  masked: boolean;
  /** Explains how Your APR is calculated (§4). */
  onInfo?: () => void;
  /** Explains why it differs from the Platform APR (§4.6). */
  onDivergenceInfo?: () => void;
}) {
  const live = apr.status === "live" && Number.isFinite(apr.yourApr as number);
  const note = yourAprStatusNote(apr);
  // §4.2: `simplified` weights every deposit as one period, so it cannot wear a "Live" claim.
  const estimated = live && apr.method === "simplified";

  return (
    <div className="flex flex-col gap-1">
      {/* 100 / 101 / 150px in Figma — the third label is the long one, so it gets the slack. */}
      <div className="grid grid-cols-[1fr_1fr_1.45fr] gap-1">
        <YieldTile
          label={estimated ? "YOUR APR ~" : "YOUR APR"}
          rate={live ? apr.yourApr : null}
          masked={masked}
          onClick={onInfo}
          hint="How Your APR is calculated"
        />
        <YieldTile
          label="BASE YIELD"
          rate={live ? apr.navReturn : null}
          masked={masked}
        />
        <YieldTile
          label="LOCK BOOSTED YIELD"
          rate={live ? apr.dividendReturn : null}
          masked={masked}
        />
      </div>

      {/* Every non-live state is a real product state — "building a track record", "no
          deposit indexed yet" — and saying so is the whole reason three dashes are honest. */}
      {note && (
        <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
          {note}
        </p>
      )}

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
}

export default LpYieldTiles;
