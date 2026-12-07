import { Lightning, Sparkle } from "@phosphor-icons/react";
import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import ParlayLegRow from "./ParlayLegRow";

// The AI smart parlay card — Figma 3279:4979. One presentation for the Feed and the Trade
// tab; each caller owns its own refetch-then-stake logic and passes `onBuy`.
//
// The design also draws an "AI Confidence 82%" bar in the header. It is deliberately not a
// percentage: the model's probabilities are over-confident (picks rated 65% won 43%). The
// header carries the server's Low / Medium / High risk badge plus the market's chance to win.

const CARD_GRADIENT = "linear-gradient(180deg, rgba(0,207,255,0.1) 0%, rgba(212,255,0,0.1) 100%)";
const BUTTON_GRADIENT = "linear-gradient(90deg, rgba(0,207,255,0.1) 0%, rgba(143,255,74,0.1) 100%)";
const CYAN_LIME_TEXT = "bg-gradient-to-r from-[#00CFFF] to-[#D4FF00] bg-clip-text text-transparent";

export interface AiSmartParlayCardLeg {
  match: string;
  pick: string;
  odds: ScaledOdds | undefined;
  /** Present when the leg can be opened; the match title is plain text without it. */
  matchId?: string;
}

const RISK_STYLE: Record<"low" | "medium" | "high", { label: string; color: string }> = {
  low: { label: "Low risk", color: "#00E676" },
  medium: { label: "Medium risk", color: "#FF9500" },
  high: { label: "High risk", color: "#EA1955" },
};

export interface AiSmartParlayCardProps {
  legs: AiSmartParlayCardLeg[];
  /** The bundle's total price, scaled x1000. */
  totalOdds: ScaledOdds;
  /** The server's band for the hit probability; the badge is hidden when absent. */
  riskLevel?: "low" | "medium" | "high";
  /** The market's chance all legs land, 0–1. Labelled a market estimate, never "AI". */
  hitProbability?: number;
  /** The slate's name, e.g. "Midweek Champions League". */
  title?: string;
  onBuy: () => void;
  /** Opens a leg's match. Legs without a `matchId` stay plain text. */
  onOpenMatch?: (matchId: string) => void;
  canBuy: boolean;
  buying: boolean;
  className?: string;
}

const AiSmartParlayCard = ({ legs, totalOdds, title, riskLevel, hitProbability, onBuy, onOpenMatch, canBuy, buying, className = "" }: AiSmartParlayCardProps) => (
  <div
    className={`flex flex-col items-center gap-3 rounded-[10px] p-3 ${className}`}
    style={{ background: CARD_GRADIENT }}
  >
    <div className="flex w-full items-center">
      <div
        className="flex h-6 items-center gap-[6px] rounded-[4px] px-[6px] py-[2px]"
        style={{ background: CARD_GRADIENT }}
      >
        <Sparkle size={16} className="shrink-0 text-[#00CFFF]" aria-hidden />
        <span
          className={`font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] ${CYAN_LIME_TEXT}`}
        >
          AI · Smart Parlay
        </span>
      </div>
      {riskLevel && RISK_STYLE[riskLevel] && (
        <span
          className="ml-auto font-oxanium text-[12px] font-semibold uppercase leading-[16px]"
          style={{ color: RISK_STYLE[riskLevel].color }}
        >
          {RISK_STYLE[riskLevel].label}
        </span>
      )}
    </div>

    <div className="flex w-full items-center gap-[6px] px-3 font-oxanium font-normal">
      <p className="whitespace-nowrap text-[14px] uppercase leading-[22px] text-[#D4FF00]">{legs.length}-leg parlay</p>
      {title && <p className="min-w-0 truncate text-[12px] leading-[18px] text-[#F1F9FF]">· {title}</p>}
    </div>

    <div className="flex w-full flex-col items-center gap-3">
      <div className="flex w-full flex-col items-center gap-[6px] rounded-[10px] p-3" style={{ background: CARD_GRADIENT }}>
        <div className="flex w-full flex-col px-3">
          {legs.map((leg, i) => (
            <ParlayLegRow
              key={i}
              index={i}
              matchLabel={leg.match}
              selection={leg.pick}
              odds={leg.odds}
              onOpenMatch={leg.matchId && onOpenMatch ? () => onOpenMatch(leg.matchId!) : undefined}
              divider
            />
          ))}
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className={`font-oxanium text-[16px] font-normal leading-[24px] ${CYAN_LIME_TEXT}`}>Expected return</span>
          <span className="font-oxanium text-[28px] font-bold leading-[36px] text-[#00E676]">
            {formatScaledOdds(totalOdds)}x
          </span>
          {typeof hitProbability === "number" && Number.isFinite(hitProbability) && (
            <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
              {(hitProbability * 100).toFixed(1)}% chance to win · market estimate
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onBuy}
        disabled={!canBuy || buying}
        className="relative flex h-9 w-full items-center justify-center gap-[10px] rounded-[8px] border-[0.5px] border-[#00CFFF] px-3 py-[9px] before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] disabled:cursor-not-allowed disabled:opacity-50"
        style={{ background: BUTTON_GRADIENT }}
      >
        <Lightning size={20} className="shrink-0 text-[#D4FF00]" aria-hidden />
        <span className="font-oxanium text-[12px] font-bold leading-[18px] text-[#D4FF00]">One-Click Bundle Purchase</span>
        <span className="font-oxanium text-[12px] font-bold leading-[18px] text-[#D4FF00]">@ {formatScaledOdds(totalOdds)}</span>
      </button>
    </div>
  </div>
);

export default AiSmartParlayCard;
