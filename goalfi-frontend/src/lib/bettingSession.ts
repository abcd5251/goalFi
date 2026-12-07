import { checkSession, clearTokens } from "@/lib/auth";
import { useAppStore } from "@/store/useAppStore";

export const SESSION_EXPIRED_BET_TEXT =
  "Your session has expired. Please log in again. This bet was not placed and nothing was charged.";
export const SESSION_REVOKED_BET_TEXT =
  "You've been signed out. Sign in again to place this bet. Nothing was charged.";

/** The bet was stopped before /sign-bet or the wallet because the session is gone. */
export class BettingSessionError extends Error {
  readonly kind: "expired" | "revoked";

  constructor(kind: "expired" | "revoked") {
    super(kind === "revoked" ? SESSION_REVOKED_BET_TEXT : SESSION_EXPIRED_BET_TEXT);
    this.name = "BettingSessionError";
    this.kind = kind;
  }
}

/**
 * Throws `BettingSessionError` unless the session is still good (#92, #38). Call it before
 * /sign-bet or /parlay/quote, and again right before the wallet confirmation.
 *
 * - revoked: `checkSession` has already signed every tab out (the app closes the slip).
 * - expired: tokens and auth are dropped here; the cart and the slip stay as they are.
 * - no tokens at all, or the auth service unreachable: allowed. Betting has never required a
 *   SIWE session (the wallet signs), so neither case is a logout to enforce, and nothing is
 *   charged without the wallet transaction anyway.
 */
export async function assertBettingSession({ maxAgeMs = 0 }: { maxAgeMs?: number } = {}): Promise<void> {
  const result = await checkSession({ maxAgeMs });
  if (result === "revoked") throw new BettingSessionError("revoked");
  if (result === "expired") {
    clearTokens();
    useAppStore.getState().clearAuth();
    throw new BettingSessionError("expired");
  }
}
