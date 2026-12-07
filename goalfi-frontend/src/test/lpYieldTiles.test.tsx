import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LpYieldTiles } from "@/components/dashboard/LpYieldTiles";
import { RATE_NEGATIVE } from "@/lib/aprWindows";
import type { YourApr } from "@/hooks/useYourApr";

/**
 * The three-up row under "My LP position" — Figma 2717:4809 / 4816 / 4823.
 *
 * It replaced the stacked `YourAprTile` on the LP tab, so the guarantees that tile carried
 * have to survive the move: the split is still shown, a loss is still coloured as one, and
 * every non-live state still says what it is instead of quietly rendering three dashes.
 */

const live: YourApr = {
  status: "live",
  yourApr: 0.17,
  navReturn: 0.078,
  dividendReturn: 0.092,
  holdingDays: 45,
  daysUntilLive: null,
  method: "xirr",
  loading: false,
  unavailableReason: null,
  refresh: () => {},
};

describe("LpYieldTiles", () => {
  it("shows the total beside the two halves it decomposes into", () => {
    render(<LpYieldTiles apr={live} masked={false} />);

    expect(screen.getByText("YOUR APR")).toBeTruthy();
    expect(screen.getByText("17.00%")).toBeTruthy();
    expect(screen.getByText("BASE YIELD")).toBeTruthy();
    expect(screen.getByText("7.80%")).toBeTruthy();
    expect(screen.getByText("LOCK BOOSTED YIELD")).toBeTruthy();
    expect(screen.getByText("9.20%")).toBeTruthy();
  });

  /** The live vault has reported −28.78%. A loss painted like a gain is the bug this avoids. */
  it("paints a negative figure red even though the design's default is white", () => {
    render(<LpYieldTiles apr={{ ...live, yourApr: -0.2878 }} masked={false} />);

    expect(screen.getByText("-28.78%").style.color).toBe("rgb(234, 25, 85)");
    expect(RATE_NEGATIVE).toBe("#EA1955");
  });

  it("keeps a positive figure in the design's text/primary", () => {
    render(<LpYieldTiles apr={live} masked={false} />);
    expect(screen.getByText("17.00%").style.color).toBe("rgb(241, 249, 255)");
  });

  /** §4.4: annualizing a two-day gain reads as thousands of percent, so no figure is shown. */
  it("names the state rather than showing bare dashes while the record is building", () => {
    render(
      <LpYieldTiles
        apr={{ ...live, status: "building", yourApr: null, daysUntilLive: 3 }}
        masked={false}
      />,
    );

    expect(screen.getByText(/Building your track record/)).toBeTruthy();
    expect(screen.getAllByText("—").length).toBe(3);
  });

  /** §4.2: a simplified computation may be published, but not as a plain "Live" claim. */
  it("marks a simplified computation as an estimate", () => {
    render(<LpYieldTiles apr={{ ...live, method: "simplified" }} masked={false} />);

    expect(screen.getByText("YOUR APR ~")).toBeTruthy();
    expect(screen.getByText(/weighted as a single period/)).toBeTruthy();
  });

  it("hides every figure under privacy mode", () => {
    render(<LpYieldTiles apr={live} masked />);
    expect(screen.getAllByText("••••").length).toBe(3);
    expect(screen.queryByText("17.00%")).toBeNull();
  });

  /** §4.6: the gap against the Platform APR reads as a bug unless something explains it. */
  it("offers the divergence explanation", () => {
    const onDivergenceInfo = vi.fn();
    render(<LpYieldTiles apr={live} masked={false} onDivergenceInfo={onDivergenceInfo} />);

    fireEvent.click(screen.getByText(/Why is this different/));
    expect(onDivergenceInfo).toHaveBeenCalled();
  });

  it("puts the calculation basis behind the Your APR tile itself", () => {
    const onInfo = vi.fn();
    render(<LpYieldTiles apr={live} masked={false} onInfo={onInfo} />);

    fireEvent.click(screen.getByRole("button", { name: "How Your APR is calculated" }));
    expect(onInfo).toHaveBeenCalled();
  });
});
