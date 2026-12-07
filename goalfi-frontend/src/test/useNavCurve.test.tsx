import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const getNavCurve = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getNavCurve: (...a: unknown[]) => getNavCurve(...a),
}));

import { useNavCurve } from "@/hooks/useNavCurve";

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * APR spec §3.3 wants ONE "as of last settlement" label shared by the NAV chart and the Platform
 * APR figure below it. The engine now sends `asOf` on `/vault/nav-curve` (api-issues #4), so the
 * chart reads the same value the APR payload does instead of inferring one from the last point.
 */
describe("useNavCurve — asOf", () => {
  it("prefers the engine's own asOf over the newest point", async () => {
    getNavCurve.mockResolvedValue({
      window: "30D",
      asOf: 1787699999,
      points: [
        { nav: 1.01511, atUnix: 1787685907 },
        { nav: 1.015757, atUnix: 1787693762 },
      ],
    });
    const { result } = renderHook(() => useNavCurve("30D"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.asOf).toBe(1787699999);
    expect(result.current.points).toHaveLength(2);
  });

  it("falls back to the newest settlement on an engine that predates the field", async () => {
    getNavCurve.mockResolvedValue({
      window: "30D",
      points: [
        { nav: 1.015757, atUnix: 1787693762 },
        { nav: 1.01511, atUnix: 1787685907 },
      ],
    });
    const { result } = renderHook(() => useNavCurve("30D"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    // Newest, not last-in-array: the engine does not promise the points are sorted.
    expect(result.current.asOf).toBe(1787693762);
  });

  it("has no asOf to show when the curve is empty or the fetch failed", async () => {
    getNavCurve.mockResolvedValue({ window: "7D", points: [] });
    const { result } = renderHook(() => useNavCurve("7D"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.asOf).toBeNull();

    getNavCurve.mockRejectedValue(new Error("down"));
    const failed = renderHook(() => useNavCurve("30D"));
    await waitFor(() => expect(failed.result.current.loading).toBe(false));
    expect(failed.result.current.asOf).toBeNull();
    expect(failed.result.current.unavailableReason).toBeTruthy();
  });
});
