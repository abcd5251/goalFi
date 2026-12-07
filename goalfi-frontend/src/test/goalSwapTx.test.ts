import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getGoalSwapTx } from "@/services/riskEngine";

/**
 * `GET /vault/goal-swap-tx` is what turned Buy/Sell from a quote into a transaction.
 *
 * Two behaviours matter enough to pin. First, "no pool on this deployment" is an *answer*, not a
 * failure: the engine returns a literal `null` body, which arrives as an empty 200, and the
 * frontend must read that as "trading is unavailable" rather than as a broken request. Second,
 * every other failure must still throw — a swap we could not price is a swap we must not submit,
 * and silently falling back to client-side routing is exactly the bug this endpoint removes.
 */
const PLAN = {
  side: "buy",
  configured: true,
  goalUsdPrice: 0.1,
  expectedOut: 995.02,
  slippageBps: 50,
  tokenIn: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  tokenOut: "0x1234567890123456789012345678901234567890",
  amountInRaw: "100000000",
  expectedOutRaw: "995020000000000000000",
  amountOutMinimumRaw: "990044900000000000000",
  router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
  poolFee: 3000,
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ok = (body: string) =>
  Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(body) });

describe("getGoalSwapTx", () => {
  it("returns the engine's executable plan", async () => {
    fetchMock.mockReturnValue(ok(JSON.stringify(PLAN)));
    const plan = await getGoalSwapTx("buy", 100, "0xabc0000000000000000000000000000000000001");

    expect(plan?.amountOutMinimumRaw).toBe("990044900000000000000");
    expect(plan?.router).toBe(PLAN.router);
    expect(plan?.slippageBps).toBe(50);
  });

  it("passes side, amount and recipient, and omits slippage unless asked", async () => {
    fetchMock.mockReturnValue(ok(JSON.stringify(PLAN)));
    await getGoalSwapTx("sell", 25, "0xabc0000000000000000000000000000000000001");

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("side=sell");
    expect(url).toContain("amount=25");
    expect(url).toContain("recipient=0xabc0000000000000000000000000000000000001");
    // No override means the engine's own 50 bps default applies.
    expect(url).not.toContain("slippageBps");
  });

  it("forwards an explicit slippage override", async () => {
    fetchMock.mockReturnValue(ok(JSON.stringify(PLAN)));
    await getGoalSwapTx("buy", 100, "0xabc0000000000000000000000000000000000001", 100);
    expect(String(fetchMock.mock.calls[0][0])).toContain("slippageBps=100");
  });

  it("reads an empty body as 'no pool configured', not as an error", async () => {
    fetchMock.mockReturnValue(ok(""));
    await expect(
      getGoalSwapTx("buy", 100, "0xabc0000000000000000000000000000000000001"),
    ).resolves.toBeNull();
  });

  it("still throws on a real failure", async () => {
    fetchMock.mockReturnValue(
      Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: "upstream" }) }),
    );
    await expect(
      getGoalSwapTx("buy", 100, "0xabc0000000000000000000000000000000000001"),
    ).rejects.toThrow();
  });
});
