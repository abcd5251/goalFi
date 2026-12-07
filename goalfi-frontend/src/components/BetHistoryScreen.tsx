import { ChevronLeft, ChevronRight, CircleCheck, CircleX, HandCoins } from "lucide-react";
import { formatBaseUnitsTruncated, type ScaledOdds } from "@/lib/odds";
import type { ParlayLeg } from "@/types/domain";

// ─── Types ────────────────────────────────────────────────────────────────────

export type BetHistoryOutcome = "won" | "lost" | "refunded";

export interface BetHistoryEntry {
  /** Ticket / row id */
  id: string;
  /** Whether the bet is a parlay (drives the details flow + fallback labels) */
  isParlay: boolean;
  /** Badge label, e.g. "1x2", "O/U", "HANDICAP", "3-Leg" (or "REFUNDED") */
  typeLabel: string;
  /** Match label, e.g. "Barcelona vs Atletico" or "Combined Odds" */
  match: string;
  /**
   * Pre-formatted placed timestamp, e.g. "Jul 14, 2025 · 14:32".
   * Omitted while /profile/bets?wallet= returns no placement time.
   */
  placedAt?: string;
  /** Settlement outcome — drives the icon + amount colour */
  outcome: BetHistoryOutcome;
  /** Signed settled amount (profit, loss or refund), in USDC base units */
  amount: bigint;
  /** Stake — shown only on winning rows, per design */
  stake?: bigint;
  /** A single's selection text, e.g. "Parma Win" — used by the details flow. */
  selection?: string;
  /** A single's price, scaled x1000 — used by the details flow. Parlays derive theirs from the legs. */
  odds?: ScaledOdds;
  /** Gross settled payout (0 on a loss, the stake on a refund) — used by the details flow */
  payout?: bigint;
  /** A single's fixture id, so its details can link to the match (GOA-487). */
  matchId?: string;
  /** A parlay's recorded legs for the details flow — absent on parlays older than risk-engine #81. */
  legs?: ParlayLeg[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatAmount(value: bigint): string {
  const sign = value < 0n ? "-" : "+";
  return `${sign}$${formatBaseUnitsTruncated(value < 0n ? -value : value)}`;
}

const OUTCOME_ICON = {
  won: <CircleCheck className="size-6 text-[#00E676]" />,
  lost: <CircleX className="size-6 text-[#EA1955]" />,
  refunded: <HandCoins className="size-6 text-[#00E676]" />,
} satisfies Record<BetHistoryOutcome, JSX.Element>;

// ─── Row ────────────────────────────────────────────────────────────────────

function BetHistoryRow({ entry, onSelect }: { entry: BetHistoryEntry; onSelect: (entry: BetHistoryEntry) => void }) {
  const isLoss = entry.outcome === "lost";
  const isRefund = entry.outcome === "refunded";
  const showStake = entry.outcome === "won" && entry.stake != null;

  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className="flex w-full items-center justify-between gap-2 border-b-[0.502px] border-[rgba(241,249,255,0.07)] py-2 text-left transition-colors hover:bg-white/[0.02]"
    >
      {/* Left: status icon + type/date + match */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(241,249,255,0.07)] bg-[#0b151f]">
          {OUTCOME_ICON[entry.outcome]}
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-0.5">
          <div className="flex items-center gap-2">
            <span
              className={`font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] ${
                isRefund ? "text-[#F1F9FF]" : "text-[#D4FF00]"
              }`}
            >
              {entry.typeLabel}
            </span>
            {entry.placedAt && (
              <span className="truncate font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                {entry.placedAt}
              </span>
            )}
          </div>
          <span className="truncate font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-white">
            {entry.match}
          </span>
        </div>
      </div>

      {/* Right: amount (+ stake for wins) + caret */}
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1 whitespace-nowrap">
            <span
              className={`font-oxanium text-[14px] font-semibold leading-[22px] ${
                isLoss ? "text-[#EA1955]" : "text-[#00E676]"
              }`}
            >
              {formatAmount(entry.amount)}
            </span>
            <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
              USDC
            </span>
          </div>
          {showStake && (
            <span className="font-oxanium text-[12px] font-semibold uppercase leading-3 tracking-[0.6px] text-[#F1F9FF]">
              ${formatBaseUnitsTruncated(entry.stake!)}
            </span>
          )}
        </div>
        <ChevronRight className="size-[15px] shrink-0 text-[#9FBAD4]" />
      </div>
    </button>
  );
}

// ─── Screen ────────────────────────────────────────────────────────────────

export interface BetHistoryScreenProps {
  /** Return to the Bets tab */
  onBack: () => void;
  /** Open the detail flow for a history entry */
  onSelect: (entry: BetHistoryEntry) => void;
  /** Settled bets from `GET /profile/bets?wallet=` (see `buildBetHistoryEntries`) */
  entries: BetHistoryEntry[];
}

export default function BetHistoryScreen({ onBack, onSelect, entries }: BetHistoryScreenProps) {
  const rows = entries;

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* Header */}
      <div className="sticky top-0 z-10 flex h-[calc(3rem+env(safe-area-inset-top,0px))] items-center border-b-[0.502px] border-[rgba(241,249,255,0.07)] bg-background/95 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-[#9FBAD4] transition-colors hover:text-[#F1F9FF]"
          aria-label="Back to bets"
        >
          <ChevronLeft className="size-[18px]" />
          <span className="font-oxanium text-[14px] font-semibold leading-[22px]">Back</span>
        </button>
        <h1 className="pointer-events-none absolute left-1/2 -translate-x-1/2 font-oxanium text-[16px] font-semibold leading-6 text-[#F1F9FF]">
          Bet History
        </h1>
      </div>

      {/* List */}
      <div className="flex flex-col px-4 pt-4">
        {rows.length === 0 ? (
          <p className="py-16 text-center font-oxanium text-xs text-[#9FBAD4]">No bet history yet</p>
        ) : (
          rows.map((entry) => (
            <BetHistoryRow key={entry.id} entry={entry} onSelect={onSelect} />
          ))
        )}
      </div>
    </div>
  );
}
