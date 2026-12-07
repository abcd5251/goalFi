import { programErrorCode } from "@/solana/sdk";

/**
 * Bet-flow copy for GoalFi on Solana. Program errors arrive as custom error codes (6000+, see
 * `solana/programs/goalfi_vault/src/lib.rs` `GoalFiError`); every line a player reads names the
 * button to tap next, exactly as labelled on the confirm screen.
 */
export const SEND_BUTTON = "Sign & Place Bet";
export const BACK_BUTTON = "Back";

export const BET_POOL_CAPACITY_TEXT = `There isn't enough room in the betting pool for this stake right now. Your stake was not taken. Tap ${BACK_BUTTON} and lower your stake, or try again later.`;
export const ORDER_EXPIRED_TEXT = `This order timed out before it went through. Tap ${SEND_BUTTON} to try again at the current price.`;
export const VAULT_PAUSED_TEXT = `Betting is paused. Nothing was charged. Tap ${BACK_BUTTON} and try again shortly.`;
export const BET_NOT_PLACED_TEXT = `Your bet couldn't be placed. Tap ${SEND_BUTTON} to try again.`;
export const INSUFFICIENT_USDC_TEXT = `Your wallet doesn't have enough USDC for this stake. Tap ${BACK_BUTTON} to lower your stake or get test USDC from the faucet.`;
export const BET_SIGNATURE_CANCELLED_TEXT = `You cancelled in your wallet. Nothing was charged. Tap ${SEND_BUTTON} to try again.`;

/** GoalFiError variant names by code, in declaration order. */
const ERROR_NAMES = [
  "Paused",
  "AmountTooSmall",
  "PoolInsolvent",
  "InsufficientFreeLiquidity",
  "InvalidParam",
  "FaucetDisabled",
  "MarketFinal",
  "MarketNotFinal",
  "MarketClosed",
  "OddsStale",
  "SelectionNotOffered",
  "OddsMoved",
  "InvalidLine",
  "InvalidOdds",
  "RedLineExceeded",
  "InvalidLegCount",
  "SameMatch",
  "InvalidMarketAccount",
  "PayoutCapped",
  "AlreadyClaimed",
];

const TEXT: Record<string, string> = {
  Paused: VAULT_PAUSED_TEXT,
  AmountTooSmall: `That stake is too small. Tap ${BACK_BUTTON} and raise it.`,
  InsufficientFreeLiquidity: BET_POOL_CAPACITY_TEXT,
  RedLineExceeded: `This stake would push the match past its on-chain risk limit. Tap ${BACK_BUTTON} and lower your stake.`,
  MarketClosed: `Betting is closed for this match. Tap ${BACK_BUTTON} to pick another.`,
  OddsStale: `Odds are refreshing. Tap ${SEND_BUTTON} again in a moment.`,
  OddsMoved: `The price moved. Tap ${BACK_BUTTON} and open the bet again at the new price.`,
  SelectionNotOffered: `This selection isn't offered right now. Tap ${BACK_BUTTON} to pick another.`,
  PayoutCapped: `The potential win is above the parlay cap. Tap ${BACK_BUTTON} and lower your stake.`,
  SameMatch: `Parlay legs must be on different matches. Tap ${BACK_BUTTON} and change a leg.`,
};

export function vaultErrorName(e: unknown): string | null {
  const code = programErrorCode(e);
  return code !== null && code >= 6000 ? ERROR_NAMES[code - 6000] ?? null : null;
}

export function isRawRevertText(e: unknown): boolean {
  return /custom program error|Program .* failed|simulat/i.test(String((e as Error)?.message ?? e));
}

export function knownVaultErrorMessage(e: unknown): string | null {
  const name = vaultErrorName(e);
  return name ? TEXT[name] ?? null : null;
}

function isUserRejection(e: unknown): boolean {
  let c: unknown = e;
  for (let i = 0; c && i < 8; i++) {
    if (/reject|denied|cancel/i.test(String((c as Error)?.message ?? ""))) return true;
    c = (c as { cause?: unknown }).cause;
  }
  return false;
}

export function vaultErrorMessage(e: unknown): string {
  return knownVaultErrorMessage(e) ?? BET_NOT_PLACED_TEXT;
}

/** What the bet screen says about a failed send: never the raw RPC dump. */
export function describeBetWriteError(e: unknown): string {
  if (isUserRejection(e)) return BET_SIGNATURE_CANCELLED_TEXT;
  if (/insufficient (funds|lamports)|0x1\b/i.test(String((e as Error)?.message ?? ""))) return INSUFFICIENT_USDC_TEXT;
  return knownVaultErrorMessage(e) ?? BET_NOT_PLACED_TEXT;
}
