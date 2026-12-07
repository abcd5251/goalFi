import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const getDividendRate = vi.fn();
const getPlatformApr = vi.fn();
const getDividendPreview = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getDividendRate: (...a: unknown[]) => getDividendRate(...a),
  getPlatformApr: (...a: unknown[]) => getPlatformApr(...a),
  getDividendPreview: (...a: unknown[]) => getDividendPreview(...a),
}));

import { useBoostedYield } from "@/hooks/useBoostedYield";

const WALLET = "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" as const;

/** The live testnet payloads, so the test breaks if the engine's shape drifts. */
const RATE = {
  rLock: 0.06503849879660052,
  rEffective: 0.06503849879660052,
  factor: 9.22530518234165,
  coldStart: false,
  stats: {
    totalVeSupply: 521,
    totalMps: 0,
    goalUsdPrice: 0.1,
    lpEquityUsd: 801.064,
    activeTvlUsd: 103678.845083,
    reserveUsd: 529.376,
  },
};
const APR = { asOf: 1787693762, defaultWindow: "30D", windows: { "7D": 2.55, "30D": 2.55, "1Y": null, All: 2.55 } };

beforeEach(() => {
  vi.clearAllMocks();
  getDividendRate.mockResolvedValue(RATE);
  getPlatformApr.mockResolvedValue(APR);
  getDividendPreview.mockResolvedValue({ m: 1, principalUsd: 20.518968, entitlementUsd: 78.75866850990582 });
});

describe("useBoostedYield", () => {
  it("renders the engine's m as the 2.5x headline", async () => {
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boost).toBe("2.50x");
  });

  /**
   * The engine's entitlement is annual (principal x annualized Line (1) rate x 1.5) while the
   * payout batch is weekly, so the figure ships with a basis note and the card is labelled
   * "annualized". The note is not optional — without it the number reads ~52x high.
   */
  it("surfaces the annual entitlement and always states its basis", async () => {
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boostedYield).toBe("78.76");
    expect(result.current.annualEntitlementUsd).toBeCloseTo(78.75866850990582, 6);
    expect(result.current.yieldBasisNote).toMatch(/Annualized/);
    expect(result.current.yieldBasisNote).toMatch(/weekly/);
    expect(result.current.yieldUnavailableReason).toBeNull();
  });

  it("has no basis note to print when there is no figure", async () => {
    getDividendRate.mockRejectedValue(new Error("503"));
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boostedYield).toBeNull();
    expect(result.current.yieldBasisNote).toBeNull();
  });

  it("passes Line ①'s rate for the engine's own default window", async () => {
    renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(getDividendPreview).toHaveBeenCalled());
    expect(getDividendPreview).toHaveBeenCalledWith(WALLET, 2.55);
  });

  it("em-dashes the boost when no $GOAL price is configured, since the clamp needs it", async () => {
    getDividendRate.mockResolvedValue({ ...RATE, stats: { ...RATE.stats, goalUsdPrice: 0 } });
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boost).toBeNull();
    expect(result.current.boostUnavailableReason).toBe("Awaiting $GOAL price feed.");
  });

  it("em-dashes everything when the default window has too little history to annualize", async () => {
    getPlatformApr.mockResolvedValue({ ...APR, defaultWindow: "1Y" });
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boost).toBeNull();
    expect(result.current.boostedYield).toBeNull();
    expect(result.current.annualEntitlementUsd).toBeNull();
    expect(result.current.yieldBasisNote).toBeNull();
    expect(getDividendPreview).not.toHaveBeenCalled();
  });

  it("em-dashes rather than showing a stale figure when the engine is unreachable", async () => {
    getDividendRate.mockRejectedValue(new Error("503"));
    const { result } = renderHook(() => useBoostedYield(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.boost).toBeNull();
    expect(result.current.boostedYield).toBeNull();
    expect(result.current.boostUnavailableReason).not.toBeNull();
  });

  it("does not call the engine at all without a wallet", async () => {
    const { result } = renderHook(() => useBoostedYield(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getDividendRate).not.toHaveBeenCalled();
  });
});
