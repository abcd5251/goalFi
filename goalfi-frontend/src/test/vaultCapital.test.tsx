import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { render, screen } from "@testing-library/react";

const getVaultHealth = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getVaultHealth: (...a: unknown[]) => getVaultHealth(...a),
}));

import { useVaultCapital, useVaultLiveRefresh, VAULT_HEALTH_POLL_MS } from "@/hooks/useVaultCapital";
import { CapitalTile } from "@/components/CapitalTile";

/**
 * The live `/vault/health` payload for the testnet vault.
 *
 * Note `activeTvlUsd` (103,645.615083) is the V1.7 ledger sum — LP Equity + Retained Reserve —
 * and NOT the higher figure the contract's own snapshot reports. The difference is the vault's
 * unaccounted residue, which is growing and must not be hard-coded (ADR-001), and it is the
 * whole reason Active TVL is read from here rather than from `/vault/dividend-rate`'s raw stats.
 */
const HEALTH = {
  globalTvlUsd: 104766.12,
  activeTvlUsd: 103645.615083,
  lpEquityUsd: 103116.239083,
  retainedReserveUsd: 529.376,
  healthBps: 51,
  healthPercent: 0.51,
  capBps: 0,
  capPercent: 0,
  protectionLabel: "Fully Shared",
  protected: false,
  dividendGateOpen: false,
  lpMandatoryAbsorptionBps: 300,
};

beforeEach(() => {
  vi.clearAllMocks();
  getVaultHealth.mockResolvedValue(HEALTH);
});

describe("useVaultCapital", () => {
  it("reads the capital layers off /vault/health", async () => {
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.activeTvlUsd).toBeCloseTo(103645.615083, 6);
    expect(result.current.lpEquityUsd).toBeCloseTo(103116.239083, 6);
    expect(result.current.reserveUsd).toBeCloseTo(529.376, 6);
    expect(result.current.globalTvlUsd).toBeCloseTo(104766.12, 6);
    expect(result.current.unavailableReason).toBeNull();
  });

  /** It is global state, so a signed-out visitor must still get the figures. */
  it("needs no wallet", async () => {
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getVaultHealth).toHaveBeenCalledWith();
  });

  /**
   * The engine mirrors the contract's `_reserveCapBps`; the frontend renders its label and adds
   * only colour and copy. A local re-derive is what once showed a 28% reserve as "1.5%
   * Standard" instead of "3% Maximum".
   */
  it("takes the protection tier from the engine's label, not from the percentage", async () => {
    getVaultHealth.mockResolvedValue({
      ...HEALTH,
      // Deliberately inconsistent: a percentage that would locally derive "Maximum", against
      // the engine saying "Reduced". The engine wins.
      healthPercent: 28,
      healthBps: 2800,
      protectionLabel: "Reduced Protection",
    });
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.tier.tier).toBe("reduced");
    expect(result.current.tier.capLabel).toBe("0.5%");
  });

  it("surfaces the reserve health and the fixed absorption rate", async () => {
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.reserveHealthPercent).toBeCloseTo(0.51, 6);
    expect(result.current.lpMandatoryAbsorptionBps).toBe(300);
    expect(result.current.dividendGateOpen).toBe(false);
  });

  /**
   * These are solvency figures. A zero would read as "the reserve is empty" rather than "we
   * could not ask" — the same rule the Safety Meter follows. The tier falls to the one that
   * promises least for the same reason.
   */
  it("blanks rather than zeroes when the engine is unreachable", async () => {
    getVaultHealth.mockRejectedValue(new Error("503"));
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.activeTvlUsd).toBeNull();
    expect(result.current.lpEquityUsd).toBeNull();
    expect(result.current.reserveUsd).toBeNull();
    expect(result.current.reserveHealthPercent).toBeNull();
    expect(result.current.tier.tier).toBe("shared");
    expect(result.current.unavailableReason).toBeTruthy();
  });

  it("drops a non-finite figure rather than rendering NaN", async () => {
    getVaultHealth.mockResolvedValue({ ...HEALTH, retainedReserveUsd: null });
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.reserveUsd).toBeNull();
    // One bad field must not take the other two down with it.
    expect(result.current.activeTvlUsd).toBeCloseTo(103645.615083, 6);
  });
});

describe("CapitalTile basis tagging", () => {
  /**
   * V1.7 §V / V2.5 Correction 1: Global TVL includes the player chip pool and may only ever be
   * displayed; Active TVL is the sole legitimate risk denominator. Four similar dollar figures
   * with no marking is precisely how the two get conflated.
   *
   * Figma 2717:4533 puts the marking on the caption line under the figure, so it reads as a
   * sentence rather than a parenthetical beside the label — the wording is what carries it.
   */
  it("marks a display-only figure", () => {
    render(<CapitalTile label="Global TVL" basis="display" value="$104,766" />);
    expect(screen.getByText("Display only")).toBeTruthy();
  });

  it("marks the risk denominator", () => {
    render(<CapitalTile label="Active TVL" basis="risk" value="$104,409" />);
    expect(screen.getByText("Risk denominator")).toBeTruthy();
  });

  it("leaves an untagged figure unmarked", () => {
    render(<CapitalTile label="Retained Reserve" value="$529" />);
    expect(screen.queryByText(/display only|risk denominator/i)).toBeNull();
  });

  it("renders the unavailable dash without inventing a caption", () => {
    render(<CapitalTile label="LP Equity Value" value="—" />);
    expect(screen.getByText("—")).toBeTruthy();
  });
});

/**
 * QA #74: the reserve tier changes while the LP tab is open. `/vault/health` was read once, so
 * the tier label and the figures stayed at their page-load values, and the Add / Withdraw
 * sheets previewed against them.
 */
describe("useVaultLiveRefresh (QA #74)", () => {
  let visibility: DocumentVisibilityState = "visible";
  const setVisibility = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  beforeEach(() => {
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const mount = (props: { active: boolean; sheetOpen: boolean }) => {
    const pollHealth = vi.fn();
    const refreshAll = vi.fn();
    const hook = renderHook((p: { active: boolean; sheetOpen: boolean }) =>
      useVaultLiveRefresh({ ...p, pollHealth, refreshAll }),
    { initialProps: props });
    return { ...hook, pollHealth, refreshAll };
  };

  it("polls /vault/health every 60s while the LP tab is active and visible", () => {
    const { pollHealth } = mount({ active: true, sheetOpen: false });
    vi.advanceTimersByTime(VAULT_HEALTH_POLL_MS);
    expect(pollHealth).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(VAULT_HEALTH_POLL_MS);
    expect(pollHealth).toHaveBeenCalledTimes(2);
  });

  it("does not poll while the page is hidden or the LP tab is not active", () => {
    const { pollHealth, rerender } = mount({ active: true, sheetOpen: false });
    visibility = "hidden";
    vi.advanceTimersByTime(VAULT_HEALTH_POLL_MS * 2);
    expect(pollHealth).not.toHaveBeenCalled();

    visibility = "visible";
    rerender({ active: false, sheetOpen: false });
    vi.advanceTimersByTime(VAULT_HEALTH_POLL_MS * 2);
    expect(pollHealth).not.toHaveBeenCalled();
  });

  it("re-reads health, risk exposure and share price when the page becomes visible", () => {
    const { refreshAll } = mount({ active: true, sheetOpen: false });
    setVisibility("hidden");
    expect(refreshAll).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(refreshAll).toHaveBeenCalledTimes(1);
  });

  it("re-reads them each time an Add / Withdraw sheet opens", () => {
    const { refreshAll, rerender } = mount({ active: true, sheetOpen: false });
    expect(refreshAll).not.toHaveBeenCalled();
    rerender({ active: true, sheetOpen: true });
    expect(refreshAll).toHaveBeenCalledTimes(1);
    rerender({ active: true, sheetOpen: false });
    rerender({ active: true, sheetOpen: true });
    expect(refreshAll).toHaveBeenCalledTimes(2);
  });

  it("updates the tier label after a poll picks up the change", async () => {
    vi.useRealTimers();
    getVaultHealth.mockResolvedValueOnce(HEALTH);
    const { result } = renderHook(() => useVaultCapital());
    await waitFor(() => expect(result.current.tier.label).toBe("Fully Shared"));

    getVaultHealth.mockResolvedValueOnce({ ...HEALTH, healthPercent: 28, protectionLabel: "Maximum" });
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.tier.label).not.toBe("Fully Shared"));
    expect(result.current.reserveHealthPercent).toBe(28);
  });
});
