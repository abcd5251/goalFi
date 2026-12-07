import { useQuery } from "@tanstack/react-query";

/** Wallets of the keeper's flow simulator (public/flowbots.json), used to label their bets on the tape. */
export function useFlowBots() {
  const { data } = useQuery({
    queryKey: ["flowbots"],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await fetch("/flowbots.json");
      if (!r.ok) return { label: "Simulated flow", wallets: [] as string[] };
      const j = (await r.json()) as { label?: string; wallets?: string[] };
      return { label: j.label ?? "Simulated flow", wallets: j.wallets ?? [] };
    },
  });
  return { label: data?.label ?? "Simulated flow", wallets: new Set(data?.wallets ?? []) };
}
