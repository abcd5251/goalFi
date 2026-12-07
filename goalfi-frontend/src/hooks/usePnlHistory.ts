import { useCallback, useEffect, useState } from "react";
import { getPnlHistory } from "@/services/riskEngine";
import { parsePnlHistory, type PnlHistory, type PnlWindow } from "@/lib/pnlHistory";
import { isEndpointUnavailable } from "@/lib/apiHttpError";

export interface UsePnlHistory {
  data: PnlHistory | null;
  loading: boolean;
  /** Set only when the endpoint is genuinely unreachable — never for an empty window. */
  unavailableReason: string | null;
  refresh: () => void;
}

const UNAVAILABLE = "Betting P&L history is waiting for the latest risk-engine deployment.";

/**
 * The wallet's settled-bet P&L over one window (B7).
 *
 * An empty window is NOT an error and must not set `unavailableReason`: `1W` legitimately comes
 * back with `settledCount: 0` and no points, which the chart renders as "nothing settled in this
 * window". Only a 404/501 — the route not existing on this deployment — is treated as absent,
 * following the same rule as every other section on this page.
 */
export function usePnlHistory(
  wallet: `0x${string}` | undefined,
  window: PnlWindow,
): UsePnlHistory {
  const [data, setData] = useState<PnlHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!wallet) {
      setData(null);
      setLoading(false);
      setUnavailableReason(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    getPnlHistory(wallet, window)
      .then((payload) => {
        if (cancelled) return;
        const parsed = parsePnlHistory(payload, window);
        setData(parsed);
        setUnavailableReason(parsed ? null : UNAVAILABLE);
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setData(null);
        setUnavailableReason(
          isEndpointUnavailable(error)
            ? "Betting P&L history is not served by this deployment yet."
            : UNAVAILABLE,
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [wallet, window, nonce]);

  return { data, loading, unavailableReason, refresh };
}
