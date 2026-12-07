import { useQuery } from "@tanstack/react-query";
import { getMatchData } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

/** Team names for an on-chain match id: from the loaded fixtures, else the matches API, else null. */
export function useMatchInfo(matchId: bigint | string | null) {
  const id = matchId == null ? "" : String(matchId);
  const fromStore = useAppStore((s) => s.matches.find((m) => m.id === id));
  const { data } = useQuery({
    queryKey: ["match-info", id],
    enabled: !!id && !fromStore,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () => getMatchData(id).catch(() => null),
  });
  const info = fromStore ?? data ?? null;
  return {
    home: info?.homeTeam ?? null,
    away: info?.awayTeam ?? null,
    title: info ? `${info.homeTeam} v ${info.awayTeam}` : !id ? "No market" : `Match #${id.length > 10 ? `…${id.slice(-6)}` : id}`,
  };
}
