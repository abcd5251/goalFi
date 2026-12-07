import { useCallback, useEffect, useState } from "react";
import { getPlatformApr, type PlatformAprResponse } from "@/services/riskEngine";

/**
 * Platform APR — the pool's annualized return across all LPs (APR spec §3).
 *
 * Deliberately a lazy, on-demand read. Spec §3.3's engineering recommendation is
 * "event-driven backend data updates + lazy frontend calculation": the engine appends a NAV
 * point per settlement and the figure is computed when a user opens the page or pulls to
 * refresh, rather than being broadcast to every online LP on every settlement.
 *
 * A failure resolves to `unavailableReason`, never to a stale or invented rate — this number
 * is the pool's public track record.
 */

export type PlatformApr = {
  data: PlatformAprResponse | null;
  loading: boolean;
  unavailableReason: string | null;
  refresh: () => void;
};

const UNAVAILABLE = "Platform APR is unavailable right now.";

export function usePlatformApr(): PlatformApr {
  const [data, setData] = useState<PlatformAprResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    getPlatformApr()
      .then((response) => {
        if (cancelled) return;
        setData(response);
        setUnavailableReason(null);
      })
      .catch(() => {
        if (cancelled) return;
        // Keep no stale figure: a 404 means the engine predates the endpoint, anything else
        // is transient, and both render the same honest blank.
        setData(null);
        setUnavailableReason(UNAVAILABLE);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [nonce]);

  return { data, loading, unavailableReason, refresh };
}
