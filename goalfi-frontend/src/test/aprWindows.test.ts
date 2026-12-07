import { describe, expect, it } from "vitest";
import {
  APR_WINDOWS,
  NAV_WINDOWS,
  VOLATILITY_NOTE,
  aprBasisLabel,
  formatAsOf,
  formatRatePct,
  isVolatileWindow,
  isWindowDisabled,
  resolveAprWindow,
  windowLabel,
} from "@/lib/aprWindows";

/** The live `/vault/platform-apr` payload, so these break if the engine's shape drifts. */
const WINDOWS = {
  "7D": 2.5588898528719315,
  "30D": 2.5588898528719315,
  "1Y": null,
  All: 2.5588898528719315,
};

describe("APR window vocabulary", () => {
  /**
   * Spec §3.2 is explicit that the APR side has NO real-time option: annualizing a NAV jump
   * that happened seconds ago produces an exaggerated, meaningless rate. The chart's window
   * list is the only one that may contain it.
   */
  it("offers real-time on the NAV chart but never on the APR figure", () => {
    expect(NAV_WINDOWS).toContain("realtime");
    expect(APR_WINDOWS).not.toContain("realtime");
  });

  it("labels realtime for humans and leaves the rest as-is", () => {
    expect(windowLabel("realtime")).toBe("Real-time");
    expect(windowLabel("30D")).toBe("30D");
  });

  it("states the window and the annualization in the tile label", () => {
    expect(aprBasisLabel("30D")).toBe("Platform APR (30D, annualized)");
    expect(aprBasisLabel("7D")).toBe("Platform APR (7D, annualized)");
  });
});

describe("rate formatting", () => {
  /**
   * The engine sends decimals, and a young pool genuinely annualizes to 255%. Clamping or
   * silently rescaling that would be the same class of bug as the old lump "EST. APY".
   */
  it("renders the engine's decimal as a percentage without clamping", () => {
    expect(formatRatePct(2.5588898528719315)).toBe("255.89%");
    expect(formatRatePct(0.0816)).toBe("8.16%");
  });

  it("renders a negative window honestly — a losing stretch is a legitimate reading", () => {
    expect(formatRatePct(-0.1234)).toBe("-12.34%");
  });
});

describe("volatility labelling (§3.2)", () => {
  it("trusts the engine's own verdict when it sends one", () => {
    expect(isVolatileWindow("7D", ["7D"])).toBe(true);
    expect(isVolatileWindow("30D", ["7D"])).toBe(false);
    // The engine may flag more than 7D once it has an opinion; the UI must follow it.
    expect(isVolatileWindow("30D", ["7D", "30D"])).toBe(true);
  });

  it("falls back to the spec's default of 7D when the engine is silent", () => {
    expect(isVolatileWindow("7D", undefined)).toBe(true);
    expect(isVolatileWindow("All", undefined)).toBe(false);
  });

  it("keeps the note wording as 'for reference only'", () => {
    expect(VOLATILITY_NOTE).toMatch(/reference only/i);
  });
});

describe("Year window handling (§3.2, AC6)", () => {
  /**
   * AC6: with under a year of history the engine sends `1Y: null` and the pill must grey out
   * rather than display a figure extrapolated from a few weeks.
   */
  it("disables a window the engine has no rate for", () => {
    expect(isWindowDisabled("1Y", WINDOWS)).toBe(true);
    expect(isWindowDisabled("30D", WINDOWS)).toBe(false);
  });

  it("treats a missing payload as every window disabled", () => {
    expect(isWindowDisabled("30D", undefined)).toBe(true);
  });

  it("falls back to All — not to whichever window happens to be first", () => {
    expect(resolveAprWindow("1Y", WINDOWS)).toBe("All");
  });

  it("leaves a servable window alone", () => {
    expect(resolveAprWindow("30D", WINDOWS)).toBe("30D");
  });

  it("falls back to any servable window when All is also empty", () => {
    expect(resolveAprWindow("1Y", { "7D": 0.5, "30D": null, "1Y": null, All: null })).toBe("7D");
  });
});

describe("as-of labelling (§3.3)", () => {
  it("formats a settlement timestamp", () => {
    expect(formatAsOf(1787693762)).toBeTruthy();
  });

  it("refuses to invent a timestamp from junk", () => {
    expect(formatAsOf(null)).toBeNull();
    expect(formatAsOf(undefined)).toBeNull();
    expect(formatAsOf(0)).toBeNull();
    expect(formatAsOf(Number.NaN)).toBeNull();
  });
});
