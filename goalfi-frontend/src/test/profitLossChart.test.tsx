import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ProfitLossChart } from "@/components/dashboard/ProfitLossChart";
import { parsePnlHistory } from "@/lib/pnlHistory";

const history = (payload: unknown, window: "All" | "1W" = "All") => ({
  data: parsePnlHistory(payload, window),
  loading: false,
  unavailableReason: null,
  refresh: () => {},
});

const LOSS = {
  window: "All",
  basis: "realized",
  realizedPnl: "-29.21",
  settledCount: 17,
  asOf: 1_788_548_526,
  points: [
    { atUnix: 1_785_866_346, pnl: 17.51 },
    { atUnix: 1_785_873_066, pnl: 7.51 },
  ],
};

const EMPTY_WINDOW = {
  window: "1W",
  basis: "realized",
  realizedPnl: "0.00",
  settledCount: 0,
  asOf: null,
  points: [],
};

const props = { selectedWindow: "All" as const, onSelectWindow: () => {} };

/**
 * Figma 2876:4288 draws the card collapsed, so every assertion about the chart body has
 * to open it first.
 */
const renderOpen = (ui: React.ReactElement) => {
  const result = render(ui);
  fireEvent.click(screen.getByRole("button", { name: /profit \/ loss/i }));
  return result;
};

describe("ProfitLossChart", () => {
  it("shows the realized total with its sign and the settled count", () => {
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} />);

    expect(screen.getByText("−$29.21")).toBeTruthy();
    expect(screen.getByText(/17 settled/)).toBeTruthy();
  });

  /**
   * `basis: "realized"` means settled bets only. Without saying so, a user with a large open
   * winning bet reads this headline as their whole betting position.
   */
  it("states that open positions are not counted", () => {
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} />);
    expect(screen.getByText(/open positions are not counted/i)).toBeTruthy();
  });

  /**
   * The live 1W window returns settledCount 0 with no points. "$0.00 realized" would state an
   * outcome the user never had — they had no bets settle at all.
   */
  it("distinguishes an empty window from breaking even", () => {
    renderOpen(
      <ProfitLossChart
        {...props}
        selectedWindow="1W"
        history={history(EMPTY_WINDOW, "1W")}
      />,
    );

    expect(screen.getByText(/no bets settled in this window/i)).toBeTruthy();
    expect(screen.getByText(/no settled bets/)).toBeTruthy();
    expect(screen.queryByText(/open positions are not counted/i)).toBeNull();
  });

  it("selects every window, not just All", () => {
    const onSelectWindow = vi.fn();
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} onSelectWindow={onSelectWindow} />);

    // The pill reads "30D" (Figma 2876:4178); the engine's window is still "1M".
    const button = screen.getByRole("button", { name: "30D" });
    expect(button).toHaveProperty("disabled", false);
    button.click();
    expect(onSelectWindow).toHaveBeenCalledWith("1M");
  });

  it("masks the total under privacy mode", () => {
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} masked />);

    expect(screen.queryByText("−$29.21")).toBeNull();
    expect(screen.getByText("$••••")).toBeTruthy();
  });

  it("reports an unavailable endpoint rather than drawing an empty chart", () => {
    renderOpen(
      <ProfitLossChart
        {...props}
        history={{ ...history(LOSS), data: null, unavailableReason: "Not served here yet." }}
      />,
    );

    expect(screen.getByRole("alert").textContent).toBe("Not served here yet.");
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("starts collapsed, as the design draws it", () => {
    render(<ProfitLossChart {...props} history={history(LOSS)} />);

    expect(screen.getByRole("button", { name: /profit \/ loss/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "30D" })).toBeNull();
    expect(screen.queryByText("−$29.21")).toBeNull();
  });

  /**
   * The design draws these pills 24px tall, under the 44px tap minimum. Rather than grow them
   * past the drawing, each one extends its hit area with a `before:` overlay — so the check is
   * on that overlay, not on the pill's own height.
   */
  it("keeps all five window controls comfortably tappable", () => {
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} />);

    const pills = ["1D", "7D", "30D", "1Y", "ALL"].map((label) =>
      screen.getByRole("button", { name: label }),
    );
    expect(pills).toHaveLength(5);
    for (const pill of pills) {
      expect(pill.className).toContain("before:-inset-y-[10px]");
    }
  });

  /** Figma 2876:4189 puts the currency beside the amount, not inside it. */
  it("labels the headline with its currency", () => {
    renderOpen(<ProfitLossChart {...props} history={history(LOSS)} />);
    expect(screen.getByText("USDC")).toBeTruthy();
  });
});
