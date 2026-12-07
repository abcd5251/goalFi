import { describe, expect, it } from "vitest";
import { ContractFunctionRevertedError, toFunctionSelector } from "viem";
import { VeGoalLockABI } from "@/data/abis/VeGoalLock";
import { describeContractError } from "@/lib/contractErrors";

/**
 * VeGoalLock reverts with bare custom errors (`NotLp()`, `InvalidTerm()`, …). Raw, those
 * surface as an unreadable selector or a wall of viem stack text, so every write in the
 * staking flow runs its failure through `describeContractError` first.
 */

/** A viem revert as wagmi surfaces it on an EOA write — the ABI decodes the selector. */
const revert = (signature: string, functionName: string) =>
  new ContractFunctionRevertedError({
    abi: VeGoalLockABI,
    data: toFunctionSelector(signature),
    functionName,
  });

describe("describeContractError", () => {
  it("explains the LP-only gate when lock() reverts NotLp", () => {
    const message = describeContractError(revert("NotLp()", "lock"));

    expect(message).toMatch(/liquidity/i);
    expect(message).not.toMatch(/NotLp/);
  });

  it("explains that a re-lock has to extend when relock() reverts InvalidTerm", () => {
    const message = describeContractError(revert("InvalidTerm()", "relock"));

    expect(message).toMatch(/longer/i);
    expect(message).not.toMatch(/InvalidTerm/);
  });

  it("explains that the auto-unlock is vault-driven when NotVault surfaces", () => {
    const message = describeContractError(revert("NotVault()", "onLpPrincipalWithdrawn"));

    expect(message).toMatch(/vault/i);
    expect(message).not.toMatch(/NotVault/);
  });

  it("decodes a bare selector from a smart-account UserOp failure", () => {
    // CDP smart accounts don't hand back a viem error — just the reverted hex in a string.
    const error = new Error(
      `UserOperation reverted during simulation with reason: ${toFunctionSelector("NotLp()")}`,
    );

    expect(describeContractError(error)).toMatch(/liquidity/i);
  });

  it("never shows an undecodable revert's selector or viem's wording to the player", () => {
    const error = new ContractFunctionRevertedError({
      abi: VeGoalLockABI,
      data: toFunctionSelector("SomeUnmappedError()"),
      functionName: "lock",
    });

    const message = describeContractError(error);

    expect(message).toBe("That transaction couldn't be completed. Please try again.");
    expect(message).not.toMatch(/0x|unknown|signature/i);
  });

  it("passes an ordinary error through untouched", () => {
    expect(describeContractError(new Error("Insufficient $GOAL balance"))).toBe(
      "Insufficient $GOAL balance",
    );
  });

  it("falls back to the caller's wording when there is nothing to read", () => {
    expect(describeContractError(undefined, "Lock failed")).toBe("Lock failed");
  });

  it("explains a too-small deposit when the vault reverts ZeroDeposit", () => {
    const message = describeContractError(revert("ZeroDeposit()", "deposit"));

    expect(message).toMatch(/too small/i);
    expect(message).not.toMatch(/ZeroDeposit/);
  });

  it("explains the daily outflow limit from the error name in the text", () => {
    const message = describeContractError(new Error('reverted with custom error "OutflowLimitReached(1, 2, 3)"'));

    expect(message).toMatch(/daily withdrawal limit/i);
  });
});
