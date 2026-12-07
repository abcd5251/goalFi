import { useCallback, useEffect, useState } from "react";
import {
  getDividendLedger,
  getEsGoalParams,
  getEsGoalPosition,
  getLine3Status,
  getEntryNav,
  getGoalPriceHistory,
  getInstantExitFee,
  getInstantExitQuote,
  getRiskExposure,
  type DividendLedgerResponse,
  type EntryNavResponse,
  type EsGoalPositionResponse,
  type EsGoalTierParams,
  type GoalPriceHistoryResponse,
  type GoalPriceWindow,
  type Line3StatusResponse,
  type InstantExitFeeResponse,
  type InstantExitQuoteResponse,
  type RiskExposureResponse,
} from "@/services/riskEngine";

type RemoteState<T> = {
  data: T | null;
  loading: boolean;
  unavailableReason: string | null;
  refresh: () => void;
};

function useRemoteRequirement<T>(
  enabled: boolean,
  load: () => Promise<T>,
  unavailableCopy: string,
  requestKey: string,
): RemoteState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setLoading(false);
      setUnavailableReason(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setUnavailableReason(null);
    load()
      .then((response) => {
        if (cancelled) return;
        setData(response);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setLoading(false);
        setUnavailableReason(unavailableCopy);
      });

    return () => {
      cancelled = true;
    };
    // requestKey is the stable identity for the request; load is intentionally omitted because
    // callers create it inline and including it would refetch on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, nonce, requestKey]);

  return { data, loading, unavailableReason, refresh };
}

export function useRiskExposure(wallet: `0x${string}` | undefined): RemoteState<RiskExposureResponse> {
  return useRemoteRequirement(
    !!wallet,
    () => getRiskExposure(wallet!),
    "Risk exposure is waiting for the latest risk-engine deployment.",
    wallet ?? "signed-out",
  );
}

export function useInstantExitFee(): RemoteState<InstantExitFeeResponse> {
  return useRemoteRequirement(
    true,
    () => getInstantExitFee(),
    "The live utilization-based exit fee is not deployed yet.",
    "instant-exit-fee",
  );
}

/**
 * The engine's signed floor for one instant exit at `slippageToleranceBps`.
 *
 * Disabled until there is a real share count to quote — a tolerance with no amount behind
 * it has no floor, and asking for one would 400.
 *
 * `/vault/instant-exit-quote` is not deployed yet (404 on both bases as of 2026-09-22), so
 * in practice this resolves to `unavailableReason` and the sheet prints an em dash beside
 * the tolerance. That is the intended cold-start render: the tolerance is still the LP's
 * stated preference, and the floor lights up with the engine's own `minAssetsOut` the day
 * the endpoint ships. Nothing here multiplies the payout by `1 - tolerance` to fill the gap.
 */
export function useInstantExitQuote(
  shares: number | null,
  slippageToleranceBps: number,
  wallet: `0x${string}` | undefined,
): RemoteState<InstantExitQuoteResponse> {
  const enabled = typeof shares === "number" && Number.isFinite(shares) && shares > 0;
  return useRemoteRequirement(
    enabled,
    () => getInstantExitQuote({ shares: shares as number, slippageToleranceBps, wallet }),
    "The engine does not quote a slippage floor yet, so this exit has no guaranteed minimum.",
    `${shares ?? 0}:${slippageToleranceBps}:${wallet ?? "signed-out"}`,
  );
}

export function useEntryNav(wallet: `0x${string}` | undefined): RemoteState<EntryNavResponse> {
  return useRemoteRequirement(
    !!wallet,
    () => getEntryNav(wallet!),
    "Entry NAV is waiting for the latest risk-engine deployment.",
    wallet ?? "signed-out",
  );
}

export function useGoalPriceHistory(window: GoalPriceWindow): RemoteState<GoalPriceHistoryResponse> {
  return useRemoteRequirement(
    true,
    () => getGoalPriceHistory(window),
    window === "24H"
      ? "24H price history still needs backend support."
      : "$GOAL price history is waiting for the latest risk-engine deployment and samples.",
    window,
  );
}

/**
 * The wallet's Line ② payout history — §XII's Real Yield track pairs it with the NAV curve.
 *
 * An empty `distributions` array is a real answer, not a failure: Line ② only pays once the
 * reserve clears §5.5's 20% health gate and the wallet's balance clears the 5 USDC threshold,
 * so "no payouts yet" is the expected state for most of the cold start.
 */
export function useDividendLedger(
  wallet: `0x${string}` | undefined,
): RemoteState<DividendLedgerResponse> {
  return useRemoteRequirement(
    !!wallet,
    () => getDividendLedger(wallet!),
    "The dividend record is waiting for the latest risk-engine deployment.",
    wallet ?? "signed-out",
  );
}

/**
 * Line ③'s program state, plus this wallet's pending accrual when a wallet is known.
 *
 * Served whether or not the caller is signed in: the pool progress is network-wide, and an LP
 * deciding whether to deposit wants to see how much of the subsidy is left before they do.
 */
export function useLine3Status(
  wallet: `0x${string}` | undefined,
  /**
   * Defaults to true because the pool figures are global — a signed-out visitor still sees
   * them. Pass false where the caller renders nothing without a wallet, so opening a sheet
   * does not fetch programme state it cannot use.
   */
  enabled = true,
): RemoteState<Line3StatusResponse> {
  return useRemoteRequirement(
    enabled,
    () => getLine3Status(wallet),
    "The token-incentive programme status is waiting for the latest risk-engine deployment.",
    wallet ?? "network-only",
  );
}

/**
 * A wallet's Sub-Ledger A standing (B2) — the Tier 1 / 2A awards and the Tier 3 weight.
 *
 * Keyed on the wallet and gated on having one: the whole response is per-wallet, so there is
 * nothing to fetch for a signed-out visitor (unlike `useLine3Status`, whose pool figures are
 * global).
 */
export function useEsGoalPosition(
  wallet: `0x${string}` | undefined,
): RemoteState<EsGoalPositionResponse> {
  return useRemoteRequirement(
    !!wallet,
    () => getEsGoalPosition(wallet!),
    "Your token-incentive position is waiting for the latest risk-engine deployment.",
    wallet ?? "none",
  );
}

/**
 * The Tier 1 / 2A / 3 parameters (§9.1, §VII).
 *
 * Pure config on the engine — no DB or chain reads — so it is the one Line ③ call that does not
 * need a wallet and does not go stale between renders. Live pool consumption stays on
 * `useLine3Status`, per-wallet awards on `useEsGoalPosition`; keeping them apart is what lets
 * this one be cached.
 */
export function useEsGoalParams(enabled = true): RemoteState<EsGoalTierParams> {
  return useRemoteRequirement(
    enabled,
    getEsGoalParams,
    "Reward programme settings are waiting for the latest risk-engine deployment.",
    "esgoal-params",
  );
}
