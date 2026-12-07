import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { fetchProfileBets, profileBetsQueryKey } from "@/lib/profileBetsQuery";
import type { ProfileParlayBet } from "@/lib/api";

const NO_PARLAYS: ProfileParlayBet[] = [];

/**
 * The signed-in player's open parlay tickets, for the Trade tab's "Active Parlays" list.
 * Same source and normalisation as Profile → Bets (`/profile/bets`), and the same query, so a
 * ticket reads the same in both places and a freshly placed parlay shows up here the moment
 * the bet poll finds it. Signed out, or on a failed read, the list is empty — the section
 * simply does not render; Profile is where a failed bets read is reported.
 */
export function useActiveParlays(enabled: boolean): { parlays: ProfileParlayBet[]; refresh: () => void } {
  const { address } = useEffectiveUser();
  const { data, refetch } = useQuery({
    queryKey: profileBetsQueryKey(address),
    enabled: enabled && !!address,
    queryFn: () => fetchProfileBets(address as `0x${string}`),
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
    select: (bets) => bets.active.parlays,
  });

  const refresh = useCallback(() => void refetch(), [refetch]);
  return { parlays: enabled && address ? (data ?? NO_PARLAYS) : NO_PARLAYS, refresh };
}
