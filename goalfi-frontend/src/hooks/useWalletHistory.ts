import { useCallback, useEffect, useRef, useState } from "react";
import { getProfileTransactions, type TransactionItem, type TransactionType } from "@/services/riskEngine";
import { toWalletHistoryEntries } from "@/lib/walletHistory";
import type { WalletHistoryEntry } from "@/components/WalletHistoryScreen";

const PAGE_SIZE = 25;

/**
 * Wallet transaction timeline for the Wallet History screen.
 *
 * Keyset-paginated: the API hands back a `nextCursor` (an ISO timestamp) which we pass
 * as `?before=` for the next page. Only fetches while `enabled`, so opening the Profile
 * tab does not pull a ledger nobody is looking at.
 *
 * `types` narrows the ledger server-side (Global Activity's filter). It has to be the API
 * doing the narrowing, not this hook: filtering the page after the fact would report "no LP
 * activity" whenever the newest 25 rows happen to be bets.
 */
export function useWalletHistory(
  wallet: `0x${string}` | undefined,
  enabled: boolean,
  types?: readonly TransactionType[],
) {
  const [entries, setEntries] = useState<WalletHistoryEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guards against a stale page landing after the wallet changed or the screen closed.
  const requestRef = useRef(0);
  // A stable identity for the filter, so an inline array literal cannot re-fire the effect.
  const typesKey = types?.length ? [...types].join(",") : "";

  const fetchPage = useCallback(
    async (before?: string) => {
      if (!wallet) return;

      const requestId = ++requestRef.current;
      const isFirstPage = !before;
      if (isFirstPage) setLoading(true);
      else setLoadingMore(true);
      setError(null);

      try {
        const response = await getProfileTransactions(wallet, {
          limit: PAGE_SIZE,
          before,
          types: typesKey ? typesKey.split(",") : undefined,
        });
        if (requestRef.current !== requestId) return;

        const page = toWalletHistoryEntries(response.items as TransactionItem[]);
        setEntries((prev) => (isFirstPage ? page : [...prev, ...page]));
        setCursor(response.nextCursor);
      } catch (cause) {
        if (requestRef.current !== requestId) return;
        console.warn("[WalletHistory] transaction history unavailable:", cause);
        setError(cause instanceof Error ? cause.message : "Could not load wallet history");
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [wallet, typesKey],
  );

  useEffect(() => {
    if (!enabled || !wallet) {
      // Drop the cached page so a wallet switch cannot show the previous wallet's ledger.
      requestRef.current++;
      setEntries([]);
      setCursor(null);
      setError(null);
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    void fetchPage();
  }, [enabled, wallet, fetchPage]);

  const loadMore = useCallback(() => {
    if (!cursor || loading || loadingMore) return;
    void fetchPage(cursor);
  }, [cursor, fetchPage, loading, loadingMore]);

  return {
    entries,
    loading,
    loadingMore,
    error,
    hasMore: cursor !== null,
    loadMore,
    refresh: () => fetchPage(),
  };
}
