import { ChevronRight } from "lucide-react";
import { Cube } from "@phosphor-icons/react";
import { formatBaseUnitsTruncated, formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import type { ProfileParlayLegDetail } from "@/lib/parlayLegDetails";
import type { ParlayLegResult } from "@/lib/parlaySettlement";

type BetStatus = "pending" | "active" | "settling" | "won" | "lost" | "refunded";

export interface BetCardProps {
  /** "single" shows selection text; "parlay" shows N-Leg + Combined Odds */
  type: "single" | "parlay";
  /** Match label shown in the card header */
  match: string;
  /** Selection text for single bets, e.g. "Draw", "Arsenal Win" */
  selection?: string;
  /** Total leg count for parlays */
  legs?: number;
  /** Legs resolved as won */
  legsWon?: number;
  legDetails?: readonly ProfileParlayLegDetail[];
  /** Quoted price, scaled x1000 (1820 = 1.82) — the binding number, see `src/lib/odds.ts`. */
  odds: ScaledOdds;
  /** Amount staked, in USDC base units */
  stake: bigint;
  /** Potential payout, in USDC base units */
  potentialPayout: bigint;
  /** Current status — drives badge style */
  status: BetStatus;
  /**
   * Shows the "NFT" marker under the status badge (Figma 2690:3383). Only parlays mint:
   * `placeBet` calls `PARLAY_NFT.mintWithId(player, ticketId)` when `isParlay`, singles
   * mint nothing. So this is a constant marker on parlay cards rather than a data flag.
   * The NFT reverts every transfer (`TransfersDisabled`), so the parlay spec's future
   * resale needs a contract change, not just UI.
   */
  nft?: boolean;
  /** Optional click handler for "View Details" */
  onViewDetails?: () => void;
  /** Tapping the card itself (not View Details) opens the match — GOA-487. */
  onOpenMatch?: () => void;
}

// ─── Badge config per status ──────────────────────────────────────────────────

const BADGE_STYLES: Record<BetStatus, { label: string; bg: string; border: string; text: string }> = {
  pending: {
    label: "PENDING",
    bg: "bg-[rgba(255,149,0,0.1)]",
    border: "border-[rgba(255,149,0,0.5)]",
    text: "text-[#FF9500]",
  },
  active: {
    label: "ACTIVE",
    bg: "bg-[rgba(255,149,0,0.1)]",
    border: "border-[rgba(255,149,0,0.5)]",
    text: "text-[#FF9500]",
  },
  settling: {
    label: "SETTLING",
    bg: "bg-[rgba(0,230,118,0.1)]",
    border: "border-[rgba(241,249,255,0.2)]",
    text: "text-[#D4FF00]",
  },
  won: {
    label: "WON",
    bg: "bg-[rgba(0,230,118,0.1)]",
    border: "border-[rgba(0,230,118,0.3)]",
    text: "text-[#00E676]",
  },
  lost: {
    label: "LOST",
    bg: "bg-[rgba(234,25,85,0.1)]",
    border: "border-[rgba(234,25,85,0.5)]",
    text: "text-[#EA1955]",
  },
  refunded: {
    label: "REFUNDED",
    bg: "bg-[#071019]",
    border: "border-[rgba(241,249,255,0.2)]",
    text: "text-[#9FBAD4]",
  },
};

const LEG_DOT_STYLES: Record<ParlayLegResult | "unknown", string> = {
  won: "border-[#00E676] bg-[#00E676]",
  lost: "border-[#EA1955] bg-[#EA1955]",
  void: "border-[#9FBAD4] bg-[#9FBAD4]",
  pending: "border-[rgba(0,207,255,0.2)] bg-transparent",
  unknown: "border-[rgba(0,207,255,0.2)] bg-transparent",
};

function ParlayProgress({
  legs,
  legsWon,
  legDetails,
}: {
  legs: number;
  legsWon: number;
  legDetails?: readonly ProfileParlayLegDetail[];
}) {
  const hasLegResults = legDetails?.some((leg) => leg.result != null);
  return (
    <div className="flex items-center gap-[17px] px-3">
      <div className="flex items-center gap-0.5">
        {Array.from({ length: legs }, (_, i) => {
          const result = legDetails?.[i]?.result;
          const dotStatus = hasLegResults ? result ?? "unknown" : i < legsWon ? "won" : "unknown";
          const isLast = i === legs - 1;
          return (
            <div key={i} className="flex items-center">
              {result && <span className="sr-only">Leg {i + 1} {result}</span>}
              <div
                aria-hidden="true"
                title={result && `Leg ${i + 1} ${result}`}
                className={`size-[10px] rounded-full border-[1.5px] ${LEG_DOT_STYLES[dotStatus]}`}
              />
              {/* Connector line */}
              {!isLast && (
                <div
                  className={`h-[2px] w-[16px] rounded-[10px] ${
                    !hasLegResults && dotStatus === "won" ? "bg-[#00E676]" : "bg-[rgba(0,207,255,0.2)]"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF] whitespace-nowrap">
        {legsWon}/{legs} Legs Won
      </p>
    </div>
  );
}

// ─── Main BetCard ─────────────────────────────────────────────────────────────

export function BetCard({
  type,
  match,
  selection,
  legs,
  legsWon,
  legDetails,
  odds,
  stake,
  potentialPayout,
  status,
  nft = false,
  onViewDetails,
  onOpenMatch,
}: BetCardProps) {
  const badge = BADGE_STYLES[status];
  const showProgress = type === "parlay" && (status === "settling" || status === "lost" || status === "won");

  return (
    <div
      className={`bg-[#0b151f] border-[0.502px] border-[rgba(241,249,255,0.2)] rounded-[10px] overflow-hidden ${onOpenMatch ? "cursor-pointer" : ""}`}
      {...(onOpenMatch
        ? {
            role: "link",
            tabIndex: 0,
            "aria-label": `Open ${match}`,
            onClick: onOpenMatch,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                onOpenMatch();
              }
            },
          }
        : {})}
    >
      {/* ── Top row: match info + status badge ── */}
      <div className="flex items-start justify-between px-3 pt-3 pb-0.5 pr-3.5">
        <div className="flex flex-col gap-[2px] items-start">
          <p className="font-oxanium font-semibold text-[12px] text-[#F1F9FF] leading-4">
            {match}
          </p>
          {type === "single" && (
            <p className="font-oxanium font-semibold text-[14px] text-[#00E676] leading-[22px]">
              {selection ?? "—"}
            </p>
          )}
          {type === "parlay" && (
            <div className="flex gap-3 items-start">
              <p className="font-oxanium font-semibold text-[14px] text-[#D4FF00] leading-[22px]">
                {legs ?? 0}-Leg
              </p>
              <p className="font-oxanium font-semibold text-[14px] text-[#00E676] leading-[22px]">
                Combined Odds
              </p>
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <div
            className={`${badge.bg} border-[0.502px] ${badge.border} rounded-[4px] h-[21px] flex items-center justify-center px-2`}
          >
            <span
              className={`font-oxanium font-semibold text-[12px] ${badge.text} tracking-[0.6px] uppercase leading-3`}
            >
              {badge.label}
            </span>
          </div>
          {nft && (
            <div className="flex h-6 items-center justify-center gap-0.5 rounded-[4px] bg-[rgba(212,255,0,0.1)] px-2 py-[3px]">
              <Cube className="size-4 text-[#D4FF00]" />
              <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-white">
                NFT
              </span>
            </div>
          )}
        </div>
      </div>

      {showProgress && legs != null && legsWon != null && (
        <ParlayProgress legs={legs} legsWon={legsWon} legDetails={legDetails} />
      )}

      {/* ── Bottom row: Odds / Stake / Potential + View Details ── */}
      <div className="bg-[rgba(0,207,255,0.1)] flex h-[56px] items-center px-3 overflow-hidden">
        <div className="flex w-full items-end justify-between">
          <div className="flex gap-[35px] items-center">
            <div>
              <p className="font-oxanium font-normal text-[10px] text-[#9FBAD4] tracking-[0.2px] leading-3">
                Odds
              </p>
              <p className="font-oxanium font-semibold text-[16px] text-[#00E676] leading-6">
                {formatScaledOdds(odds)}
              </p>
            </div>
            <div>
              <p className="font-oxanium font-normal text-[10px] text-[#9FBAD4] tracking-[0.2px] leading-3">
                Stake
              </p>
              <p className="font-oxanium font-semibold text-[16px] text-[#F1F9FF] leading-6">
                ${formatBaseUnitsTruncated(stake)}
              </p>
            </div>
            <div>
              <p className="font-oxanium font-normal text-[10px] text-[#9FBAD4] tracking-[0.2px] leading-3">
                {status === "refunded" ? "Returned" : status === "won" || status === "lost" ? "Paid out" : "Potential"}
              </p>
              <p className="font-oxanium font-semibold text-[16px] text-[#00E676] leading-6">
                ${formatBaseUnitsTruncated(status === "refunded" ? stake : status === "lost" ? 0n : potentialPayout)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              // View Details and the card tap have separate destinations (Order Detail vs match).
              e.stopPropagation();
              onViewDetails?.();
            }}
            aria-label={`View details for ${match}`}
            className="bg-[rgba(241,249,255,0.07)] flex gap-1.5 items-end pl-2 pr-1.5 py-1 rounded-[4px]"
          >
            <span className="font-oxanium font-normal text-[12px] text-white text-center leading-[18px]">
              View Details
            </span>
            <ChevronRight className="w-4 h-4 text-[#9FBAD4]" />
          </button>
        </div>
      </div>
    </div>
  );
}
