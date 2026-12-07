import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { privateKeyToAccount } from "viem/accounts";
import { parseUnits, verifyTypedData } from "viem";
import {
  createLpWithdrawMessage, decimalToUnits, feeToMaxFeeUnits, usdcToShareUnits,
  LP_WITHDRAW_DOMAIN, LP_WITHDRAW_TYPES,
} from "@/lib/lpWithdrawAuth";
import { useLpWithdrawAuth } from "@/hooks/useLpWithdrawAuth";

// The hook asks the connector's provider to sign, as the CDP connector's EIP-1193 provider does.
const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("wagmi", () => ({
  useAccount: () => ({ connector: { getProvider: async () => ({ request }) } }),
}));
const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
const DAY = 24 * 60 * 60;

describe("LP withdrawal authorization (v2)", () => {
  it("uses the v2 domain and the uint256 amount/maxFee types", () => {
    expect(LP_WITHDRAW_DOMAIN.version).toBe("2");
    expect(LP_WITHDRAW_TYPES.LpWithdraw).toEqual([
      { name: "wallet", type: "address" },
      { name: "action", type: "string" },
      { name: "amount", type: "uint256" },
      { name: "maxFee", type: "uint256" },
      { name: "withdrawalId", type: "string" },
      { name: "nonce", type: "bytes32" },
      { name: "deadline", type: "uint256" },
    ]);
  });

  it.each([
    ["instant", parseUnits("12.5", 6), 425_000n, "", 300],
    ["delayed", parseUnits("12.5", 6), 0n, "", 7 * DAY],
    ["cancel", 0n, 0n, "queue-123", 300],
    ["claim", 0n, 0n, "", 300],
  ] as const)("signs and serializes %s with the LP account", async (action, amount, maxFee, id, ahead) => {
    request.mockImplementation(async ({ method, params }) => {
      expect(method).toBe("eth_signTypedData_v4");
      const [signingAddress, json] = params;
      expect(signingAddress).toBe(account.address);
      return account.signTypedData(JSON.parse(json));
    });
    const { result } = renderHook(() => useLpWithdrawAuth());
    const before = Math.floor(Date.now() / 1000);
    const payload = await result.current(account.address, action, amount, maxFee, id);
    expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
    expect(payload.message).toMatchObject({
      wallet: account.address, action, withdrawalId: id,
      amount: amount.toString(), maxFee: maxFee.toString(),
    });
    // Strings in the body: a bigint does not survive JSON.stringify.
    expect(typeof payload.message.amount).toBe("string");
    expect(typeof payload.message.maxFee).toBe("string");
    const deadline = Number(payload.message.deadline);
    expect(deadline).toBeGreaterThanOrEqual(before + ahead);
    expect(deadline).toBeLessThanOrEqual(before + ahead + 5);
    expect(payload.message.nonce).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await verifyTypedData({
      address: account.address, domain: LP_WITHDRAW_DOMAIN, types: LP_WITHDRAW_TYPES,
      primaryType: "LpWithdraw",
      message: {
        ...payload.message, amount: BigInt(payload.message.amount),
        maxFee: BigInt(payload.message.maxFee), deadline: BigInt(payload.message.deadline),
      },
      signature: payload.signature,
    })).toBe(true);
    expect(createLpWithdrawMessage(account.address, action, amount, maxFee, id).nonce).not.toBe(payload.message.nonce);
  });

  it.each([
    ["a zero instant amount", () => createLpWithdrawMessage(account.address, "instant", 0n, 1n)],
    ["a zero delayed amount", () => createLpWithdrawMessage(account.address, "delayed", 0n)],
    ["a delayed maxFee", () => createLpWithdrawMessage(account.address, "delayed", 1n, 1n)],
    ["a cancel with an amount", () => createLpWithdrawMessage(account.address, "cancel", 1n, 0n, "id")],
    ["a cancel without an id", () => createLpWithdrawMessage(account.address, "cancel")],
    ["a claim with a maxFee", () => createLpWithdrawMessage(account.address, "claim", 0n, 1n)],
  ])("rejects %s", (_name, build) => {
    expect(build).toThrow();
  });

  it("signs through the provider, not wagmi's persisted account list", async () => {
    // A smart-account user whose persisted wagmi connection still lists only the owner EOA:
    // wagmi's own signTypedData would throw `Account ... not found for connector`.
    request.mockResolvedValueOnce("0xabcd");
    const { result } = renderHook(() => useLpWithdrawAuth());
    const smartAccount = "0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F";
    const payload = await result.current(smartAccount, "claim");
    expect(payload.signature).toBe("0xabcd");
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ params: [smartAccount, expect.any(String)] }));
  });

  it("propagates signature rejection", async () => {
    request.mockRejectedValueOnce(new Error("User rejected request"));
    const { result } = renderHook(() => useLpWithdrawAuth());
    await expect(result.current(account.address, "claim")).rejects.toThrow("User rejected request");
  });
});

describe("withdraw unit helpers", () => {
  it("truncates a decimal string to 6 places and never rounds up", () => {
    expect(decimalToUnits("39.5900019")).toBe(39_590_001n);
    expect(decimalToUnits("0")).toBe(0n);
    expect(decimalToUnits("12")).toBe(12_000_000n);
    expect(decimalToUnits("")).toBe(0n);
  });

  it("prices a USDC target in shares, rounded down", () => {
    // 10 USDC at a NAV of 0.894 is 11.185682... shares.
    expect(usdcToShareUnits(10, 0.894)).toBe(11_185_682n);
    expect(usdcToShareUnits(2, 1)).toBe(2_000_000n);
  });

  it("rounds the fee up into maxFee so a rounding hair cannot 409", () => {
    expect(feeToMaxFeeUnits(0.425)).toBe(425_001n);
    expect(feeToMaxFeeUnits(0)).toBe(1n);
  });
});
