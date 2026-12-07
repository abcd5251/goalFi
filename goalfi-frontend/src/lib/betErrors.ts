import { RiskEngineHttpError } from "@/services/riskEngine";
import { BACK_BUTTON, BET_NOT_PLACED_TEXT, BET_POOL_CAPACITY_TEXT, VAULT_PAUSED_TEXT } from "@/lib/vaultErrors";

/**
 * Plain wording for a bet that never reached a decision: the risk engine or the network was
 * down. `fetch` rejects with a bare `TypeError("Failed to fetch")` and a 5xx carries the
 * server's own text, neither of which a tester can act on. Nothing was signed in either
 * case, so the message says the stake was not taken.
 */
export function transportErrorMessage(error: unknown): string | null {
  if (error instanceof RiskEngineHttpError) {
    return error.status >= 500
      ? "The betting service is having trouble right now. Your stake was not taken. Please try again in a moment."
      : null;
  }
  const message = error instanceof Error ? error.message : "";
  if (error instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return "We can't reach the betting service. Check your connection and try again. Your stake was not taken.";
  }
  return null;
}

/** The engine's "Market locked: kickoff imminent" says the same thing to a player as this. */
export function closedMarketMessage(message: string): string | null {
  return /kickoff imminent|market locked/i.test(message) ? "Betting has closed on this match." : null;
}

/**
 * What `/sign-bet` says when it refuses a bet because betting is shut, read from the error's
 * `code` rather than from its wording or from `quotedOdds === null` (which is what it used to
 * be: a 409 PRICE_CHANGED with no price). Both are HTTP 400 now:
 *  - `MATCH_CLOSED`: less than 60 s to kickoff.
 *  - `MARKET_CLOSED`: the market is suspended or has no price for this pick.
 */
export function signBetClosedKind(error: unknown): "match" | "market" | null {
  if (!(error instanceof RiskEngineHttpError)) return null;
  const body = error.body;
  const code = typeof body === "object" && body !== null ? (body as { code?: unknown }).code : undefined;
  if (code === "MATCH_CLOSED") return "match";
  if (code === "MARKET_CLOSED") return "market";
  return null;
}

// Worded like the cart's live market status (#113/#56), so the same state reads the same
// whether the poll or /sign-bet caught it.
export const MATCH_CLOSED_SINGLE_TEXT = "Betting on this match has closed. It shuts 1 minute before kickoff.";
export const MARKET_CLOSED_SINGLE_TEXT = "This market is suspended. Try again once it reopens, or pick another selection.";

/** The match has no room for this stake. */
export const NO_ROOM_TEXT = `Not enough room on this match right now. Tap ${BACK_BUTTON} and lower your stake.`;
/** Same refusal, when the engine offered a smaller stake the confirm screen can apply. */
export const NO_ROOM_WITH_OFFER_TEXT = "Not enough room on this match for this stake. Tap Use suggested stake to place a smaller bet.";
export const STAKE_OUT_OF_RANGE_TEXT = `Your stake is outside the allowed range. Tap ${BACK_BUTTON} and change your stake.`;
export const MAX_PAYOUT_TEXT = `Max payout reached. Tap ${BACK_BUTTON} and lower your stake.`;

function engineCode(error: unknown): string | null {
  if (!(error instanceof RiskEngineHttpError)) return null;
  const body = error.body;
  const code = typeof body === "object" && body !== null ? (body as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : null;
}

/**
 * Our own wording for a `/sign-bet` refusal on the confirm screen, read from the engine's
 * `code`. The engine's `message` ("GoalFi Risk: …") is never shown: it does not name a button.
 * Null when the error is not a risk-engine refusal this maps (closed markets, conflicts,
 * transport failures have their own handling).
 */
export function signBetRejectionMessage(error: unknown, opts: { hasSuggestedStake?: boolean } = {}): string | null {
  const code = engineCode(error);
  if (!code) return null;
  if (code === "VAULT_PAUSED" || code === "BETTING_PAUSED") return VAULT_PAUSED_TEXT;
  if (/LIQUIDITY|UTILIZATION|^VAULT_.*CAPACITY/.test(code)) return BET_POOL_CAPACITY_TEXT;
  if (code === "RISK_LIMIT_EXCEEDED" || code === "FORWARD_BOOKING_FULL" || code.includes("CAPACITY")) {
    return opts.hasSuggestedStake ? NO_ROOM_WITH_OFFER_TEXT : NO_ROOM_TEXT;
  }
  if (code === "STAKE_OUT_OF_RANGE") return STAKE_OUT_OF_RANGE_TEXT;
  if (code === "PAYOUT_CAPPED" || code === "PAYOUT_CAP_EXCEEDED") return MAX_PAYOUT_TEXT;
  return null;
}

/**
 * The last word on a refused bet's banner: an engine 4xx we had no line for is never shown
 * raw (its text names no button and may carry internals), so it becomes the generic line.
 * `message` is what the earlier mapping produced; it is kept unless it is still the raw text.
 */
export function finalBetErrorMessage(error: unknown, message: string): string {
  if (/0x[0-9a-f]{8}/i.test(message)) return BET_NOT_PLACED_TEXT;
  if (error instanceof RiskEngineHttpError && error.status < 500 && message === error.message) return BET_NOT_PLACED_TEXT;
  return message;
}
