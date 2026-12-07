import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

const EMPTY = { label: "Simulated flow", wallets: [] as string[] };

/**
 * Wallets of the keeper's flow simulator (public/flowbots.json), used to label their bets on the tape.
 * The keeper rewrites the file when it (re)starts, so it is re-read every minute, and a missing file
 * (the dev server answers with index.html) or a bad body is never cached as "no bots" for long.
 */
export function useFlowBots() {
  const { data } = useQuery({
    queryKey: ["flowbots"],
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 2,
    queryFn: async () => {
      const r = await fetch(`/flowbots.json?t=${Math.floor(Date.now() / 30_000)}`, { cache: "no-store" });
      if (!r.ok) return EMPTY;
      const text = await r.text();
      let j: { label?: string; wallets?: unknown; bots?: { address?: string }[] };
      try {
        j = JSON.parse(text);
      } catch {
        return EMPTY;
      }
      const wallets = [
        ...(Array.isArray(j.wallets) ? j.wallets : []),
        ...(Array.isArray(j.bots) ? j.bots.map((b) => b.address) : []),
      ].filter((w): w is string => typeof w === "string");
      return { label: j.label ?? EMPTY.label, wallets };
    },
  });
  const wallets = useMemo(() => new Set(data?.wallets ?? []), [data]);
  return { label: data?.label ?? EMPTY.label, wallets };
}
