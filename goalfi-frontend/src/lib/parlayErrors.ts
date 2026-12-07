import { describeAllowedParlayLegCounts } from "@/lib/parlayUtils";
import type { ParlayErrorCode } from "@/services/riskEngine";

/** The engine prefixes its own messages ("GoalFi Risk: …"); the player does not need that. */
function cleanServerMessage(message: string | undefined): string | undefined {
  const text = message?.replace(/^GoalFi(?: Risk)?:\s*/i, "").trim();
  return text ? text : undefined;
}

/**
 * Player-facing text for a V3.2 §2.6 error code. `STAKE_OUT_OF_RANGE` carries the real
 * limits in the engine's own message (they come from config), so that one is passed through.
 */
export function parlayErrorMessage(code: ParlayErrorCode, serverMessage?: string): string {
  switch (code) {
    case "LEG_COUNT_INVALID":
      return `Parlays take ${describeAllowedParlayLegCounts()} legs.`;
    case "SAME_MATCH":
      return "A parlay can have only one pick per match.";
    case "MARKET_NOT_ALLOWED":
      return "One of these markets can't be used in a parlay yet. Remove that leg.";
    case "MARKET_CLOSED":
      return "One of the markets is suspended. Try again once it reopens, or remove that leg.";
    case "MATCH_CLOSED":
      return "Betting on one of these matches has closed. Remove that leg.";
    case "ODDS_STALE":
      return "Odds are updating, please try again shortly.";
    case "ODDS_INVALID":
      return "One of the legs has no price right now. Remove it or try again later.";
    case "STAKE_OUT_OF_RANGE": {
      const detail = cleanServerMessage(serverMessage);
      return detail ? `Stake out of range: ${detail}` : "Your stake is outside the allowed range.";
    }
    case "FORWARD_BOOKING_FULL":
      // Ours, not the engine's: its text names no next step.
      return "Not enough room on one of these matches right now. Lower your stake or pick another match.";
    case "PARLAY_LEGS_MISMATCH":
      return "These legs changed. Close this and rebuild the parlay.";
  }
}
