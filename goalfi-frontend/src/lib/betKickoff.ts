import type { Match } from "@/types/domain";

export interface BetKickoffEntry {
  matchId: string;
  matchLabel: string;
  kickoffTime?: number;
}

/**
 * Resolve signing timestamps from the selected bet snapshot first. The global
 * match list is only a compatibility fallback because it may represent a
 * different date or filter from the Trade page.
 */
export function resolveBetKickoffTimes(
  entries: BetKickoffEntry[],
  matches: Match[],
): number[] {
  return entries.map(({ matchId, matchLabel, kickoffTime }) => {
    const storedMatch = matches.find((match) => match.id === matchId);
    const resolved = kickoffTime ?? storedMatch?.earliestKickoff ?? storedMatch?.kickoffUtc;

    if (resolved === undefined || !Number.isSafeInteger(resolved) || resolved <= 0) {
      throw new Error(
        `${matchLabel || `Match ${matchId}`} has no valid kickoff time — please reselect this bet`,
      );
    }

    return resolved;
  });
}
