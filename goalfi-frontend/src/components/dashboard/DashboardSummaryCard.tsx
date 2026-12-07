import { ListBullets } from "@phosphor-icons/react";
import { Eye, EyeOff } from "lucide-react";

/**
 * Profile summary header — Figma 2690:3483 "Frame 477" (shared across all three tabs).
 *
 * Four stacked blocks on a 16px rhythm: the total-assets headline with its history
 * button, the wallet balance card, a three-up row splitting the total into
 * Active Bets / LP Position / Token Assets, and the rule that closes the section.
 *
 * The "Today's PnL" pill is deliberately NOT here — Figma moved it below the tab
 * control, into `TodayPnlRow` (3043:2343), next to the Profit / Loss chart it belongs to.
 */

export interface AssetTile {
  label: string;
  value: number | null;
  /** Tint for the tile label; the tile background is derived from it. */
  tone: "cyan" | "lime" | "gradient";
  /** Figma prefixes the two estimated tiles with "~". */
  approximate?: boolean;
}

export interface TodayPnl {
  amount: number;
  percent: number;
}

const money = (value: number | null, masked: boolean, approximate = false) => {
  if (masked) return "$••••";
  if (value === null || !Number.isFinite(value)) return "—";
  const formatted = `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return approximate ? `~${formatted}` : formatted;
};

const TILE_STYLES: Record<AssetTile["tone"], { container: string; label: string }> = {
  cyan: { container: "bg-[rgba(0,207,255,0.1)]", label: "text-[#00E676]" },
  lime: { container: "bg-[rgba(212,255,0,0.1)]", label: "text-[#D4FF00]" },
  // The token gradient — green to lime, no cyan. Cyan→lime is the AI-predictions gradient;
  // the designer split the two (Frame 16), and the $Goal tab already paints this one.
  gradient: {
    container: "bg-gradient-to-r from-[rgba(0,230,118,0.1)] to-[rgba(212,255,0,0.1)]",
    label: "bg-gradient-to-r from-[#00E676] to-[#D4FF00] bg-clip-text text-transparent",
  },
};

export function DashboardSummaryCard({
  total,
  walletBalance,
  tiles,
  masked,
  onTogglePrivacy,
  onDeposit,
  onWithdraw,
  onHistory,
}: {
  total: number | null;
  walletBalance: number | null;
  tiles: AssetTile[];
  masked: boolean;
  /** Privacy lives here, the first row of the persistent header — Figma 3101:4026. */
  onTogglePrivacy: () => void;
  onDeposit: () => void;
  onWithdraw: () => void;
  /** Opens the wallet history sheet — Figma 3043:2379. */
  onHistory: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      {/* Privacy + total assets — 3101:4026. The toggle sits on its own row directly above
          the total, 12px in so it lines up with "TOTAL ASSETS"; the two share one block, so
          the card's 16px rhythm doesn't open a gap between them. */}
      <div className="flex flex-col">
      <div className="flex items-center px-3">
        <button
          type="button"
          onClick={onTogglePrivacy}
          aria-pressed={masked}
          aria-label={masked ? "Show balances" : "Hide balances"}
          className="relative flex items-center gap-2 text-[#F1F9FF] before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']"
        >
          <span className="font-oxanium text-[12px] font-normal leading-[18px]">Privacy</span>
          {masked ? <EyeOff className="size-5 text-[#00E676]" /> : <Eye className="size-5" />}
        </button>
      </div>

      {/* Total assets — 3043:2384. The 12px inset is what aligns "TOTAL ASSETS"
          with "WALLET BALANCE" in the card below. */}
      <section className="flex items-start gap-2.5 p-3" aria-label="Total assets">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
            Total Assets
          </p>
          <div className="flex items-center gap-4">
            <p className="font-oxanium text-[36px] font-bold leading-9 text-[#F1F9FF]">
              {money(total, masked)}
            </p>
            <p className="font-oxanium text-[16px] font-semibold leading-6 text-[#9FBAD4]">USDC</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onHistory}
          aria-label="Wallet history"
          title="Wallet history"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] transition-colors hover:bg-[rgba(241,249,255,0.12)]"
        >
          <ListBullets className="size-5" />
        </button>
      </section>
      </div>

      {/* Wallet balance + the split of the total sit 4px apart — 2680:3055. */}
      <div className="flex flex-col gap-1">
        <section
          className="flex flex-col gap-2 rounded-[10px] bg-[rgba(0,207,255,0.1)] p-3"
          aria-label="Wallet balance"
        >
          <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#00E676]">
            Wallet balance
          </p>
          <div className="flex items-center gap-4">
            <p className="font-oxanium text-[28px] font-bold leading-9 text-[#F1F9FF]">
              {money(walletBalance, masked)}
            </p>
            <p className="font-oxanium text-[16px] font-semibold leading-6 text-[#9FBAD4]">USDC</p>
          </div>
          <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
            Instant deploy for bet, deposit to LP, or buy $GOAL
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onDeposit}
              className="flex h-9 flex-1 items-center justify-center rounded-lg bg-[#00E676] font-oxanium text-[16px] font-bold leading-6 text-[#071019]"
            >
              Deposit
            </button>
            <button
              type="button"
              onClick={onWithdraw}
              className="flex h-9 flex-1 items-center justify-center rounded-lg border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] font-oxanium text-[16px] font-bold leading-6 text-[#00E676]"
            >
              Withdraw
            </button>
          </div>
        </section>

        <div className="grid grid-cols-3 gap-1">
          {tiles.map((tile) => {
            const style = TILE_STYLES[tile.tone];
            return (
              <div key={tile.label} className={`flex flex-col rounded-lg px-2 py-1.5 ${style.container}`}>
                {/* Figma gives the label and the USDC footnote taller boxes than their
                    line heights (15px / 16px), which is what makes the tile 65px. */}
                <span className="flex h-[15px] items-center">
                  <span
                    className={`font-oxanium text-[10px] font-semibold uppercase leading-[10px] tracking-[0.2px] ${style.label}`}
                  >
                    {tile.label}
                  </span>
                </span>
                <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                  {money(tile.value, masked, tile.approximate)}
                </p>
                <span className="flex h-4 items-center">
                  <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                    USDC
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Closing rule — 2676:2599. */}
      <div className="h-px bg-[rgba(241,249,255,0.07)]" />
    </div>
  );
}
