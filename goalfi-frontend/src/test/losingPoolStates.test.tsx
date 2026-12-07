import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlatformAprTile } from "@/components/PlatformAprTile";
import { YourAprTile } from "@/components/YourAprTile";
import { NavStepChart } from "@/components/NavStepChart";
import { ReserveHealthTile } from "@/components/dashboard/ReserveHealthTile";
import { protectionTierForLabel } from "@/lib/reserveTiers";
import {
  isLossRate,
  navTrend,
  PLATFORM_APR_LOSS_NOTE,
  YOUR_APR_LOSS_NOTE,
  rateSurface,
  SURFACE_NEGATIVE,
  SURFACE_NEUTRAL,
  SURFACE_POSITIVE,
} from "@/lib/aprWindows";

/**
 * The losing pool is the live pool. On 2026-09-11 `/vault/platform-apr` reported −6.05% over
 * 7D and −3.10% over 30D, `/vault/nav-curve` fell 1.014696 → 1.013811, and `/vault/health`
 * reported 0.51% reserve health at the "Fully Shared" tier with a 0% cap.
 *
 * Every mock and Figma frame draws a healthy, profitable pool, so these states shipped on
 * colours chosen for the opposite case. These tests pin the live numbers.
 */

const LIVE_FALLING_NAV = [
  { nav: 1.014696, atUnix: 1_788_548_523 },
  { nav: 1.013811, atUnix: 1_788_987_362 },
];

const platformApr = (rate: number) => ({
  data: {
    asOf: 1_788_987_362,
    defaultWindow: "30D" as const,
    windows: { "7D": -0.0605, "30D": rate, "1Y": null, All: rate },
    volatileWindows: ["7D"],
  },
  loading: false,
  unavailableReason: null,
  refresh: () => {},
});

const yourApr = (rate: number) => ({
  status: "live" as const,
  yourApr: rate,
  navReturn: rate,
  dividendReturn: 0,
  holdingDays: 42,
  method: "xirr" as const,
  daysUntilLive: null,
  loading: false,
  unavailableReason: null,
  refresh: () => {},
});

const surfaceOf = (element: HTMLElement | null) => element?.style.backgroundColor ?? "";
const rgb = (rgba: string) => rgba.replace(/\s/g, "");

describe("rateSurface", () => {
  it("tints by the same rounded sign the figure is coloured by", () => {
    expect(rateSurface(-0.031)).toBe(SURFACE_NEGATIVE);
    expect(rateSurface(0.0255)).toBe(SURFACE_POSITIVE);
    expect(rateSurface(0)).toBe(SURFACE_NEUTRAL);
    // Rounds to "0.00%", so the card must not claim a loss the digits do not show.
    expect(rateSurface(-0.0000004)).toBe(SURFACE_NEUTRAL);
    expect(rateSurface(null)).toBe(SURFACE_NEUTRAL);
  });
});

describe("inline loss notes", () => {
  /**
   * §12.1's full disclosure lives behind each tile's (i). A negative headline is a question the
   * LP asks the instant they see it, so the answer belongs on the card face too.
   */
  it("explains a negative Platform APR without making the reader open the tooltip", () => {
    render(
      <PlatformAprTile apr={platformApr(-0.031)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );
    expect(screen.getByText(PLATFORM_APR_LOSS_NOTE)).toBeTruthy();
  });

  it("explains a negative Your APR the same way", () => {
    render(<YourAprTile apr={yourApr(-0.2878)} />);
    expect(screen.getByText(YOUR_APR_LOSS_NOTE)).toBeTruthy();
  });

  /** A gloss on every state is noise the eye learns to skip — including when it matters. */
  it("stays silent when the pool is making money", () => {
    render(
      <PlatformAprTile apr={platformApr(0.0255)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );
    expect(screen.queryByText(PLATFORM_APR_LOSS_NOTE)).toBeNull();
  });

  it("stays silent under privacy mode, which is hiding the sign too", () => {
    render(
      <PlatformAprTile
        apr={platformApr(-0.031)}
        selectedWindow="30D"
        onSelectWindow={() => {}}
        masked
      />,
    );
    expect(screen.queryByText(PLATFORM_APR_LOSS_NOTE)).toBeNull();
  });

  it("tracks the rounded sign, like every other sign-driven decision here", () => {
    expect(isLossRate(-0.031)).toBe(true);
    expect(isLossRate(-0.0000004)).toBe(false);
    expect(isLossRate(0.02)).toBe(false);
  });
});

describe("Platform APR tile at a loss", () => {
  it("prints the negative rate rather than hiding or clamping it", () => {
    render(
      <PlatformAprTile apr={platformApr(-0.031)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );
    expect(screen.getByText("-3.10%")).toBeTruthy();
  });

  /** A green card holding a red number is a mixed signal at the worst possible moment. */
  it("drops the green wash when the pool is losing money", () => {
    const { container } = render(
      <PlatformAprTile apr={platformApr(-0.031)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );
    expect(rgb(surfaceOf(container.firstChild as HTMLElement))).toBe(rgb(SURFACE_NEGATIVE));
  });

  it("keeps the green wash when the pool is making money", () => {
    const { container } = render(
      <PlatformAprTile apr={platformApr(0.0255)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );
    expect(rgb(surfaceOf(container.firstChild as HTMLElement))).toBe(rgb(SURFACE_POSITIVE));
  });

  /** Privacy mode must not leak the direction of the number it is masking. */
  it("stays neutral under privacy mode", () => {
    const { container } = render(
      <PlatformAprTile
        apr={platformApr(-0.031)}
        selectedWindow="30D"
        onSelectWindow={() => {}}
        masked
      />,
    );
    expect(rgb(surfaceOf(container.firstChild as HTMLElement))).toBe(rgb(SURFACE_NEUTRAL));
  });
});

describe("Your APR tile at a loss", () => {
  it("tints by the LP's own result, not the pool's", () => {
    const { container } = render(<YourAprTile apr={yourApr(-0.2878)} />);

    expect(screen.getAllByText("-28.78%").length).toBeGreaterThan(0);
    expect(rgb(surfaceOf(container.firstChild as HTMLElement))).toBe(rgb(SURFACE_NEGATIVE));
  });

  it("stays neutral when there is no result to colour", () => {
    const { container } = render(
      <YourAprTile apr={{ ...yourApr(0), status: "no-position", yourApr: null }} />,
    );
    expect(rgb(surfaceOf(container.firstChild as HTMLElement))).toBe(rgb(SURFACE_NEUTRAL));
  });
});

describe("navTrend", () => {
  it("reads the net move across the window", () => {
    expect(navTrend(LIVE_FALLING_NAV)).toBeLessThan(0);
    expect(navTrend([{ nav: 1.0 }, { nav: 1.02 }])).toBeCloseTo(0.02, 6);
  });

  /** One settlement has no direction — neutral is honest, green is a claim. */
  it("has no opinion about a series too short to have moved", () => {
    expect(navTrend([{ nav: 1.0 }])).toBeNull();
    expect(navTrend([])).toBeNull();
  });
});

describe("NAV chart at a loss", () => {
  it("draws a falling curve in the loss colour, not the gain colour", () => {
    const { container } = render(<NavStepChart points={LIVE_FALLING_NAV} window="7D" />);

    const stroked = container.querySelector("path[data-series='nav']");
    expect(stroked?.getAttribute("stroke")).toBe("#EA1955");
    // The min/max markers are part of the same statement and must agree with the line.
    expect(container.querySelector("circle")?.getAttribute("fill")).toBe("#EA1955");
  });

  /** Figma 2751:5170: a lime step over a green wash. */
  it("draws a rising curve in the design's lime", () => {
    const { container } = render(
      <NavStepChart
        points={[
          { nav: 1.0, atUnix: 1_788_548_523 },
          { nav: 1.02, atUnix: 1_788_987_362 },
        ]}
      />,
    );

    const stroked = container.querySelector("path[data-series='nav']");
    expect(stroked?.getAttribute("stroke")).toBe("#D4FF00");
  });

  /** One settlement has no direction, so it is never painted as a loss. */
  it("never paints a single settlement as a loss", () => {
    const { container } = render(<NavStepChart points={[{ nav: 1.0, atUnix: 1_788_548_523 }]} />);

    const stroked = container.querySelector("path[data-series='nav']");
    expect(stroked?.getAttribute("stroke")).toBe("#D4FF00");
  });
});

describe("Reserve health at the Fully Shared floor", () => {
  const shared = protectionTierForLabel("Fully Shared", 0.51);

  it("renders the live 0.51% water level against a 0% cap", () => {
    render(<ReserveHealthTile reserveHealthPercent={0.51} tier={shared} masked={false} />);

    expect(screen.getByText("0.0%")).toBeTruthy();
    expect(screen.getByText("Fully Shared")).toBeTruthy();
    expect(screen.getByText(/the reserve covers nothing beyond your own fixed cap/i)).toBeTruthy();
  });

  /**
   * The cap is the half that matters — a high water level with a 0% cap still leaves the LP
   * fully exposed — so it must not be painted in the same highlight colour as a healthy 3%.
   */
  it("paints the figure and the cap in the tier's colour, not a fixed highlight", () => {
    render(<ReserveHealthTile reserveHealthPercent={0.51} tier={shared} masked={false} />);

    expect(screen.getByText("0.0%").style.color).toBe("rgb(234, 25, 85)");
    expect(screen.getByText("0.51%").style.color).toBe("rgb(234, 25, 85)");
  });

  it("uses the protective colour at the healthy tier the mocks draw", () => {
    const maximum = protectionTierForLabel("Maximum Protection", 28);
    render(<ReserveHealthTile reserveHealthPercent={28} tier={maximum} masked={false} />);

    expect(screen.getByText("3%").style.color).toBe("rgb(0, 230, 118)");
    expect(screen.queryByText(/the reserve covers nothing/i)).toBeNull();
  });

  it("keeps the time-window controls large enough to tap", () => {
    render(
      <PlatformAprTile apr={platformApr(-0.031)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );

    expect(screen.getByRole("button", { name: "90D" }).className).toContain("min-h-9");
  });
});

/**
 * 90D landed engine-side on 2026-09-14. Token §XIII names 7 / 30 / 90d as the candidate bases
 * for Line ①'s rolling rate, so the window has to be selectable rather than only served.
 */
describe("90D window", () => {
  it("offers 90D between 30D and 1Y on the APR selector", () => {
    render(
      <PlatformAprTile apr={platformApr(-0.031)} selectedWindow="30D" onSelectWindow={() => {}} />,
    );

    const labels = screen
      .getAllByRole("button")
      .map((b) => b.textContent?.trim())
      .filter((t) => t && /^(7D|30D|90D|1Y|All)$/.test(t));
    expect(labels).toEqual(["7D", "30D", "90D", "1Y", "All"]);
  });

  it("renders the 90D rate when it is the selected window", () => {
    const apr = platformApr(-0.031);
    apr.data.windows["90D"] = -0.031007981457828192;
    render(<PlatformAprTile apr={apr} selectedWindow="90D" onSelectWindow={() => {}} />);

    expect(screen.getByText("Platform APR (90D, annualized)")).toBeTruthy();
    expect(screen.getByText("-3.10%")).toBeTruthy();
  });
});
