import { BaseError, ContractFunctionRevertedError, toFunctionSelector } from "viem";
import { GOALFI_VAULT_ABI } from "@/config/vault";

/**
 * CDP smart accounts report a reverted bet as a bare 4-byte selector (CDP has no ABI), so the
 * error name is recovered here from the vault ABI. EOAs arrive already decoded by viem.
 */
const VAULT_ERRORS = new Map<string, string>(
  (GOALFI_VAULT_ABI as readonly { type: string; name?: string; inputs?: readonly { type: string }[] }[])
    .filter((i) => i.type === "error")
    .map((e) => [toFunctionSelector(`${e.name}(${(e.inputs ?? []).map((i) => i.type).join(",")})`).toLowerCase(), e.name!]),
);

// Every line a player reads after a refused bet names the button to tap next, exactly as it
// is labelled on the confirm screen ("Back" in the header, "Sign & Place Bet" at the bottom).
/** The button on the bet and parlay screens that sends the order; error copy must name it exactly. */
export const SEND_BUTTON = "Sign & Place Bet";
/** The confirm screen's header button; it closes the slip back to the stake sheet's screen. */
export const BACK_BUTTON = "Back";

const LIQUIDITY = `Not enough liquidity for this bet right now. Tap ${BACK_BUTTON} and lower your stake.`;
export const BET_POOL_CAPACITY_TEXT = `There isn't enough room in the betting pool for this stake right now. Your stake was not taken. Tap ${BACK_BUTTON} and lower your stake, or try again later.`;
const PAYOUT = `The potential win is too large right now. Tap ${BACK_BUTTON} and lower your stake.`;

/** Shown when the signed order timed out, whether the vault or our own pre-send check noticed. */
export const ORDER_EXPIRED_TEXT = `This order timed out before it went through. Tap ${SEND_BUTTON} to try again at the current price.`;

/** The vault (or the engine) refused because betting is paused: a paused vault takes no stake. */
export const VAULT_PAUSED_TEXT = `Betting is paused. Nothing was charged. Tap ${BACK_BUTTON} and try again shortly.`;

/** Any refusal we cannot name: never the raw revert, and always a next step. */
export const BET_NOT_PLACED_TEXT = `Your bet couldn't be placed. Tap ${SEND_BUTTON} to try again.`;

/** The wallet's balance (or allowance) is short; the confirm screen has no deposit button, Back leads to one. */
export const INSUFFICIENT_USDC_TEXT = `Your wallet doesn't have enough USDC for this stake. Tap ${BACK_BUTTON} to lower your stake or deposit USDC.`;

/** The player said no in their wallet. */
export const BET_SIGNATURE_CANCELLED_TEXT = `You cancelled in your wallet. Nothing was charged. Tap ${SEND_BUTTON} to try again.`;

const RETRY = `We couldn't verify this order. Tap ${SEND_BUTTON} to try again.`;
const START_AGAIN = `Tap ${BACK_BUTTON} and start the bet again.`;

/** Every error in the vault ABI has a line here; anything missing falls back to GENERIC. */
const VAULT_ERROR_TEXT: Record<string, string> = {
  BetExpired: ORDER_EXPIRED_TEXT,
  TicketAlreadyUsed: `This bet was already placed. Tap ${BACK_BUTTON}, then find it under Bets in your Profile.`,
  TicketAlreadySettled: `This bet was already settled. Tap ${BACK_BUTTON} to close this screen.`,
  TicketNotFound: `We couldn't find this bet. ${START_AGAIN}`,
  PayoutCapExceeded: PAYOUT,
  AlphaExceedsMax: PAYOUT,
  InvalidPayoutCap: PAYOUT,
  InsufficientLiquidity: BET_POOL_CAPACITY_TEXT,
  UtilizationTooHigh: BET_POOL_CAPACITY_TEXT,
  Illiquid: BET_POOL_CAPACITY_TEXT,
  EmptyVault: LIQUIDITY,
  BufferActive: LIQUIDITY,
  EnforcedPause: VAULT_PAUSED_TEXT,
  ExpectedPause: VAULT_PAUSED_TEXT,
  InvalidSigner: RETRY,
  ECDSAInvalidSignature: RETRY,
  ECDSAInvalidSignatureLength: RETRY,
  ECDSAInvalidSignatureS: RETRY,
  PlayerMismatch: `This order was prepared for a different wallet. ${START_AGAIN}`,
  InvalidBetType: `This bet type isn't available right now. Tap ${BACK_BUTTON} and pick another selection.`,
  MatchAlreadyFinalized: `This match has already finished. Tap ${BACK_BUTTON} and pick another match.`,
  ERC20InsufficientBalance: INSUFFICIENT_USDC_TEXT,
  ERC20InsufficientAllowance: INSUFFICIENT_USDC_TEXT,
  ERC4626ExceededMaxDeposit: LIQUIDITY,
};

/** Selectors from outside the vault ABI that CDP can also surface bare. */
const STANDARD_SELECTORS: Record<string, string> = {
  "0x08c379a0": "Error",
  "0x4e487b71": "Panic",
};

const GENERIC = BET_NOT_PLACED_TEXT;

/** Error text along the whole `cause` chain (CDP wraps the selector one level down). */
function chainText(e: unknown): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let i = 0; cur && i < 6; i++) {
    parts.push(cur instanceof Error ? cur.message : String(cur));
    cur = (cur as { cause?: unknown }).cause;
  }
  return parts.join("\n");
}

export function vaultErrorName(e: unknown): string | null {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError && r.data?.errorName) return r.data.errorName;
  }
  for (const hex of chainText(e).toLowerCase().match(/0x[0-9a-f]{8}\b/g) ?? []) {
    const name = VAULT_ERRORS.get(hex);
    if (name) return name;
  }
  for (const hex of chainText(e).toLowerCase().match(/0x[0-9a-f]{8}\b/g) ?? []) {
    if (STANDARD_SELECTORS[hex]) return STANDARD_SELECTORS[hex];
  }
  return null;
}

/** True for the raw "would revert ... signature 0x…" text, which players must never see. */
export function isRawRevertText(e: unknown): boolean {
  return /would revert|reverted with the following signature|<unknown>/i.test(chainText(e));
}

/** Friendly text for a known vault revert, or null when the error isn't one. */
export function knownVaultErrorMessage(e: unknown): string | null {
  const name = vaultErrorName(e);
  return name ? VAULT_ERROR_TEXT[name] ?? GENERIC : isRawRevertText(e) ? GENERIC : null;
}

export function vaultErrorMessage(e: unknown): string {
  return knownVaultErrorMessage(e) ?? GENERIC;
}

/** EIP-1193 4001 / viem's UserRejectedRequestError anywhere down the `cause` chain. */
function isWalletRejection(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; cur && i < 6; i++) {
    const x = cur as { code?: unknown; name?: unknown };
    if (x.code === 4001 || x.name === "UserRejectedRequestError") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return /user (rejected|denied|cancell?ed)|rejected the request/i.test(chainText(e));
}

/**
 * Player-facing text for a failed bet transaction (the wallet write, the userOp, or what
 * `placeBet` throws before sending). Never the raw error: viem's dump carries the call, the
 * args and the selector.
 */
export function describeBetWriteError(e: unknown): string {
  if (isWalletRejection(e)) return BET_SIGNATURE_CANCELLED_TEXT;
  const known = knownVaultErrorMessage(e);
  if (known) return known;
  if (/insufficient usdc balance|exceeds balance|insufficient funds/i.test(chainText(e))) return INSUFFICIENT_USDC_TEXT;
  return GENERIC;
}
