import { useEffect, useState } from "react";
import { getGoalQuote } from "@/services/riskEngine";

/**
 * Whether $GOAL Buy / Sell can actually transact, and the reason when it cannot.
 *
 * Two independent things have to be true, and the UI used to assume only the first:
 *   1. a router address is configured in the frontend (`isGoalMarketEnabled`), and
 *   2. the risk-engine has a $GOAL/USDC pool to quote against — it reports this as
 *      `configured` on `/vault/goal-quote`, and returns `expectedOut: 0` until then.
 *
 * The card's old copy blamed the router unconditionally. On the live testnet the router
 * side is the half that is fine and the pool is the half that is missing, so the message
 * pointed at the wrong thing. This resolves the reason from whichever gate is actually
 * closed, and lights Buy/Sell up on its own once the pool lands — no redeploy needed.
 */

export type GoalMarket = {
  /** True only when the engine can quote the pool. */
  configured: boolean;
  /** Shown under the disabled buttons and in the tap toast. */
  disabledReason: string;
  loading: boolean;
};

const NO_POOL = "$GOAL trading opens once the DEX liquidity pool is live.";
const UNREACHABLE = "$GOAL trading is unavailable — the price service is unreachable.";

/** A nominal 1 USDC probe: the endpoint requires a positive amount to answer at all. */
const PROBE_AMOUNT = 1;

export function useGoalMarket(): GoalMarket {
  const [state, setState] = useState<GoalMarket>({
    configured: false,
    disabledReason: NO_POOL,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    getGoalQuote("buy", PROBE_AMOUNT)
      .then((quote) => {
        if (cancelled) return;
        setState({
          configured: !!quote.configured,
          disabledReason: NO_POOL,
          loading: false,
        });
      })
      .catch(() => {
        // A 404 means the engine predates the endpoint; anything else is transient. Either
        // way trading stays closed — quoting a swap we cannot price is the worse failure.
        if (!cancelled) {
          setState({ configured: false, disabledReason: UNREACHABLE, loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
