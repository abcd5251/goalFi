import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/store/useAppStore";
import { rpc } from "@/solana/wallet";
import { fetchMaybeVault, vaultAddress } from "@/solana/sdk";

export const VAULT_PAUSED_POLL_MS = 30_000;

/**
 * The on-chain vault's `paused` flag. While a stake screen is open it is re-read, and mirrored
 * into the store so every Sign & Place button can block before the wallet is asked.
 */
export function useVaultPaused(active: boolean) {
  const setBettingPaused = useAppStore((s) => s.setBettingPaused);
  const { data, refetch } = useQuery({
    queryKey: ["solana-vault-paused"],
    enabled: active,
    refetchInterval: active ? VAULT_PAUSED_POLL_MS : false,
    queryFn: async () => {
      const v = await fetchMaybeVault(rpc, await vaultAddress());
      return v.exists ? v.data.paused : false;
    },
  });
  useEffect(() => {
    if (data !== undefined) setBettingPaused(data);
  }, [data, setBettingPaused]);
  return { paused: data === true, refetch };
}
