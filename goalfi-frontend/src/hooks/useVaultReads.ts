import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Address } from "@solana/kit";
import { rpc } from "@/solana/wallet";
import { USDC_MINT, fetchTokenBalance, fetchVaultState, shareMintAddress, fetchMarket } from "@/solana/sdk";

/** Solana addresses are base58; the hooks keep their EVM-era names so call sites stay put. */
type Owner = string | undefined | null;

export const SOLANA_BALANCE_KEY = "solana-usdc-balance";
export const SOLANA_SHARES_KEY = "solana-gusdc-balance";
export const SOLANA_VAULT_KEY = "solana-vault-state";

export function useUsdcBalance(user: Owner) {
  return useQuery({
    queryKey: [SOLANA_BALANCE_KEY, user],
    enabled: !!user,
    staleTime: 5_000,
    queryFn: () => fetchTokenBalance(rpc, user as Address, USDC_MINT),
  });
}

export function usePollUsdcBalance(user: Owner, active: boolean, intervalMs = 4_000) {
  const balance = useUsdcBalance(user);
  const { refetch } = balance;
  useEffect(() => {
    if (!active || !user) return;
    void refetch();
    const id = setInterval(() => void refetch(), intervalMs);
    return () => clearInterval(id);
  }, [active, user, intervalMs, refetch]);
  return balance;
}

/** The LP's gUSDC (House Pool share) balance. */
export function useShareBalance(user: Owner) {
  return useQuery({
    queryKey: [SOLANA_SHARES_KEY, user],
    enabled: !!user,
    staleTime: 5_000,
    queryFn: async () => fetchTokenBalance(rpc, user as Address, await shareMintAddress()),
  });
}

/** Vault ledger + derived health (TVL, NAV, utilisation, reserve tier, exit fee). */
export function useVaultState(refetchInterval: number | false = 15_000) {
  return useQuery({
    queryKey: [SOLANA_VAULT_KEY],
    staleTime: 5_000,
    refetchInterval,
    queryFn: () => fetchVaultState(rpc),
  });
}

/** One match's on-chain market (price board + 39-state matrix). */
export function useOnchainMarket(matchId: string | number | null | undefined, refetchInterval: number | false = 15_000) {
  return useQuery({
    queryKey: ["solana-market", String(matchId)],
    enabled: !!matchId && /^\d+$/.test(String(matchId)),
    staleTime: 5_000,
    refetchInterval,
    queryFn: () => fetchMarket(rpc, String(matchId)),
  });
}
