import { useCallback, useEffect, useState } from "react";
import { getNavCurve } from "@/services/riskEngine";
import type { NavWindow } from "@/lib/aprWindows";

/**
 * The Active NAV curve for one window (APR spec §3.3).
 *
 * Points are settlement events, not daily samples: several matches settling on the same day
 * produce several points that day, and NAV stays flat between them. That is why the chart
 * renders as a step chart — see NavStepChart.
 *
 * This hook owns ONLY the NAV chart's window. Spec §3.2 requires the chart's selector and the
 * Platform APR selector to be independent controls, so switching the chart to Real-time must
 * not disturb the APR figure. Keeping the two reads in separate hooks is what enforces that.
 */

export type NavCurve = {
  points: { nav: number; atUnix: number }[];
  /** The window the engine echoed back, which may differ from the one requested. */
  window: string | null;
  /**
   * "As of last settlement", unix seconds, straight from the engine (api-issues #4) — the same
   * value `/vault/platform-apr` reports, so the chart and the APR figure below it can print one
   * agreed label. Null on an older engine that doesn't send it; callers fall back to the last
   * point's `atUnix`, which is what this field replaces.
   */
  asOf: number | null;
  loading: boolean;
  unavailableReason: string | null;
  refresh: () => void;
};

const UNAVAILABLE = "NAV history is unavailable right now.";

export function useNavCurve(window: NavWindow): NavCurve {
  const [points, setPoints] = useState<{ nav: number; atUnix: number }[]>([]);
  const [echoedWindow, setEchoedWindow] = useState<string | null>(null);
  const [asOf, setAsOf] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    getNavCurve(window)
      .then((response) => {
        if (cancelled) return;
        // Drop anything unplottable rather than letting a null nav collapse the y-axis.
        const clean = (response.points ?? []).filter(
          (p) => Number.isFinite(p?.nav) && Number.isFinite(p?.atUnix),
        );
        setPoints(clean);
        setEchoedWindow(response.window ?? null);
        // Fall back to the newest settlement in the curve so the label still renders against an
        // engine that predates #4 — the same inference this field exists to make unnecessary.
        setAsOf(
          Number.isFinite(response.asOf as number)
            ? (response.asOf as number)
            : (clean.reduce<number | null>(
                (latest, p) => (latest === null || p.atUnix > latest ? p.atUnix : latest),
                null,
              )),
        );
        setUnavailableReason(null);
      })
      .catch(() => {
        if (cancelled) return;
        setPoints([]);
        setEchoedWindow(null);
        setAsOf(null);
        setUnavailableReason(UNAVAILABLE);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [window, nonce]);

  return { points, window: echoedWindow, asOf, loading, unavailableReason, refresh };
}
