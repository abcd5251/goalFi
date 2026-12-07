import { ChevronLeft } from "lucide-react";
import { ActivityFilter } from "@/components/ActivityFilter";
import type { ActivityCategory } from "@/lib/activityFilter";
import handDepositIcon from "@/assets/wallet-history/hand-deposit.svg";
import handWithdrawIcon from "@/assets/wallet-history/hand-withdraw.svg";
import coinsIcon from "@/assets/wallet-history/coins.svg";
import checkCircleIcon from "@/assets/wallet-history/check-circle.svg";
import xCircleIcon from "@/assets/wallet-history/x-circle.svg";
import handArrowDownIcon from "@/assets/wallet-history/hand-arrow-down.svg";
import handCoinsIcon from "@/assets/wallet-history/hand-coins.svg";

// ─── Types ────────────────────────────────────────────────────────────────────

export type WalletHistoryIcon =
  | "deposit"
  | "withdraw"
  | "coins"
  | "won"
  | "lost"
  | "refund"
  | "dividend";

export type WalletHistoryStatus =
  | "Completed"
  | "On Hold"
  | "Processing"
  | "Pending"
  | "Cancelled"
  | "Failed";

export interface WalletHistoryEntry {
  id: string;
  /** Which colored glyph to show */
  icon: WalletHistoryIcon;
  /** Row title, e.g. "USDC Deposit", "Bet Won" */
  label: string;
  /** Pre-formatted timestamp, e.g. "Jul 14, 2025 · 14:32" */
  date: string;
  /** Signed amount in the given currency */
  amount: number;
  /** Currency label, e.g. "USDC" */
  currency: string;
  /** Settlement status — drives the amount colour + footer label */
  status: WalletHistoryStatus;
}

const ICON_SRC: Record<WalletHistoryIcon, string> = {
  deposit: handDepositIcon,
  withdraw: handWithdrawIcon,
  coins: coinsIcon,
  won: checkCircleIcon,
  lost: xCircleIcon,
  refund: handArrowDownIcon,
  dividend: handCoinsIcon,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatAmount(value: number): string {
  const sign = value < 0 ? "-" : "+";
  return `${sign} $${Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Settled rows colour by direction; in-flight rows (Processing/Pending) stay neutral.
function amountColor(entry: WalletHistoryEntry): string {
  if (entry.status === "Processing" || entry.status === "Pending") return "text-[#F1F9FF]";
  if (entry.status === "On Hold") return "text-[#FF9500]";
  // Cancelled/failed rows never moved money — don't paint them as a real debit/credit.
  if (entry.status === "Cancelled" || entry.status === "Failed") return "text-[#9FBAD4]";
  return entry.amount < 0 ? "text-[#EA1955]" : "text-[#00E676]";
}

// ─── Row ────────────────────────────────────────────────────────────────────

function WalletHistoryRow({ entry }: { entry: WalletHistoryEntry }) {
  return (
    <div className="flex h-14 items-center justify-between gap-2 border-b-[0.502px] border-[rgba(241,249,255,0.07)] pl-5 pr-4">
      {/* Left: icon tile + label/date */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(241,249,255,0.07)] bg-[#0b151f]">
          <img src={ICON_SRC[entry.icon]} alt="" width={24} height={24} loading="lazy" decoding="async" className="size-6" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate font-oxanium text-[14px] font-normal leading-[22px] text-[#F1F9FF]">
            {entry.label}
          </p>
          <p className="truncate font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
            {entry.date}
          </p>
        </div>
      </div>

      {/* Right: amount + status */}
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <div className="flex items-center gap-1 whitespace-nowrap">
          <span className={`font-oxanium text-[14px] font-semibold leading-[22px] ${amountColor(entry)}`}>
            {formatAmount(entry.amount)}
          </span>
          <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
            {entry.currency}
          </span>
        </div>
        <span className="font-oxanium text-[12px] font-semibold uppercase leading-3 tracking-[0.6px] text-[#9FBAD4]">
          {entry.status}
        </span>
      </div>
    </div>
  );
}

// ─── Screen ────────────────────────────────────────────────────────────────

export interface WalletHistoryScreenProps {
  /** Return to the Wallet tab */
  onBack: () => void;
  /** Categories the ledger is narrowed to — empty means "All" (Figma 3060:2861) */
  categories?: readonly ActivityCategory[];
  onCategoriesChange?: (next: ActivityCategory[]) => void;
  /** Rows from `GET /profile/transactions?wallet=`, newest first */
  entries?: WalletHistoryEntry[];
  /** First page in flight — shows a loading line instead of the empty state */
  loading?: boolean;
  /** Fetch failure to surface instead of pretending the ledger is empty */
  error?: string | null;
  /** Present when the API returned a `nextCursor` — renders "Load more" */
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

export default function WalletHistoryScreen({
  onBack,
  categories = [],
  onCategoriesChange,
  entries,
  loading = false,
  error = null,
  onLoadMore,
  loadingMore = false,
}: WalletHistoryScreenProps) {
  const rows = entries ?? [];

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* Header */}
      <div className="sticky top-0 z-10 flex h-[calc(3rem+env(safe-area-inset-top,0px))] items-center border-b-[0.502px] border-[rgba(241,249,255,0.07)] bg-background/95 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-[#9FBAD4] transition-colors hover:text-[#F1F9FF]"
          aria-label="Back to wallet"
        >
          <ChevronLeft className="size-[18px]" />
          <span className="font-oxanium text-[14px] font-semibold leading-[22px]">Back</span>
        </button>
        <h1 className="pointer-events-none absolute left-1/2 -translate-x-1/2 font-oxanium text-[16px] font-semibold leading-6 text-[#F1F9FF]">
          Global Activity
        </h1>
      </div>

      {/* Filter — Figma 3060:2912 collapsed, 3060:2861 open. It sits between the header and
          the list, 16px clear of both. */}
      {onCategoriesChange && (
        <div className="px-4 pt-4">
          <ActivityFilter selected={categories} onChange={onCategoriesChange} />
        </div>
      )}

      {/* List */}
      <div className="flex flex-col px-4 pt-4">
        {rows.map((entry) => (
          <WalletHistoryRow key={entry.id} entry={entry} />
        ))}

        {rows.length === 0 && loading && (
          <p className="py-16 text-center font-oxanium text-xs text-[#9FBAD4]">Loading activity…</p>
        )}

        {rows.length === 0 && !loading && error && (
          <p className="py-16 text-center font-oxanium text-xs text-[#EA1955]">{error}</p>
        )}

        {rows.length === 0 && !loading && !error && (
          <p className="py-16 text-center font-oxanium text-xs text-[#9FBAD4]">
            {categories.length > 0 ? "No activity in this filter" : "No activity yet"}
          </p>
        )}

        {rows.length > 0 && error && (
          <p className="pt-4 text-center font-oxanium text-xs text-[#EA1955]">{error}</p>
        )}

        {rows.length > 0 && onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] mt-4 h-9 w-full rounded-[8px] bg-[rgba(241,249,255,0.07)] font-oxanium text-[13px] font-semibold text-[#9FBAD4] transition-colors hover:text-[#F1F9FF] disabled:opacity-40"
          >
            {loadingMore ? "Loading…" : "Load more"}
          </button>
        )}

        {/* Deposits, dividends and refunds are not indexed yet on the backend — say so
            rather than letting their absence read as "you never deposited". */}
        {rows.length > 0 && (
          <p className="pt-4 text-center font-oxanium text-[10px] leading-[14px] tracking-[0.2px] text-[#4F545F]">
            Deposits, refunds and dividend payouts are still being indexed and will appear here once available.
          </p>
        )}
      </div>
    </div>
  );
}
