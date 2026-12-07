import { describe, expect, it } from "vitest";
import { BaseError, encodeErrorResult } from "viem";
import { GOALFI_VAULT_ABI } from "@/config/vault";
import { describeBetWriteError, vaultErrorMessage } from "@/lib/vaultErrors";

/**
 * QA #53, #97, #99. CDP smart accounts report a refused bet as a bare 4-byte selector inside a
 * "would revert" line; the app has to name the cause without ever showing the hex.
 */
const cdpRevert = (errorName: string) => {
  const data = encodeErrorResult({ abi: GOALFI_VAULT_ABI, errorName } as never);
  return new BaseError("UserOperation reverted during simulation", {
    cause: new Error(`execution reverted: the call would revert with the following signature ${data}`),
  });
};

describe("bet refused by the vault", () => {
  it("says betting is paused, that nothing was charged, and what to tap (QA #53)", () => {
    for (const name of ["EnforcedPause", "ExpectedPause"]) {
      expect(vaultErrorMessage(cdpRevert(name))).toBe("Betting is paused. Nothing was charged. Tap Back and try again shortly.");
    }
  });

  it("says the bet was already placed when the same signed order is sent twice (QA #97)", () => {
    expect(vaultErrorMessage(cdpRevert("TicketAlreadyUsed"))).toMatch(/this bet was already placed/i);
  });

  it("says the order was prepared for a different wallet (QA #99)", () => {
    expect(vaultErrorMessage(cdpRevert("PlayerMismatch"))).toMatch(/prepared for a different wallet/i);
  });
});

/** Every button a rejection line may name; each is a real label on the confirm screen. */
const NAMES_A_BUTTON = /Tap (Back|Sign & Place Bet|Use suggested stake)\b/;

describe("every vault rejection names the button to tap (QA #59)", () => {
  const errorNames = (GOALFI_VAULT_ABI as readonly { type: string; name?: string }[])
    .filter((item) => item.type === "error")
    .map((item) => item.name!);

  it.each(errorNames)("%s", (name) => {
    const text = vaultErrorMessage(cdpRevert(name));
    expect(text).toMatch(NAMES_A_BUTTON);
    expect(text).not.toMatch(/0x[0-9a-f]{8}/i);
    expect(text).not.toContain(name);
  });

  it("names the liquidity, payout cap and expiry refusals in plain words", () => {
    expect(vaultErrorMessage(cdpRevert("InsufficientLiquidity"))).toMatch(/betting pool.*Your stake was not taken.*Tap Back/);
    expect(vaultErrorMessage(cdpRevert("PayoutCapExceeded"))).toBe("The potential win is too large right now. Tap Back and lower your stake.");
    expect(vaultErrorMessage(cdpRevert("BetExpired"))).toMatch(/timed out.*Tap Sign & Place Bet/);
  });
});

describe("a failed bet transaction never shows the wallet's raw error (QA #53, #59)", () => {
  it("maps a decoded EnforcedPause from a plain wallet to the paused line", () => {
    expect(describeBetWriteError(cdpRevert("EnforcedPause"))).toMatch(/^Betting is paused\. Nothing was charged\./);
  });

  it("maps a viem dump with no reason to the generic line", () => {
    const dump = new Error('The contract function "placeBet" reverted.\n\nContract Call:\n  address: 0x1234567890abcdef\n  function: placeBet(uint256)');
    expect(describeBetWriteError(dump)).toBe("Your bet couldn't be placed. Tap Sign & Place Bet to try again.");
  });

  it("names a wallet rejection and a short balance", () => {
    expect(describeBetWriteError(Object.assign(new Error("User rejected the request."), { code: 4001 }))).toBe(
      "You cancelled in your wallet. Nothing was charged. Tap Sign & Place Bet to try again.",
    );
    expect(describeBetWriteError(new Error("Insufficient USDC balance: 1 USDC available, 5 USDC needed"))).toBe(
      "Your wallet doesn't have enough USDC for this stake. Tap Back to lower your stake or deposit USDC.",
    );
  });
});
