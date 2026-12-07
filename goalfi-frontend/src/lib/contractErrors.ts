import { BaseError, toFunctionSelector } from "viem";
import { isRawRevertText, vaultErrorName } from "@/lib/vaultErrors";

/**
 * Human wording for the custom errors our contracts revert with.
 *
 * Solidity custom errors reach the UI as a bare 4-byte selector (`0x…`) or, at best, as
 * the error name buried in a viem stack trace. Neither tells a user what to do, so every
 * write in the staking / liquidity flows routes its failure through
 * `describeContractError` before it reaches a toast.
 *
 * Names mirror `VeGoalLock.sol` in goalfi-contracts @ 3a28d3d, plus the vault errors
 * (V6.10) a deposit or withdrawal can now hit.
 */
const ERROR_MESSAGES: Record<string, string> = {
  // Locking is LP-only on-chain: `lock()` reverts unless the caller holds vault gUSDC.
  NotLp: "Locking is for liquidity providers — add USDC liquidity to the vault first, then lock your $GOAL.",
  // The auto-unlock hook is vault-only; a user should never trigger this directly.
  NotVault: "Only the vault can unlock a position this way — it happens automatically when you withdraw liquidity.",
  // `relock` refuses a term that would end earlier than the current one.
  InvalidTerm: "A re-lock has to end later than your current lock — pick a longer term, or use early unlock to exit.",
  LockExists: "You already have an active lock — add to it instead of opening a new one.",
  NoActiveLock: "This wallet has no $GOAL locked.",
  NotExpired: "This lock hasn't expired yet — use early unlock if you want out now.",
  AlreadyExpired: "This lock has already expired — unlock it instead, there's no penalty.",
  ZeroAmount: "Enter an amount greater than zero.",
  // Vault V6.10: a deposit too small to mint any gUSDC is refused rather than swallowed.
  ZeroDeposit: "That deposit is too small to mint any gUSDC — try a larger amount.",
  // Vault V6.10 daily outflow limit (C1): carries args, so only the name path can match it.
  OutflowLimitReached: "The vault has hit its daily withdrawal limit — try again after it resets.",
  ExitFeeTooHigh: "The exit fee moved above its limit while you were confirming — refresh and try again.",
};

/** Vault reverts a deposit / withdrawal / swap can hit that the maps above don't name. */
const VAULT_WRITE_MESSAGES: Record<string, string> = {
  InsufficientLiquidity: "The vault doesn't have enough free liquidity for this right now. Try a smaller amount.",
  UtilizationTooHigh: "The vault doesn't have enough free liquidity for this right now. Try a smaller amount.",
  Illiquid: "The vault doesn't have enough free liquidity for this right now. Try a smaller amount.",
  EmptyVault: "The vault has no liquidity yet.",
  BufferActive: "Withdrawals are on hold while the vault's safety buffer is active. Try again later.",
  DirectWithdrawDisabled: "Use the Withdraw button in the Liquidity tab. Direct withdrawals are switched off.",
  FeeExceedsAssets: "That amount is too small to cover the exit fee. Try a larger amount.",
  EnforcedPause: "The vault is paused for a moment. Please try again shortly.",
  ERC20InsufficientBalance: "Your wallet doesn't have enough balance for this.",
  ERC20InsufficientAllowance: "The approval didn't go through. Please try again.",
  ERC4626ExceededMaxDeposit: "That's more than the vault accepts right now. Try a smaller amount.",
  ERC4626ExceededMaxWithdraw: "That's more than you can withdraw right now. Try a smaller amount.",
  ERC4626ExceededMaxRedeem: "That's more than you can withdraw right now. Try a smaller amount.",
};

/** Selector → error name, so a bare `0x…` revert from a UserOp still resolves. */
const SELECTORS = new Map(
  Object.keys(ERROR_MESSAGES).map((name) => [toFunctionSelector(`${name}()`).toLowerCase(), name]),
);

/** The custom-error name a viem revert decoded to, if it managed to decode one. */
function revertedErrorName(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) return undefined;

  const reverted = error.walk(
    (e) => typeof (e as { data?: { errorName?: string } })?.data?.errorName === "string",
  ) as { data?: { errorName?: string } } | null;

  return reverted?.data?.errorName;
}

/** The first known selector mentioned anywhere in the error's text. */
function selectorErrorName(text: string): string | undefined {
  for (const hex of text.toLowerCase().match(/0x[0-9a-f]{8}\b/g) ?? []) {
    const name = SELECTORS.get(hex);
    if (name) return name;
  }
  return undefined;
}

/**
 * Toasts get one line — viem's summaries run to several, and the useful part (the
 * undecodable selector) is usually on the last of them, so collapse rather than truncate.
 */
function oneLine(message: string): string {
  return message.replace(/\s+/g, " ").trim();
}

/**
 * A readable, user-facing sentence for a failed contract write.
 *
 * Falls back — in order — to a mapped custom error, viem's one-line `shortMessage`, the
 * raw error message, then `fallback`. Never returns a stack trace.
 */
export function describeContractError(
  error: unknown,
  fallback = "Transaction failed",
  /**
   * Internal callers (the failed-send simulation, which feeds `vaultErrors` and the console)
   * keep viem's wording and the bare selector; anything a player reads must not.
   */
  options: { keepSelector?: boolean } = {},
): string {
  const text = error instanceof Error ? `${error.message}` : typeof error === "string" ? error : "";

  // The player said no in their wallet. Nothing was sent and nothing was spent, so say that
  // rather than showing viem's "User rejected the request." line.
  if (isUserRejection(error)) return USER_REJECTED_MESSAGE;

  const name =
    revertedErrorName(error) ??
    selectorErrorName(text) ??
    Object.keys(ERROR_MESSAGES).find((known) => new RegExp(`\\b${known}\\b`).test(text));

  if (name && ERROR_MESSAGES[name]) return ERROR_MESSAGES[name];

  if (options.keepSelector) return keepRaw(error, fallback);

  // Vault reverts (bare selector from a CDP userOp, or already decoded by viem).
  // Server-run writes (the risk-engine's LP redeem) come back as plain text carrying viem's
  // whole revert — the error is named in it, so match the name as well as the selector.
  const vaultName =
    vaultErrorName(error) ??
    Object.keys(VAULT_WRITE_MESSAGES).find((known) => new RegExp(`\\b${known}\\b`).test(text));
  if (vaultName && VAULT_WRITE_MESSAGES[vaultName]) return VAULT_WRITE_MESSAGES[vaultName];
  // Still a raw "would revert … 0x…" line, or viem's contract-call dump: never show it.
  if (vaultName || isRawRevertText(error) || CONTRACT_DUMP.test(text)) {
    return "That transaction couldn't be completed. Please try again.";
  }

  return keepRaw(error, fallback);
}

/** viem's multi-line revert report: a "reverted" headline and the call it was simulating. */
const CONTRACT_DUMP = /The contract function "[^"]*" reverted|Contract Call:/;

function keepRaw(error: unknown, fallback: string): string {
  if (error instanceof BaseError) return oneLine(error.shortMessage);
  if (error instanceof Error && error.message) return oneLine(error.message);
  if (typeof error === "string" && error) return error;
  return fallback;
}

export const USER_REJECTED_MESSAGE = "You cancelled the request in your wallet. Nothing was spent.";

/** EIP-1193 code 4001 / viem's UserRejectedRequestError, walked down the `cause` chain. */
export function isUserRejection(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const e = current as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown };
    if (e.code === 4001 || e.name === "UserRejectedRequestError") return true;
    if (typeof e.message === "string" && /user (rejected|denied|cancell?ed)|rejected the request/i.test(e.message)) {
      return true;
    }
    current = e.cause;
  }
  return false;
}
