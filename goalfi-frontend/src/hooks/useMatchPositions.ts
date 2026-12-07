import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { fetchProfileBets, profileBetsQueryKey, PROFILE_BETS_QUERY_KEY } from "@/lib/profileBetsQuery";
import { EMPTY_POSITIONS, groupPositionsByMatch, type MatchPositions } from "@/lib/matchPositions";

export { PROFILE_BETS_QUERY_KEY };

/**
 * The signed-in player's open positions by match id (`/profile/bets`, the same source as
 * Profile → Bets). Signed out, or on a failed read, every match simply has none, so a missing
 * indicator never blocks betting. Surfaces that must not mistake a failed read for "no
 * positions" (Match detail) read `isError` / `refetch`; the Trade list indicators ignore them.
 */
export function useMatchPositions(): {
  positionsFor: (matchId: string) => MatchPositions;
  hasPositions: (matchId: string) => boolean;
  /** Settled (won / lost / refunded) positions on the match, for read-only display. */
  settledFor: (matchId: string) => MatchPositions;
  /** Signed in and the positions read has succeeded, so "no positions" is a fact. */
  isLoaded: boolean;
  /** The read failed and there is no earlier data to show. */
  isError: boolean;
  refetch: () => void;
} {
  const { address } = useEffectiveUser();
  const { data, isError, isSuccess, refetch } = useQuery({
    queryKey: profileBetsQueryKey(address),
    enabled: !!address,
    queryFn: () => fetchProfileBets(address as `0x${string}`),
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
  });

  return useMemo(() => {
    const byMatch = groupPositionsByMatch(data);
    const settled = groupPositionsByMatch(data, "finished");
    return {
      positionsFor: (matchId: string) => byMatch.get(String(matchId)) ?? EMPTY_POSITIONS,
      hasPositions: (matchId: string) => byMatch.has(String(matchId)),
      settledFor: (matchId: string) => settled.get(String(matchId)) ?? EMPTY_POSITIONS,
      isLoaded: !!address && isSuccess,
      isError: !!address && isError && !data,
      refetch: () => void refetch(),
    };
  }, [data, address, isSuccess, isError, refetch]);
}
