import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * `/vault/dividend-preview` refuses a negative `line1Rate` with
 * `400 line1Rate must be a non-negative number` — a rule written when the pool was assumed
 * profitable. Line ① went to −3.10%, and the whole Rewards section went dark with it: boost
 * multiplier, entitlement and payout period all rendered "—".
 *
 * Only a signed-in walk of the deployed dashboard surfaced this, because the engine only
 * refuses the request once the pool is actually losing money.
 */
const getDividendPreview = vi.fn();

vi.mock("@/services/riskEngine", () => ({
  getDividendRate: () =>
    Promise.resolve({ stats: { goalUsdPrice: 0.1 }, factor: 12, rLock: 0.001, rEffective: 0.05 }),
  getPlatformApr: () =>
    Promise.resolve({ asOf: 1, defaultWindow: "30D", windows: { "30D": -0.031 } }),
  getDividendPreview: (...args: unknown[]) => getDividendPreview(...args),
}));

beforeEach(() => {
  getDividendPreview.mockReset();
  getDividendPreview.mockResolvedValue({ m: 1, principalUsd: 32.46, entitlementUsd: 0 });
});

describe("boosted yield with a negative Line ①", () => {
  it("clamps the rate at zero so the engine answers instead of 400ing", async () => {
    const { useBoostedYield } = await import("@/hooks/useBoostedYield");
    const { renderHook, waitFor } = await import("@testing-library/react");

    renderHook(() => useBoostedYield("0x1111111111111111111111111111111111111111"));

    await waitFor(() => expect(getDividendPreview).toHaveBeenCalled());
    const [, rateSent] = getDividendPreview.mock.calls[0];
    expect(rateSent).toBe(0);
    expect(rateSent).toBeGreaterThanOrEqual(0);
  });
});
