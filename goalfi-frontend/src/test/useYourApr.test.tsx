import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const getYourApr = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getYourApr: (...a: unknown[]) => getYourApr(...a),
}));

import { useYourApr } from "@/hooks/useYourApr";

const WALLET = "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F" as const;

/** A live `/vault/your-apr` payload, for the cases that only vary one field. */
const LIVE = {
  status: "live",
  yourApr: 0.31,
  navReturn: 0.12,
  dividendReturn: 0.19,
  holdingDays: 45,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useYourApr", () => {
  /**
   * APR spec §4.2: total return is share-price growth PLUS the dividends paid straight to the
   * wallet. A NAV-only figure understates the real return, so both components must survive to
   * the UI — the three-line breakdown in §4.6 is built from them.
   */
  it("keeps the NAV and dividend halves separate on a live position", async () => {
    getYourApr.mockResolvedValue({
      status: "live",
      yourApr: 0.31,
      navReturn: 0.12,
      dividendReturn: 0.19,
      holdingDays: 45,
    });
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.status).toBe("live");
    expect(result.current.yourApr).toBeCloseTo(0.31, 6);
    expect(result.current.navReturn).toBeCloseTo(0.12, 6);
    expect(result.current.dividendReturn).toBeCloseTo(0.19, 6);
    expect(result.current.holdingDays).toBe(45);
  });

  /**
   * §4.4: annualizing a 0.1% gain over two days reads as several thousand percent. The status
   * is authoritative — even if the engine sends a rate alongside `building`, no figure may be
   * shown, because that number is exactly the distorted one the spec forbids.
   */
  it("suppresses the figure while the holding period is too short", async () => {
    getYourApr.mockResolvedValue({
      status: "building",
      yourApr: 34.2,
      navReturn: 34.2,
      dividendReturn: 0,
      holdingDays: 2,
      daysUntilLive: 5,
    });
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.status).toBe("building");
    expect(result.current.yourApr).toBeNull();
    expect(result.current.navReturn).toBeNull();
    expect(result.current.daysUntilLive).toBe(5);
  });

  /**
   * The live testnet returns this for every wallet, including ones holding gUSDC, because the
   * per-user deposit ledger isn't queryable yet. It is a product state, not a failure — it must
   * not be collapsed into the generic "unavailable" path.
   */
  it("surfaces pending-deposit-data as a status, not as an error", async () => {
    getYourApr.mockResolvedValue({
      status: "pending-deposit-data",
      yourApr: null,
      navReturn: null,
      dividendReturn: null,
      holdingDays: 0,
    });
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.status).toBe("pending-deposit-data");
    expect(result.current.unavailableReason).toBeNull();
    expect(result.current.yourApr).toBeNull();
  });

  it("reports a request failure separately from any status", async () => {
    getYourApr.mockRejectedValue(new Error("500"));
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.unavailableReason).toBeTruthy());

    expect(result.current.status).toBeNull();
    expect(result.current.yourApr).toBeNull();
  });

  it("asks the engine for nothing without a wallet", async () => {
    const { result } = renderHook(() => useYourApr(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getYourApr).not.toHaveBeenCalled();
  });
});

/**
 * `method` is a label input, so a value we do not recognise must not be forwarded as if it
 * were one of the two we know. Neither claim is safer than a wrong one.
 */
describe("useYourApr method", () => {
  it("passes through the two methods the engine defines", async () => {
    getYourApr.mockResolvedValue({ ...LIVE, method: "simplified" });
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.method).toBe("simplified");
  });

  it("reports no method when the engine omits it", async () => {
    const { method: _omitted, ...withoutMethod } = { ...LIVE, method: "xirr" };
    getYourApr.mockResolvedValue(withoutMethod);
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.method).toBeNull();
  });

  it("discards an unrecognised method rather than forwarding it", async () => {
    getYourApr.mockResolvedValue({ ...LIVE, method: "montecarlo" });
    const { result } = renderHook(() => useYourApr(WALLET));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.method).toBeNull();
  });
});
