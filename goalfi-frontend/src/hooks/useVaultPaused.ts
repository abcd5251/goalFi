import { useEffect } from "react";
import { useReadContract } from "wagmi";
import { VAULT_ADDRESS } from "@/config/constants";
import { GOALFI_VAULT_ABI } from "@/config/vault";
import { useAppStore } from "@/store/useAppStore";

/** How often the vault's pause flag is re-read while the app is open. */
export const VAULT_PAUSED_POLL_MS = 30_000;

/**
 * The vault's `paused()` flag, mirrored into the store's `bettingPaused` so the stake sheets
 * and the confirm screen block a bet the vault would refuse (EnforcedPause) before it is signed.
 * Read on an interval, and again whenever `active` turns on (a stake sheet or the confirm
 * screen opening). A failed read leaves the flag as it was: the vault still refuses on-chain.
 */
export function useVaultPaused(active: boolean) {
  const setBettingPaused = useAppStore((s) => s.setBettingPaused);
  const { data, refetch } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "paused",
    query: { refetchInterval: VAULT_PAUSED_POLL_MS },
  });

  useEffect(() => {
    if (active) void refetch();
  }, [active, refetch]);

  useEffect(() => {
    if (typeof data === "boolean") setBettingPaused(data);
  }, [data, setBettingPaused]);

  return { paused: data === true, refetch };
}
