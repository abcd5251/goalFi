import { ListBullets } from "@phosphor-icons/react";
import type { TodayPnl } from "./DashboardSummaryCard";

/**
 * Today's PnL pill and the bet-history button — Figma 3043:2533.
 *
 * This pill used to live inside the total-assets block; the redesign moved it down here,
 * directly above the Profit / Loss chart whose number it previews (Frame 526, 3043:2343).
 */
export function TodayPnlRow({
  todayPnl,
  masked,
  onHistory,
}: {
  /**
   * 24h change on total assets. `null` whenever no portfolio time series backs it —
   * the platform has no such series today, and a cumulative bet PnL mislabelled
   * "Today's" would be a fabricated number.
   */
  todayPnl: TodayPnl | null;
  masked: boolean;
  onHistory: () => void;
}) {
  // A move that rounds to $0.00 is flat: it must not wear a loss colour or a "−" sign.
  const flat = todayPnl !== null && Math.abs(todayPnl.amount) < 0.005 && Math.abs(todayPnl.percent) < 0.05;
  const positive = todayPnl !== null && todayPnl.amount >= 0;
  const tone =
    todayPnl === null || flat ? "text-[#9FBAD4]" : positive ? "text-[#00E676]" : "text-[#EA1955]";
  const sign = flat ? "" : positive ? "+" : "−";
  const text =
    todayPnl === null
      ? "—"
      : `${sign}$${Math.abs(todayPnl.amount).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} (${sign}${Math.abs(todayPnl.percent).toFixed(1)}%)`;

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 rounded-[4px] bg-[rgba(241,249,255,0.07)] px-3 py-[5px]">
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
          Today&apos;s PnL
        </span>
        <span className={`font-oxanium text-[14px] font-semibold leading-[22px] ${tone}`}>
          {masked ? "$••••" : text}
        </span>
      </div>
      <button
        type="button"
        onClick={onHistory}
        aria-label="Bet history"
        title="Bet history"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] transition-colors hover:bg-[rgba(241,249,255,0.12)]"
      >
        <ListBullets className="size-5" />
      </button>
    </div>
  );
}
