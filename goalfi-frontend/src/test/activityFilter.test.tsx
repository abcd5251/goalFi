import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import WalletHistoryScreen from "@/components/WalletHistoryScreen";
import { ActivityFilter } from "@/components/ActivityFilter";
import {
  activityFilterLabel,
  activityTypes,
  toggleActivityCategory,
} from "@/lib/activityFilter";

describe("activity filter selection", () => {
  /**
   * An empty selection — and a selection of everything — both mean "don't narrow the query".
   * Sending `types=` for all nine types would be the same request with a longer URL, and an
   * empty `types=` would be a request for nothing at all.
   */
  it("asks the API for no narrowing when everything is selected", () => {
    expect(activityTypes([])).toBeUndefined();
    expect(activityTypes(["bets", "lp", "usdc", "dividends"])).toBeUndefined();
  });

  it("maps each category onto the engine's transaction types", () => {
    expect(activityTypes(["bets"])).toEqual(["BET_PLACED", "BET_WON", "BET_LOST", "BET_REFUNDED"]);
    expect(activityTypes(["dividends"])).toEqual(["DIVIDEND_PAYOUT"]);
    expect(activityTypes(["usdc", "lp"])).toEqual([
      "LP_DEPOSIT",
      "LP_WITHDRAWAL",
      "USDC_DEPOSIT",
      "USDC_WITHDRAWAL",
    ]);
  });

  it("labels the closed control by what is selected", () => {
    expect(activityFilterLabel([])).toBe("All");
    expect(activityFilterLabel(["lp"])).toBe("Liquidity Provider");
    expect(activityFilterLabel(["bets", "dividends"])).toBe("2 selected");
  });

  it("toggles a category without disturbing the canonical order", () => {
    expect(toggleActivityCategory(["dividends"], "bets")).toEqual(["bets", "dividends"]);
    expect(toggleActivityCategory(["bets", "dividends"], "bets")).toEqual(["dividends"]);
  });
});

describe("ActivityFilter", () => {
  it("opens onto the five options from the design", () => {
    render(<ActivityFilter selected={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /filter activity/i }));

    expect(screen.getByText("Select Activity")).toBeTruthy();
    for (const label of ["All", "Bets", "Liquidity Provider", "USDC Wallet", "Dividends"]) {
      expect(screen.getByRole("checkbox", { name: label })).toBeTruthy();
    }
  });

  it("checks All while nothing is narrowed, and the category once it is", () => {
    const { rerender } = render(<ActivityFilter selected={[]} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /filter activity/i }));

    expect(screen.getByRole("checkbox", { name: "All" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("checkbox", { name: "Bets" }).getAttribute("aria-checked")).toBe("false");

    rerender(<ActivityFilter selected={["bets"]} onChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: "All" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("checkbox", { name: "Bets" }).getAttribute("aria-checked")).toBe("true");
  });

  it("reports a category tap, and clears back to All", () => {
    const onChange = vi.fn();
    render(<ActivityFilter selected={["bets"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /filter activity/i }));

    fireEvent.click(screen.getByRole("checkbox", { name: "Dividends" }));
    expect(onChange).toHaveBeenCalledWith(["bets", "dividends"]);

    fireEvent.click(screen.getByRole("checkbox", { name: "All" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe("Global Activity screen", () => {
  it("is titled Global Activity and carries the filter", () => {
    render(<WalletHistoryScreen onBack={() => {}} categories={[]} onCategoriesChange={() => {}} />);

    expect(screen.getByRole("heading", { name: "Global Activity" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /filter activity/i })).toBeTruthy();
  });

  /**
   * An empty filtered result is "nothing of this kind", not "you have no history" — the
   * second sentence would be wrong for anyone who simply has no LP activity.
   */
  it("distinguishes an empty filter from an empty ledger", () => {
    const { rerender } = render(<WalletHistoryScreen onBack={() => {}} entries={[]} />);
    expect(screen.getByText("No activity yet")).toBeTruthy();

    rerender(<WalletHistoryScreen onBack={() => {}} entries={[]} categories={["lp"]} />);
    expect(screen.getByText("No activity in this filter")).toBeTruthy();
  });
});
