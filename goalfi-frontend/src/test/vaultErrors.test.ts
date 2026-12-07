import { describe, expect, it } from "vitest";
import { toFunctionSelector } from "viem";
import { knownVaultErrorMessage, vaultErrorMessage, vaultErrorName } from "@/lib/vaultErrors";

describe("vault revert decoding", () => {
  it("decodes the bare selector CDP returns for BetExpired(uint256)", () => {
    const sel = toFunctionSelector("BetExpired(uint256)");
    expect(sel).toBe("0x5f447991");
    const e = new Error(`placeBet would revert: The contract function "<unknown>" reverted with the following signature: ${sel}`);
    expect(vaultErrorName(e)).toBe("BetExpired");
    expect(vaultErrorMessage(e)).toMatch(/timed out.*Sign & Place Bet/i);
  });
  it("finds the selector in a wrapped cause", () => {
    const inner = new Error("reverted with the following signature: 0x5f447991");
    const outer = Object.assign(new Error("bundler failed"), { cause: inner });
    expect(vaultErrorName(outer)).toBe("BetExpired");
  });
  it("returns a generic message for unknown reverts and non-errors", () => {
    expect(vaultErrorName(new Error("boom 0xdeadbeef"))).toBeNull();
    expect(vaultErrorMessage("nope")).toMatch(/couldn't be placed/i);
  });
});

describe("vault error coverage", () => {
  it("never leaks raw revert text for an unknown selector", () => {
    const e = new Error('placeBet would revert: The contract function "<unknown>" reverted with the following signature: 0xdeadbeef');
    expect(vaultErrorMessage(e)).toBe("Your bet couldn't be placed. Tap Sign & Place Bet to try again.");
    expect(knownVaultErrorMessage(e)).not.toContain("0x");
  });
});

describe("describeContractError covers vault reverts", () => {
  it("names a bare vault selector from a userOp", async () => {
    const { describeContractError } = await import("@/lib/contractErrors");
    const sel = toFunctionSelector("Illiquid()");
    expect(describeContractError(new Error(`userOp reverted ${sel}`))).toMatch(/free liquidity/);
  });
  it("hides raw unknown-signature text", async () => {
    const { describeContractError } = await import("@/lib/contractErrors");
    const e = new Error('The contract function "<unknown>" reverted with the following signature: 0xdeadbeef');
    expect(describeContractError(e)).not.toMatch(/0x|unknown/);
  });
});

describe("error copy only names buttons that exist", () => {
  it("never tells the player to tap Confirm on the bet screens", async () => {
    const { ORDER_EXPIRED_TEXT } = await import("@/lib/vaultErrors");
    const sample = [ORDER_EXPIRED_TEXT, vaultErrorMessage(new Error("0x5f447991")), vaultErrorMessage(new Error("revert 0x" + "00".repeat(4)))];
    for (const text of sample) expect(text).not.toMatch(/\bConfirm\b/);
    expect(ORDER_EXPIRED_TEXT).toContain("Sign & Place Bet");
  });
});

describe("simulation reason keeps the selector so the vault decoder can still name it", () => {
  it("BetExpired from a simulated placeBet still reaches the player as the timed-out text", async () => {
    const { describeContractError } = await import("@/lib/contractErrors");
    const sim = new Error('The contract function "<unknown>" reverted with the following signature: 0x5f447991');
    const reason = describeContractError(sim, "execution reverted", { keepSelector: true });
    expect(reason).toContain("0x5f447991");
    const thrown = Object.assign(new Error(`placeBet would revert: ${reason}`), { cause: new Error("bundler") });
    expect(vaultErrorMessage(thrown)).toMatch(/timed out.*Sign & Place Bet/i);
  });
});
