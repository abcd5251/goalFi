import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { VAULT_ADDRESS, VEGOAL_ADDRESS } from "@/config/constants";

/**
 * Re-reading the veGOAL lock after the vault has moved it.
 *
 * Withdrawing LP principal makes the vault call `VeGoalLock.onLpPrincipalWithdrawn`, which
 * shrinks the lock inside that same transaction — no wallet action, no receipt the staking
 * card is watching. Its cached reads would otherwise keep showing a position the chain no
 * longer has, and the LP-only lock gate would keep believing the wallet is still an LP.
 *
 * So whoever triggers a withdrawal that actually executes on-chain calls this.
 */

const WATCHED = [VEGOAL_ADDRESS, VAULT_ADDRESS].map((address) => address.toLowerCase());

/** Serialise a wagmi query key — its args routinely contain bigints, which JSON rejects. */
function stringifyKey(queryKey: unknown): string {
  return JSON.stringify(queryKey, (_, value) =>
    typeof value === "bigint" ? value.toString() : value,
  ).toLowerCase();
}

/**
 * True for any wagmi contract read aimed at the lock or the vault.
 *
 * Matched on the serialised key rather than a fixed key shape, so a wagmi version bump
 * that reorders its keys can't silently turn the invalidation into a no-op.
 */
export function isStakingReadKey(queryKey: unknown): boolean {
  const serialised = stringifyKey(queryKey);
  return WATCHED.some((address) => serialised.includes(address));
}

/** Invalidates the lock + vault reads, so the staking card re-reads them on next render. */
export function useRefreshStakingReads() {
  const queryClient = useQueryClient();

  return useCallback(() => {
    queryClient.invalidateQueries({ predicate: (query) => isStakingReadKey(query.queryKey) });
  }, [queryClient]);
}
