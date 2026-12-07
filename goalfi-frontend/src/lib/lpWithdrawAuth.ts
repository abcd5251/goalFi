import { toHex, type Address, type Hex } from "viem";
import { VAULT_ADDRESS, VAULT_CHAIN_ID } from "@/config/constants";

export type LpWithdrawAction = "instant" | "delayed" | "cancel" | "claim";

// Must match risk-engine/src/lp/withdrawals/withdraw-auth/lp-withdraw-typed-data.ts.
// Version 2: the vault checks this signature itself, so `amount` is exact gUSDC base units and
// the LP signs the most fee they accept. Version 1 messages are refused.
export const LP_WITHDRAW_DOMAIN = {
  name: "GoalFi LP Withdraw",
  version: "2",
  chainId: VAULT_CHAIN_ID,
  verifyingContract: VAULT_ADDRESS,
} as const;

export const LP_WITHDRAW_TYPES = {
  LpWithdraw: [
    { name: "wallet", type: "address" },
    { name: "action", type: "string" },
    { name: "amount", type: "uint256" },
    { name: "maxFee", type: "uint256" },
    { name: "withdrawalId", type: "string" },
    { name: "nonce", type: "bytes32" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export type LpWithdrawMessage = {
  wallet: Address;
  action: LpWithdrawAction;
  /** gUSDC base units (6 decimals) for instant/delayed; 0 for cancel/claim. */
  amount: bigint;
  /** USDC base units (6 decimals): the quoted fee for instant; 0 otherwise. */
  maxFee: bigint;
  withdrawalId: string;
  nonce: Hex;
  deadline: bigint;
};

export type SignedLpWithdrawPayload = {
  message: Omit<LpWithdrawMessage, "amount" | "maxFee" | "deadline"> & {
    amount: string;
    maxFee: string;
    deadline: string;
  };
  signature: Hex;
};

const UNIT_DECIMALS = 6;
const INSTANT_DEADLINE_AHEAD_S = 300;
// A delayed exit runs after the lock, so the signature has to outlive it.
const DELAYED_DEADLINE_AHEAD_S = 7 * 24 * 60 * 60;

/** A decimal string as base units, truncating anything past 6 decimals (never rounding up). */
export function decimalToUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(value.trim());
  if (!match) return 0n;
  const fraction = (match[2] ?? "").slice(0, UNIT_DECIMALS).padEnd(UNIT_DECIMALS, "0");
  return BigInt(match[1] + fraction);
}

/** gUSDC for a USDC target at `nav`, rounded down so a withdrawal never asks for more than was typed. */
export function usdcToShareUnits(usdc: number, nav: number): bigint {
  return BigInt(Math.floor((usdc / nav) * 10 ** UNIT_DECIMALS + 1e-6));
}

/**
 * The quoted fee as the `maxFee` to sign. Rounded up and padded by one base unit: `maxFee` is a
 * ceiling, so erring high costs nothing, while rounding down by a hair would 409 a withdrawal
 * the LP agreed to.
 */
export function feeToMaxFeeUnits(feeAssets: number): bigint {
  return decimalToUnits(feeAssets.toFixed(UNIT_DECIMALS)) + 1n;
}

export function createLpWithdrawMessage(
  wallet: Address,
  action: LpWithdrawAction,
  amount = 0n,
  maxFee = 0n,
  withdrawalId = "",
): LpWithdrawMessage {
  if (amount < 0n || maxFee < 0n) throw new Error("Invalid withdrawal authorization fields.");
  if (action === "instant" || action === "delayed") {
    if (amount <= 0n) throw new Error("Enter a positive withdrawal amount.");
    if (withdrawalId) throw new Error("Withdrawal ID must be empty.");
    if (action === "delayed" && maxFee !== 0n) throw new Error("A delayed withdrawal carries no fee.");
  } else if (amount !== 0n || maxFee !== 0n || (action === "claim" ? withdrawalId !== "" : !withdrawalId)) {
    throw new Error("Invalid withdrawal authorization fields.");
  }
  const ahead = action === "delayed" ? DELAYED_DEADLINE_AHEAD_S : INSTANT_DEADLINE_AHEAD_S;
  return {
    wallet, action, amount, maxFee, withdrawalId,
    nonce: toHex(crypto.getRandomValues(new Uint8Array(32))),
    deadline: BigInt(Math.floor(Date.now() / 1000) + ahead),
  };
}
