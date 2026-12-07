import type { ProfileBetsResponse, ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import {
  encodeBetMarket,
  isKnownSignBetMarketType,
  type BetMarketContext,
  type KnownSignBetMarketType,
} from "@/lib/betMarketEncoding";
import type { MarketFilter } from "@/components/markets/marketTypes";
import type { ScaledOdds } from "@/lib/odds";

// A player's open positions, indexed by match — what the Match list, the Trade card and the
// Match detail "My Positions" block (Figma 3374:2889 / 3374:3121 / 3374:3204) all read.

/** The leg a parlay holds on one particular match. */
export interface ParlayPosition {
  ticket: ProfileParlayBet;
  selection: string;
  odds: ScaledOdds;
}

export interface MatchPositions {
  singles: ProfileSingleBet[];
  parlays: ParlayPosition[];
}

export const EMPTY_POSITIONS: MatchPositions = { singles: [], parlays: [] };

const MARKET_FILTER_BY_KEY: Record<KnownSignBetMarketType, MarketFilter | null> = {
  MATCH_ODDS_1X2: "1X2",
  HANDICAP: "Handicap",
  OVER_UNDER: "Over/Under",
  CUSTOM: null,
};

const MARKET_BY_ENUM: Record<string, KnownSignBetMarketType> = {
  "0": "MATCH_ODDS_1X2",
  "1": "OVER_UNDER",
  "2": "HANDICAP",
  "3": "CUSTOM",
};

/**
 * Which market tab a position belongs to. The wire `marketType` is authoritative; the
 * selection text is only read when it is missing (a bet from an engine that does not send
 * it), and a pick that cannot be attributed is no market at all rather than a guess.
 */
export function positionMarket(
  selection: string,
  marketType?: string,
  context?: BetMarketContext,
): MarketFilter | null {
  if (marketType != null) {
    const trimmed = marketType.trim();
    const key = MARKET_BY_ENUM[trimmed] ?? (isKnownSignBetMarketType(trimmed.toUpperCase().replace(/[\s-]+/g, "_"))
      ? (trimmed.toUpperCase().replace(/[\s-]+/g, "_") as KnownSignBetMarketType)
      : undefined);
    if (key) return MARKET_FILTER_BY_KEY[key];
  }
  const encoded = encodeBetMarket(selection, context);
  return encoded.ambiguous ? null : MARKET_FILTER_BY_KEY[encoded.marketTypeKey];
}

/** The short market tag on a position card: "1x2", "O/U", "AH". */
export function positionMarketTag(market: MarketFilter | null): string {
  switch (market) {
    case "1X2":
      return "1x2";
    case "Over/Under":
      return "O/U";
    case "Handicap":
      return "AH";
    default:
      return "";
  }
}

/** "AH Barcelona -1.5" reads as just "Barcelona -1.5" once the card carries the "AH" tag. */
export function positionPickLabel(selection: string, market: MarketFilter | null): string {
  return market === "Handicap" ? selection.replace(/^AH\s+/i, "") : selection;
}

/** Open positions by match id. Settled bets are not positions. */
export function groupPositionsByMatch(
  bets: ProfileBetsResponse | null | undefined,
  /** `finished` groups the settled tickets instead — Match detail shows them read-only. */
  which: "active" | "finished" = "active",
): Map<string, MatchPositions> {
  const source = bets?.[which];
  const byMatch = new Map<string, MatchPositions>();
  const entry = (matchId: string) => {
    let positions = byMatch.get(matchId);
    if (!positions) {
      positions = { singles: [], parlays: [] };
      byMatch.set(matchId, positions);
    }
    return positions;
  };

  for (const single of source?.singles ?? []) {
    if (single.matchId) entry(single.matchId).singles.push(single);
  }

  for (const parlay of source?.parlays ?? []) {
    const seen = new Set<string>();
    for (const leg of parlay.legDetails ?? []) {
      // One leg per match per ticket (parlay spec §8), so the id alone keys it.
      if (seen.has(leg.matchId)) continue;
      seen.add(leg.matchId);
      entry(leg.matchId).parlays.push({ ticket: parlay, selection: leg.selection, odds: leg.odds });
    }
    // A parlay older than #81 recorded no picks, but it still has a position on each match.
    if (!parlay.legDetails?.length) {
      for (const matchId of parlay.matchIds) {
        if (seen.has(matchId)) continue;
        seen.add(matchId);
        entry(matchId).parlays.push({ ticket: parlay, selection: "", odds: parlay.odds });
      }
    }
  }

  return byMatch;
}

/** True when a single on this match already sits in this market (any line). */
export function hasSingleInMarket(
  positions: MatchPositions | undefined,
  market: MarketFilter,
  context?: BetMarketContext,
): boolean {
  return (positions?.singles ?? []).some((bet) => positionMarket(bet.selection, bet.marketType, context) === market);
}
