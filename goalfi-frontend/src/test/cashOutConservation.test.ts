import { describe, expect, it } from "vitest";
import { applyBps } from "@/lib/tokenAmount";

/** The Claim now sheet shows received = amount − burned, so the split can never mint a wei. */
describe("50% cash-out conservation", () => {
  it.each([0n, 1n, 2n, 3n, 7n, 999n, 10n ** 18n, 10n ** 18n + 1n, 123456789012345678901n])(
    "received + burned === amount for %s wei",
    (amount) => {
      const burned = applyBps(amount, 5000);
      const received = amount - burned;
      expect(burned + received).toBe(amount);
      expect(burned).toBeLessThanOrEqual(amount);
      expect(received).toBeGreaterThanOrEqual(0n);
    },
  );
});
