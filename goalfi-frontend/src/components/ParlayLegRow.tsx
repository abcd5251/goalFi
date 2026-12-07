import type { ReactNode } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import type { ParlayLegResult } from "@/lib/parlaySettlement";

// The one parlay leg. Figma 3279:4965 — every surface that shows a leg (Trade cart, AI smart
// parlay, placed-parlay ticket, share ticket) renders this, so the information and hierarchy
// are identical wherever it appears: leg number, underlined match + caret, the pick, the price.

// Figma 3376:3544: a won leg's "L1" turns green, a dropped leg greys out entirely (its pick
// and price at the disabled tone, no strike-through), a lost leg reads red. The timeline's
// status knob carries the rest, so there is no per-leg result label.
const INDEX_COLOR: Record<ParlayLegResult | "open", string> = {
  open: "#D4FF00",
  pending: "#D4FF00",
  won: "#00E676",
  lost: "#EA1955",
  void: "#9FBAD4",
};

export interface ParlayLegRowProps {
  /** Zero-based; rendered as "L1", "L2", ... */
  index: number;
  matchLabel: string;
  selection: string;
  /** Missing prices render as an em dash rather than a made-up number. */
  odds: ScaledOdds | undefined;
  /** A placed parlay's per-leg result: colours the leg number, greys a dropped leg out. */
  result?: ParlayLegResult;
  /** Makes the match title a button. Without it the title is plain text. */
  onOpenMatch?: () => void;
  /** Sits after the price, e.g. the cart's remove button. */
  trailing?: ReactNode;
  /** Hairline under the row, for stacked legs inside a card. */
  divider?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const ParlayLegRow = ({
  index,
  matchLabel,
  selection,
  odds,
  result,
  onOpenMatch,
  trailing,
  divider = false,
  className = "",
  style,
}: ParlayLegRowProps) => {
  const dropped = result === "void";
  const title = (
    <>
      <span className="truncate font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF] underline decoration-solid [text-underline-position:from-font]">
        {matchLabel}
      </span>
      <CaretRight size={15} className="shrink-0 text-[#00E676]" aria-hidden />
    </>
  );

  return (
    <div
      className={`flex w-full items-end justify-between gap-2 py-[2px] ${
        divider ? "border-b border-[rgba(241,249,255,0.07)]" : ""
      } ${className}`}
      style={style}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span
          className="flex h-[17px] shrink-0 items-center font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px]"
          style={{ color: INDEX_COLOR[result ?? "open"] }}
        >
          L{index + 1}
        </span>
        <div className="flex min-w-0 flex-col items-start">
          {onOpenMatch ? (
            <button
              type="button"
              onClick={onOpenMatch}
              className="flex max-w-full items-center gap-[6px] text-left"
            >
              {title}
            </button>
          ) : (
            <div className="flex max-w-full items-center gap-[6px]">{title}</div>
          )}
          <p
            className={`whitespace-pre font-oxanium text-[14px] font-semibold leading-[22px] ${
              dropped ? "text-[#4F545F]" : "text-[#00E676]"
            }`}
          >
            {selection}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-3 self-stretch">
        <div className="flex flex-col items-end self-end">
          <span
            className={`font-oxanium text-[14px] font-semibold leading-[22px] ${
              dropped ? "text-[#4F545F]" : "text-[#00E676]"
            }`}
          >
            {formatScaledOdds(odds)}
          </span>
        </div>
        {trailing && <div className="flex items-center self-center">{trailing}</div>}
      </div>
    </div>
  );
};

export default ParlayLegRow;
