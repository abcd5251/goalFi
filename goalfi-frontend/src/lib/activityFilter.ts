import type { TransactionType } from "@/services/riskEngine";

/**
 * The Global Activity filter — Figma 3060:2861.
 *
 * The four categories are the engine's own `group` values under the names the design uses,
 * so the filter is expressed as a set of `TransactionType`s and sent to
 * `GET /profile/transactions?types=`. Filtering server-side is what keeps it honest across
 * pagination: filtering the loaded page client-side would show "no LP activity" purely
 * because the first 25 rows happened to be bets.
 */

export const ACTIVITY_CATEGORIES = ["bets", "lp", "usdc", "dividends"] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  bets: "Bets",
  lp: "Liquidity Provider",
  usdc: "USDC Wallet",
  dividends: "Dividends",
};

const TYPES_BY_CATEGORY: Record<ActivityCategory, TransactionType[]> = {
  bets: ["BET_PLACED", "BET_WON", "BET_LOST", "BET_REFUNDED"],
  lp: ["LP_DEPOSIT", "LP_WITHDRAWAL"],
  usdc: ["USDC_DEPOSIT", "USDC_WITHDRAWAL"],
  dividends: ["DIVIDEND_PAYOUT"],
};

/**
 * The `?types=` value for a selection, or `undefined` for "All" — an empty selection is
 * "everything", not "nothing", which is also what an unchecked-everything state means to a
 * user who just cleared the last box.
 */
export function activityTypes(selected: readonly ActivityCategory[]): TransactionType[] | undefined {
  if (selected.length === 0 || selected.length === ACTIVITY_CATEGORIES.length) return undefined;
  return ACTIVITY_CATEGORIES.filter((category) => selected.includes(category)).flatMap(
    (category) => TYPES_BY_CATEGORY[category],
  );
}

/** What the collapsed control reads: "All", one category, or "2 selected". */
export function activityFilterLabel(selected: readonly ActivityCategory[]): string {
  if (activityTypes(selected) === undefined) return "All";
  if (selected.length === 1) return ACTIVITY_CATEGORY_LABELS[selected[0]];
  return `${selected.length} selected`;
}

/** Toggling a category off the list, keeping the canonical category order. */
export function toggleActivityCategory(
  selected: readonly ActivityCategory[],
  category: ActivityCategory,
): ActivityCategory[] {
  const next = selected.includes(category)
    ? selected.filter((entry) => entry !== category)
    : [...selected, category];
  return ACTIVITY_CATEGORIES.filter((entry) => next.includes(entry));
}
