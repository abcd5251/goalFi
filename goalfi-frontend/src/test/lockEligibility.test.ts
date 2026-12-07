import { describe, expect, it } from "vitest";
import { deriveLockEligibility } from "@/lib/lockEligibility";

/**
 * `VeGoalLock.lock()` is LP-only on-chain:
 *
 *   if (vault != address(0) && IERC20(vault).balanceOf(msg.sender) == 0) revert NotLp();
 *
 * Both halves matter — the gate is only live once the lock has been wired to a vault —
 * so the UI mirrors the same two conditions rather than assuming the gate is always on.
 */

const VAULT = "0x638cD4968CF8C97Af542b04cF56245b296B35F20" as const;
const ZERO = "0x0000000000000000000000000000000000000000" as const;

describe("deriveLockEligibility", () => {
  it("lets an LP lock", () => {
    expect(deriveLockEligibility({ lockVault: VAULT, lpShares: 1n })).toEqual({
      gateActive: true,
      isLp: true,
      canLock: true,
    });
  });

  it("blocks a wallet holding no gUSDC once the lock is wired to a vault", () => {
    expect(deriveLockEligibility({ lockVault: VAULT, lpShares: 0n })).toEqual({
      gateActive: true,
      isLp: false,
      canLock: false,
    });
  });

  it("leaves locking open while the lock has no vault set", () => {
    // Pre-wiring / migration: the contract skips the LP check entirely, so the UI must too.
    expect(deriveLockEligibility({ lockVault: ZERO, lpShares: 0n })).toEqual({
      gateActive: false,
      isLp: false,
      canLock: true,
    });
  });

  it("does not block on reads that haven't landed yet", () => {
    // A pending or failed read is not evidence the wallet is a non-LP. Let the attempt
    // through and let the contract's own NotLp revert explain it.
    expect(deriveLockEligibility({ lockVault: undefined, lpShares: undefined }).canLock).toBe(true);
    expect(deriveLockEligibility({ lockVault: VAULT, lpShares: undefined }).canLock).toBe(true);
  });
});
