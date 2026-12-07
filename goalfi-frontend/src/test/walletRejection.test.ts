import { describe, expect, it } from "vitest";
import { UserRejectedRequestError } from "viem";
import { describeContractError, isUserRejection, USER_REJECTED_MESSAGE } from "@/lib/contractErrors";

/** Case 24: rejecting the signature returns the player to the sheet with a clear message. */
describe("wallet rejection", () => {
  it("recognises viem's UserRejectedRequestError", () => {
    const error = new UserRejectedRequestError(new Error("denied"));
    expect(isUserRejection(error)).toBe(true);
    expect(describeContractError(error)).toBe(USER_REJECTED_MESSAGE);
  });

  it("recognises an EIP-1193 4001 buried in the cause chain", () => {
    const error = Object.assign(new Error("ContractFunctionExecutionError"), {
      cause: Object.assign(new Error("x"), { code: 4001 }),
    });
    expect(isUserRejection(error)).toBe(true);
  });

  it("recognises wallet wording without a code", () => {
    expect(describeContractError(new Error("MetaMask Tx Signature: User denied transaction signature."))).toBe(
      USER_REJECTED_MESSAGE,
    );
  });

  it("does not swallow a real failure", () => {
    expect(isUserRejection(new Error("execution reverted"))).toBe(false);
    expect(describeContractError(new Error("Insufficient USDC"))).toBe("Insufficient USDC");
  });
});
