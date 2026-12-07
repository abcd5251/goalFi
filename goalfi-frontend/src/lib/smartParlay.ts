/**
 * The Feed's AI smart parlay: when a fetched card is still buyable, and how its legs
 * become the parlay the stake drawer prices.
 */

import { isSignableParlayLegCount } from "@/lib/parlayUtils";
import { parseUtcTimestamp } from "@/lib/timeUtils";
import { coerceScaledOdds } from "@/lib/odds";
import type { FeedRecommendation, SmartParlayResponse } from "@/lib/api";
import { reportFallback } from "@/lib/fallback";
import type { FeedItem, ParlayLeg } from "@/types/domain";

/**
 * `/parlay/smart` sets `expiresAt` to the earliest leg's betting lock. From that instant
 * the signer refuses the ticket (it re-reads each kickoff and rejects legs past T-60), so
 * a card past it must be refetched or hidden — never rendered from the old response.
 */
export function isSmartParlayLive(expiresAt: string | undefined, nowMs: number): boolean {
  const expiry = expiresAt ? parseUtcTimestamp(expiresAt) : null;
  return !!expiry && nowMs < expiry.getTime();
}

/**
 * The card's legs as cart legs — in API order, prices exactly as served (x1000 integers).
 * Null when the bundle cannot be bought: a leg without a match ID or price, or a leg count
 * the signer would refuse (`PARLAY_ALLOWED_LEGS`).
 */
export function smartParlayBundleLegs(item: FeedItem): ParlayLeg[] | null {
  const legs = item.parlayLegs ?? [];
  if (!isSignableParlayLegCount(legs.length)) return null;
  if (!legs.every((leg) => leg.matchId && leg.odds)) return null;

  return legs.map((leg, idx) => {
    const kickoff = leg.kickoffAt ? parseUtcTimestamp(leg.kickoffAt) : null;
    return {
      id: `${item.id}-leg-${idx}`,
      matchId: leg.matchId!,
      matchLabel: leg.match,
      kickoffTime: kickoff ? Math.floor(kickoff.getTime() / 1000) : undefined,
      selection: leg.pick,
      explicitPick: leg.explicitPick,
      odds: leg.odds!,
    };
  });
}

export const toFeedSmartParlay = (response: SmartParlayResponse): FeedItem[] => {
  if (!response.parlay || response.parlay.legs.length === 0) return [];

  return [{
    id: `smart-parlay-${response.parlay.parlayId}`,
    type: "ai-combo",
    matchLabel: response.parlay.title,
    timestamp: response.parlay.generatedAt,
    bettingClosesAt: response.parlay.expiresAt,
    parlayLegs: response.parlay.legs.map((leg) => ({
      match: `${leg.homeTeam} vs ${leg.awayTeam}`,
      pick: leg.selectionLabel,
      odds: coerceScaledOdds(leg.odds) ?? undefined,
      tier: leg.tier,
      matchId: leg.matchId,
      kickoffAt: leg.kickoffAt,
      explicitPick: { market: leg.market, selection: leg.selection, line: leg.line },
    })),
    parlayMultiplier: coerceScaledOdds(response.parlay.combinedOdds) ?? undefined,
    aiOdds: coerceScaledOdds(response.parlay.combinedOdds) ?? undefined,
    parlayHitProbability: response.parlay.estimatedHitProbability,
    parlayRiskLevel: response.parlay.riskLevel,
    aiMarketLabel: response.parlay.title,
  }];
};

/** The Feed's `recommendations`, as cards. Unknown `type`s are skipped and reported, never guessed at. */
export const recommendationsToFeedItems = (recommendations: FeedRecommendation[] | undefined): FeedItem[] =>
  (recommendations ?? []).flatMap((rec) => {
    switch (rec.type) {
      case "smart_parlay":
        return toFeedSmartParlay({ parlay: (rec as { parlay: SmartParlayResponse["parlay"] }).parlay });
      default:
        reportFallback(`feed-recommendation-${rec.type}`, "unknown recommendation type skipped");
        return [];
    }
  });
