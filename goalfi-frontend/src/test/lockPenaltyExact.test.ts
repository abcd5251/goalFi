import { describe, expect, it } from "vitest";
import { previewAutoUnlock } from "@/lib/autoUnlockPreview";

/** Case 11: the early-unlock penalty is quoted with the contract's integer maths. */
describe("early unlock penalty quote", () => {
  it("matches amount * penaltyBps * remaining / (10000 * total) exactly", () => {
    const now = 1_000_000;
    const lock = { amount: 10_000n * 10n ** 18n, veAmount: 0n, start: BigInt(now - 1_000), end: BigInt(now + 2_000) };
    const preview = previewAutoUnlock({ withdrawShares: 1, equityShares: 1, lock, penaltyBps: 1000, nowSeconds: now });
    const expected = (lock.amount * 1000n * 2_000n) / (10_000n * 3_000n);
    expect(preview?.penaltyGoal).toBe(expected);
    expect(preview?.returnedGoal).toBe(lock.amount - expected);
  });

  it("is zero once the lock has expired", () => {
    const lock = { amount: 5n * 10n ** 18n, veAmount: 0n, start: 0n, end: 100n };
    expect(previewAutoUnlock({ withdrawShares: 1, equityShares: 1, lock, penaltyBps: 1000, nowSeconds: 500 })?.penaltyGoal).toBe(0n);
  });
});
