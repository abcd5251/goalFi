import { describe, expect, it } from "vitest";
import { formatHistoryDate, toWalletHistoryEntries, toWalletHistoryEntry } from "@/lib/walletHistory";
import type { TransactionItem } from "@/services/riskEngine";

function item(overrides: Partial<TransactionItem> = {}): TransactionItem {
  return {
    id: "bet:777",
    type: "BET_PLACED",
    group: "BET",
    direction: "debit",
    amount: "137.00",
    currency: "USDC",
    status: "ON_HOLD",
    timestamp: "2026-07-14T14:32:00.000Z",
    txHash: null,
    ...overrides,
  } as TransactionItem;
}

describe("wallet history mapping", () => {
  it("signs the amount from direction, since the API always sends it unsigned", () => {
    expect(toWalletHistoryEntry(item({ direction: "debit", amount: "137.00" })).amount).toBe(-137);
    expect(toWalletHistoryEntry(item({ direction: "credit", amount: "137.00" })).amount).toBe(137);
  });

  it("keeps a debit negative even when the backend already signed it", () => {
    expect(toWalletHistoryEntry(item({ direction: "debit", amount: "-42.5" })).amount).toBe(-42.5);
  });

  it("maps every Phase-1 and Phase-2 row type to a label and glyph", () => {
    const types: TransactionItem["type"][] = [
      "USDC_DEPOSIT",
      "USDC_WITHDRAWAL",
      "BET_PLACED",
      "BET_WON",
      "BET_LOST",
      "BET_REFUNDED",
      "LP_DEPOSIT",
      "LP_WITHDRAWAL",
      "DIVIDEND_PAYOUT",
    ];

    const labels = toWalletHistoryEntries(types.map((type) => item({ type, id: type }))).map((e) => e.label);

    expect(labels).toEqual([
      "USDC Deposit",
      "USDC Withdrawal",
      "Bet Placed",
      "Bet Won",
      "Bet Lost",
      "Bet Refunded",
      "LP Deposit",
      "LP Withdrawal",
      "Dividend Payout",
    ]);
  });

  it("humanises an unrecognised type instead of dropping the row", () => {
    const entry = toWalletHistoryEntry(item({ type: "STAKING_REWARD" as TransactionItem["type"] }));

    expect(entry.label).toBe("Staking Reward");
    expect(entry.icon).toBe("coins");
  });

  it("title-cases the API statuses the screen renders", () => {
    const statuses: TransactionItem["status"][] = [
      "ON_HOLD",
      "PENDING",
      "PROCESSING",
      "COMPLETED",
      "CANCELLED",
      "FAILED",
    ];

    expect(toWalletHistoryEntries(statuses.map((status) => item({ status, id: status }))).map((e) => e.status)).toEqual([
      "On Hold",
      "Pending",
      "Processing",
      "Completed",
      "Cancelled",
      "Failed",
    ]);
  });

  it("renders an unparseable timestamp as a dash rather than 'Invalid Date'", () => {
    expect(formatHistoryDate("not-a-date")).toBe("—");
  });

  it("formats a valid timestamp as 'Mon D, YYYY · HH:MM'", () => {
    expect(formatHistoryDate("2026-07-14T14:32:00.000Z")).toMatch(/^\w{3} \d{1,2}, 2026 · \d{2}:\d{2}$/);
  });
});
