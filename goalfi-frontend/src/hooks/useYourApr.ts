import { useCallback, useEffect, useState } from "react";
import { getYourApr, type YourAprResponse, type YourAprStatus } from "@/services/riskEngine";

/**
 * Your APR — this wallet's own money-weighted return (APR spec §4).
 *
 * The number that matters here is NOT share-price growth. Lock-boost dividends are paid
 * out to the wallet in USDC/$GOAL and never touch the gUSDC share price, so an APR computed
 * from NAV alone understates the real return (spec §4.1). The engine returns the two
 * components separately — `navReturn` and `dividendReturn` — and their sum is `yourApr`.
 *
 * `status` carries the whole state machine, and the UI must respect all four values:
 *  - `live`                  → show the figure and the breakdown
 *  - `building`              → under the minimum holding period; annualizing 2 days of a 0.1%
 *                              gain reads as several thousand percent, so §4.4 requires a
 *                              placeholder with `daysUntilLive` instead of a number
 *  - `no-position`           → nothing deposited
 *  - `pending-deposit-data`  → no deposit is visible for THIS wallet to weight the return
 *                              against. It is per-wallet, not an outage: the engine reads
 *                              deposits and withdrawals off `vault_movements` with an on-chain
 *                              Deposit-event fallback, and both are live. A first-class state,
 *                              not an error path — and not a reason to retry.
 *
 * `method` says which calculation produced a `live` figure: `xirr` is the precise
 * money-weighted return off dated cash flows, `simplified` the single-period approximation the
 * engine falls back to when it has a net principal but no dated ledger. Both are publishable;
 * only `xirr` may be labelled plainly, because `simplified` weights every deposit as if it
 * arrived at once. The live engine returns `xirr`, but the fallback is still reachable, so the
 * label is driven by the field rather than assumed.
 */

export type YourApr = {
  status: YourAprStatus | null;
  /** Total annualized return as a decimal, or null unless `status === "live"`. */
  yourApr: number | null;
  navReturn: number | null;
  dividendReturn: number | null;
  holdingDays: number | null;
  daysUntilLive: number | null;
  /** `null` when the engine did not say — which is not a claim either way. */
  method: "xirr" | "simplified" | null;
  loading: boolean;
  /** Set only when the request itself failed — distinct from a `pending` status. */
  unavailableReason: string | null;
  refresh: () => void;
};

const UNAVAILABLE = "Your APR is unavailable right now.";

const EMPTY: Omit<YourApr, "refresh"> = {
  status: null,
  yourApr: null,
  navReturn: null,
  dividendReturn: null,
  holdingDays: null,
  daysUntilLive: null,
  method: null,
  loading: false,
  unavailableReason: null,
};

const numberOrNull = (value: number | null | undefined): number | null =>
  Number.isFinite(value as number) ? (value as number) : null;

export function useYourApr(address: `0x${string}` | undefined): YourApr {
  const [state, setState] = useState<Omit<YourApr, "refresh">>({
    ...EMPTY,
    loading: !!address,
  });
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!address) {
      setState(EMPTY);
      return;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true }));

    getYourApr(address)
      .then((response: YourAprResponse) => {
        if (cancelled) return;
        setState({
          status: response.status,
          // Trust `status` over the numbers: only `live` may render a figure, so a stray
          // non-null rate on a `building` response can never leak into the headline.
          yourApr: response.status === "live" ? numberOrNull(response.yourApr) : null,
          navReturn: response.status === "live" ? numberOrNull(response.navReturn) : null,
          dividendReturn:
            response.status === "live" ? numberOrNull(response.dividendReturn) : null,
          holdingDays: numberOrNull(response.holdingDays),
          daysUntilLive: numberOrNull(response.daysUntilLive),
          // Only meaningful beside a figure, and only trusted when the engine actually named
          // it — an unrecognised value is treated as "not stated", never as precise.
          method:
            response.method === "xirr" || response.method === "simplified"
              ? response.method
              : null,
          loading: false,
          unavailableReason: null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setState({ ...EMPTY, unavailableReason: UNAVAILABLE });
      });

    return () => {
      cancelled = true;
    };
  }, [address, nonce]);

  return { ...state, refresh };
}
