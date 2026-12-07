import { encodeParlayMarket } from "@/lib/betMarketEncoding";
import { resolveBetMarketContext } from "@/lib/betMarketContext";
import { isParlayMarketAllowed } from "@/lib/parlayUtils";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { USDC_DECIMALS } from "@/lib/odds";
import type { ParlayQuoteRequest } from "@/services/riskEngine";
import type { Match, ParlayLeg } from "@/types/domain";

export type ParlayQuoteRequestResult =
  | { ok: true; request: ParlayQuoteRequest }
  | { ok: false; reason: "AMBIGUOUS_LEG" | "MARKET_NOT_ALLOWED" | "NO_STAKE"; leg?: ParlayLeg };

/**
 * The `/parlay/quote` body for a cart: each leg's own pick (the same encoding `/sign-bet`
 * records) and the stake as the exact human string, so no float touches the money.
 */
export function buildParlayQuoteRequest(
  legs: readonly ParlayLeg[],
  stakeBaseUnits: bigint,
  matches: Match[],
  quotedCombinedOdds?: number,
): ParlayQuoteRequestResult {
  if (stakeBaseUnits <= 0n) return { ok: false, reason: "NO_STAKE" };

  const encoding = encodeParlayMarket(
    legs.map((leg) => ({
      selection: leg.selection,
      context: resolveBetMarketContext(leg.matchId, leg.matchLabel, matches),
      explicit: leg.explicitPick,
    })),
  );

  const ambiguousIndex = encoding.ambiguousLegIndexes[0];
  if (ambiguousIndex !== undefined) return { ok: false, reason: "AMBIGUOUS_LEG", leg: legs[ambiguousIndex] };

  const disallowedIndex = encoding.legEncodings.findIndex((leg) => !isParlayMarketAllowed(leg.marketTypeKey));
  if (disallowedIndex !== -1) return { ok: false, reason: "MARKET_NOT_ALLOWED", leg: legs[disallowedIndex] };

  return {
    ok: true,
    request: {
      selections: legs.map((leg, index) => ({
        matchId: Number(leg.matchId),
        marketType: encoding.legEncodings[index].marketTypeKey,
        selectionIndex: encoding.legEncodings[index].selectionIndex,
        lineValue: Number(encoding.legEncodings[index].line),
      })),
      stake: Number(formatTokenAmount(stakeBaseUnits, USDC_DECIMALS, USDC_DECIMALS)),
      ...(quotedCombinedOdds !== undefined ? { quotedCombinedOdds } : {}),
    },
  };
}
