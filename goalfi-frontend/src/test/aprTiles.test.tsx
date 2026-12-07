import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PlatformAprTile } from "@/components/PlatformAprTile";
import { YourAprTile } from "@/components/YourAprTile";
import type { PlatformApr } from "@/hooks/usePlatformApr";
import type { YourApr } from "@/hooks/useYourApr";

/** The live `/vault/platform-apr` payload: no 1Y yet, and the engine flags 7D as volatile. */
const APR: PlatformApr = {
  data: {
    asOf: 1787693762,
    defaultWindow: "30D",
    windows: {
      "7D": 2.5588898528719315,
      "30D": 2.5588898528719315,
      "1Y": null,
      All: 2.5588898528719315,
    },
    volatileWindows: ["7D"],
  },
  loading: false,
  unavailableReason: null,
  refresh: () => {},
};

const noop = () => {};

describe("PlatformAprTile", () => {
  it("states the window and annualization in the label (§3.4)", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={noop} />);
    expect(screen.getByText("Platform APR (30D, annualized)")).toBeTruthy();
    expect(screen.getByText("255.89%")).toBeTruthy();
  });

  /** §3.2: the APR figure never offers Real-time — only the NAV chart does. */
  it("offers no real-time pill", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={noop} />);
    expect(screen.queryByText("Real-time")).toBeNull();
  });

  /** AC6: under a year of history means a greyed 1Y pill, not an extrapolated figure. */
  it("disables the Year pill when the engine has no 1Y rate", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={noop} />);
    expect(screen.getByRole("button", { name: "1Y" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "30D" })).toHaveProperty("disabled", false);
  });

  it("falls back to All rather than showing a blank when 1Y is requested", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="1Y" onSelectWindow={noop} />);
    expect(screen.getByText("Platform APR (All, annualized)")).toBeTruthy();
    expect(screen.getByText("255.89%")).toBeTruthy();
  });

  /** §3.2: a single upset can swing the 7D figure, so it is labelled, not silently equated. */
  it("labels the 7D window as reference-only", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="7D" onSelectWindow={noop} />);
    expect(screen.getByText(/reference only/i)).toBeTruthy();
  });

  it("drops that label on the stable windows", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={noop} />);
    expect(screen.queryByText(/reference only/i)).toBeNull();
  });

  /** §3.3: "as of" is the last settlement, not a daily refresh time. */
  it("attributes the figure to the last settlement", () => {
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={noop} />);
    expect(screen.getByText(/last settlement/)).toBeTruthy();
  });

  it("shows no figure at all when the engine is unreachable", () => {
    render(
      <PlatformAprTile
        apr={{ data: null, loading: false, unavailableReason: "down", refresh: () => {} }}
        selectedWindow="30D"
        onSelectWindow={noop}
      />,
    );
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("down")).toBeTruthy();
  });

  it("reports the window the user picked, not the one it fell back to", () => {
    const onSelectWindow = vi.fn();
    render(<PlatformAprTile apr={APR} selectedWindow="30D" onSelectWindow={onSelectWindow} />);
    fireEvent.click(screen.getByRole("button", { name: "7D" }));
    expect(onSelectWindow).toHaveBeenCalledWith("7D");
  });
});

const live: YourApr = {
  status: "live",
  yourApr: 0.31,
  navReturn: 0.12,
  dividendReturn: 0.19,
  holdingDays: 45,
  daysUntilLive: null,
  method: "xirr",
  loading: false,
  unavailableReason: null,
  refresh: () => {},
};

describe("YourAprTile", () => {
  /**
   * §4.6: the split IS the tile. One opaque figure hides that the dividend half is paid to the
   * wallet and never appears in the share price.
   */
  it("breaks the total into its NAV and dividend halves", () => {
    render(<YourAprTile apr={live} />);
    expect(screen.getByText("Your APR (Live)")).toBeTruthy();
    // v9's labels (U4, settled 2026-09-11). Same two components the engine returns — Line ① is
    // base yield, Line ② is lock boosted yield — so this was a rename, not a recomputation.
    expect(screen.getByText("Base yield")).toBeTruthy();
    expect(screen.getByText("12.00%")).toBeTruthy();
    expect(screen.getByText("Lock boosted yield")).toBeTruthy();
    expect(screen.getByText("19.00%")).toBeTruthy();
    expect(screen.getByText("= Your APR")).toBeTruthy();
  });

  /** §4.6: without this the gap against Platform APR reads as a bug. */
  it("offers the divergence explainer when given one", () => {
    const onDivergenceInfo = vi.fn();
    render(<YourAprTile apr={live} onDivergenceInfo={onDivergenceInfo} />);
    fireEvent.click(screen.getByText(/Why is this different from the Platform APR/));
    expect(onDivergenceInfo).toHaveBeenCalled();
  });

  /** §4.4 / AC4: a sub-threshold account gets the placeholder, never the distorted number. */
  it("shows the building placeholder with the days remaining", () => {
    render(
      <YourAprTile
        apr={{ ...live, status: "building", yourApr: null, navReturn: null, daysUntilLive: 5 }}
      />,
    );
    expect(screen.getByText(/Building your track record… 5 days left/)).toBeTruthy();
    expect(screen.queryByText("31.00%")).toBeNull();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("says day, not days, on the last day", () => {
    render(
      <YourAprTile
        apr={{ ...live, status: "building", yourApr: null, daysUntilLive: 1 }}
      />,
    );
    expect(screen.getByText(/1 day left/)).toBeTruthy();
  });

  it("drops the (Live) claim whenever it isn't showing a live figure", () => {
    render(<YourAprTile apr={{ ...live, status: "building", yourApr: null }} />);
    expect(screen.queryByText("Your APR (Live)")).toBeNull();
  });

  /**
   * Per-wallet since api-issues #1 — the engine reads the vault's on-chain deposit events, so
   * this state is about THIS wallet, not a ledger that is missing for everyone. The copy has to
   * say that rather than implying the whole feature is still indexing.
   */
  it("explains that no deposit is visible for this wallet, instead of looking broken", () => {
    render(
      <YourAprTile apr={{ ...live, status: "pending-deposit-data", yourApr: null }} />,
    );
    expect(screen.getByText(/No on-chain deposit found for this wallet/)).toBeTruthy();
    expect(screen.queryByText(/Waiting on your deposit history/)).toBeNull();
  });

  it("invites a deposit when there is no position", () => {
    render(<YourAprTile apr={{ ...live, status: "no-position", yourApr: null }} />);
    expect(screen.getByText(/Add liquidity to start earning/)).toBeTruthy();
  });

  it("hides the breakdown in privacy mode", () => {
    render(<YourAprTile apr={live} masked />);
    expect(screen.getByText("••••••••")).toBeTruthy();
    expect(screen.queryByText("Base yield")).toBeNull();
  });
});

/**
 * APR spec §4.2. `simplified` is the single-period approximation the engine returns when it has
 * a net principal but no dated cash flows — publishable, but it weights every deposit as if it
 * arrived at once, so it must not wear the plain "(Live)" label. `xirr` is the precise
 * money-weighted figure and carries no caveat. An engine that names no method makes neither
 * claim, so nothing is added or removed on its behalf.
 */
describe("YourAprTile calculation method", () => {
  it("labels a simplified figure as estimated and says why", () => {
    render(<YourAprTile apr={{ ...live, method: "simplified" }} />);
    expect(screen.getByText("Your APR (Estimated)")).toBeTruthy();
    expect(screen.queryByText("Your APR (Live)")).toBeNull();
    expect(screen.getByText(/weighted as a single period/i)).toBeTruthy();
    // The figure itself is unchanged — only its label is. It appears twice: the headline and
    // the "= Your APR" breakdown row.
    expect(screen.getAllByText("31.00%")).toHaveLength(2);
  });

  it("leaves a precise figure uncaveated", () => {
    render(<YourAprTile apr={live} />);
    expect(screen.getByText("Your APR (Live)")).toBeTruthy();
    expect(screen.queryByText(/weighted as a single period/i)).toBeNull();
  });

  it("claims neither precision nor estimation when the engine named no method", () => {
    render(<YourAprTile apr={{ ...live, method: null }} />);
    expect(screen.getByText("Your APR (Live)")).toBeTruthy();
    expect(screen.queryByText(/weighted as a single period/i)).toBeNull();
  });

  /** A disclaimer beside masked dots explains nothing and just leaks that a figure exists. */
  it("hides the disclaimer under privacy mode", () => {
    render(<YourAprTile apr={{ ...live, method: "simplified" }} masked />);
    expect(screen.queryByText(/weighted as a single period/i)).toBeNull();
  });

  /** No figure, no method claim: `building` has nothing to qualify. */
  it("says nothing about method while the figure is still building", () => {
    render(
      <YourAprTile
        apr={{ ...live, status: "building", yourApr: null, daysUntilLive: 3, method: "simplified" }}
      />,
    );
    expect(screen.queryByText(/Estimated/i)).toBeNull();
    expect(screen.getByText(/Building your track record/i)).toBeTruthy();
  });
});
