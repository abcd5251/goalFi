/**
 * Maps risk-engine `GET /profile/transactions?wallet=` rows onto the Wallet History UI.
 *
 * The endpoint returns unsigned amounts plus a `direction`, screaming-snake types and
 * screaming-snake statuses; the screen wants a signed number, a glyph, a label and a
 * title-cased status. Unknown types are humanised rather than dropped, so a row type the
 * backend adds later still shows up instead of silently disappearing from the ledger.
 */

import type { TransactionItem } from "@/services/riskEngine";
import type {
  WalletHistoryEntry,
  WalletHistoryIcon,
  WalletHistoryStatus,
} from "@/components/WalletHistoryScreen";

const ROW_BY_TYPE: Record<string, { icon: WalletHistoryIcon; label: string }> = {
  USDC_DEPOSIT: { icon: "deposit", label: "USDC Deposit" },
  USDC_WITHDRAWAL: { icon: "withdraw", label: "USDC Withdrawal" },
  BET_PLACED: { icon: "coins", label: "Bet Placed" },
  BET_WON: { icon: "won", label: "Bet Won" },
  BET_LOST: { icon: "lost", label: "Bet Lost" },
  BET_REFUNDED: { icon: "refund", label: "Bet Refunded" },
  LP_DEPOSIT: { icon: "deposit", label: "LP Deposit" },
  LP_WITHDRAWAL: { icon: "withdraw", label: "LP Withdrawal" },
  DIVIDEND_PAYOUT: { icon: "dividend", label: "Dividend Payout" },
};

const STATUS_LABELS: Record<string, WalletHistoryStatus> = {
  ON_HOLD: "On Hold",
  PENDING: "Pending",
  PROCESSING: "Processing",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
};

/** "BET_SOMETHING_NEW" → "Bet Something New", so an unmapped type still reads as a row. */
function humanizeType(type: string): string {
  return type
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function iconForUnknownType(type: string): WalletHistoryIcon {
  if (type.includes("DEPOSIT")) return "deposit";
  if (type.includes("WITHDRAW")) return "withdraw";
  if (type.includes("DIVIDEND")) return "dividend";
  if (type.includes("REFUND")) return "refund";
  return "coins";
}

/** "Jul 14, 2025 · 14:32" — the format the row renders verbatim. */
export function formatHistoryDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";

  const date = new Date(ms);
  const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${day} · ${time}`;
}

export function toWalletHistoryEntry(item: TransactionItem): WalletHistoryEntry {
  const known = ROW_BY_TYPE[item.type];
  const magnitude = Math.abs(Number(item.amount));

  return {
    id: item.id,
    icon: known?.icon ?? iconForUnknownType(item.type),
    label: known?.label ?? humanizeType(item.type),
    date: formatHistoryDate(item.timestamp),
    // The API amount is unsigned; `direction` is what makes a row a debit.
    amount: (item.direction === "debit" ? -1 : 1) * (Number.isFinite(magnitude) ? magnitude : 0),
    currency: item.currency || "USDC",
    status: STATUS_LABELS[item.status] ?? "Pending",
  };
}

export function toWalletHistoryEntries(items: TransactionItem[]): WalletHistoryEntry[] {
  return items.map(toWalletHistoryEntry);
}
