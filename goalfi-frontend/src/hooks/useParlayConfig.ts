import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { setAllowedParlayLegCounts, setAllowedParlayMarkets } from "@/lib/parlayUtils";
import { getParlayConfig, type ParlayConfig } from "@/services/riskEngine";

/**
 * What the engine would serve today, used until (or unless) `/parlay/config` answers.
 * It must match the engine's defaults: a wider guess offers tickets the signer refuses.
 */
export const DEFAULT_PARLAY_CONFIG: ParlayConfig = {
  allowedLegCounts: [3, 5],
  parlayAllowedMarkets: ["MATCH_ODDS_1X2", "OVER_UNDER", "HANDICAP"],
  oddsSlippageTolerance: 0.01,
  quoteTtlSeconds: 15,
  signatureTtlSeconds: 30,
  closeBeforeKickoffSec: 60,
  postponeVoidAfterHours: 24,
  minStake: 0.01,
  maxStake: null,
  currentMaxPayout: 0,
};

/**
 * The parlay config, applied app-wide: the served leg counts and markets replace the
 * defaults for every screen (cart limits, refused markets), and the rest is returned for
 * the stake drawer. If the endpoint is missing or down, the defaults stand.
 */
export function useParlayConfig(): ParlayConfig {
  const { data } = useQuery({
    queryKey: ["parlay-config"],
    queryFn: getParlayConfig,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!data) return;
    setAllowedParlayLegCounts(data.allowedLegCounts);
    setAllowedParlayMarkets(data.parlayAllowedMarkets);
  }, [data]);

  return data ? { ...DEFAULT_PARLAY_CONFIG, ...data } : DEFAULT_PARLAY_CONFIG;
}
