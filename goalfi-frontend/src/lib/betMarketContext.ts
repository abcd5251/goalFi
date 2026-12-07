import type { BetMarketContext } from "@/lib/betMarketEncoding";
import type { Match } from "@/types/domain";

/**
 * Team names for the match a bet is on, taken from the stored match and falling
 * back to the "Home vs Away" label the bet flow was opened with.
 */
export const resolveBetMarketContext = (
  matchId: string,
  matchLabel: string,
  matches: Match[],
): BetMarketContext => {
  const stored = matches.find((match) => match.id === matchId);
  if (stored) {
    return { homeTeam: stored.homeTeam, awayTeam: stored.awayTeam };
  }

  const [homeTeam, awayTeam] = matchLabel.split(/\s+vs\.?\s+/i);
  return { homeTeam, awayTeam };
};
