import { useEffect, useState } from "react";
import {
  getDividendPreview,
  getDividendRate,
  getPlatformApr,
  type DividendRateStats,
} from "@/services/riskEngine";
import { boostMultiplierFromM, formatBoost } from "@/lib/boostMultiplier";

/**
 * Line ② (Boosted Yield) for one wallet — the feed the $Goal tab used to em-dash.
 *
 * Three reads, because the engine splits them that way: `/vault/dividend-rate` for the
 * network inputs behind `R_lock`, `/vault/platform-apr` for Line ①'s rolling rate, and
 * `/vault/dividend-preview` for this wallet's `m` and capped entitlement. The preview
 * needs Line ①'s rate as a query parameter, so it is sequenced after the APR read.
 *
 * Every failure mode resolves to `unavailableReason`, never to a fabricated figure: an
 * LP sizes a four-year lock against this number, so a wrong one is worse than a blank.
 */

export type BoostedYield = {
  /** "1.80x", or null while unknown. */
  boost: string | null;
/**
   * The engine's ANNUAL Line ② entitlement in USDC, formatted. The card that renders it
   * says so — see YIELD_BASIS_NOTE.
   */
  boostedYield: string | null;
  /** The same figure unformatted, for callers that need the number rather than the string. */
  annualEntitlementUsd: number | null;
  /** The basis note to print under the figure, or null when there is no figure. */
  yieldBasisNote: string | null;
  /** §5.5 Step 3's FULL / PRO-RATED verdict, or undefined when the engine is silent. */
  prorated: boolean | undefined;
  /**
   * Why the boost chip is blank, or null when it is showing a figure. The two reasons are
   * separate because the blockers are: the boost needs a price, the yield needs a period
   * basis — and a card that states the wrong blocker is the bug this whole module avoids.
   */
  boostUnavailableReason: string | null;
  /** Why the per-period USDC figure is blank. Non-null today; see YIELD_PERIOD_UNKNOWN. */
  yieldUnavailableReason: string | null;
  stats: DividendRateStats | null;
  /** `0.6 / R_effective` from the engine — the input the lock sheets project against. */
  factor: number | null;
  /** This wallet's LP principal in USD, per the engine's own ledger. */
  principalUsd: number | null;
  loading: boolean;
};

const NO_PRICE = "Awaiting $GOAL price feed.";
const NO_FEED = "Awaiting the boosted-yield feed from the risk engine.";
/**
 * The entitlement's basis, stated on the card.
 *
 * `/vault/dividend-preview` returns `entitlementUsd = principal × Line① rolling rate ×
 * 1.5 × (m−0.4)/0.6`, and Line ①'s rate is *annualized* (the endpoint documents it as a
 * "rolling annualized rate"). So `entitlementUsd` is an ANNUAL entitlement, while LP Setup
 * V1.7 §IV pays it out in weekly batches (Tuesdays 02:00 UTC, above a 5 USDC threshold).
 *
 * The card is therefore labelled "annualized" and carries this note, rather than the
 * figure being divided into a per-period number the engine never published. A true
 * per-period figure needs §5.5 Step 3's pool-sufficiency pass — the same backend work
 * that would populate the FULL / PRO-RATED badge.
 */
export const YIELD_BASIS_NOTE =
  "Annualized entitlement — a cap, not a promise. Paid in weekly batches once it clears 5 " +
  "USDC. If every locked LP's entitlement together exceeds that period's dividend pool, " +
  "all of them are pro-rated down (§5.6).";

const EMPTY: BoostedYield = {
  boost: null,
  boostedYield: null,
  annualEntitlementUsd: null,
  yieldBasisNote: null,
  prorated: undefined,
  boostUnavailableReason: NO_FEED,
  yieldUnavailableReason: NO_FEED,
  stats: null,
  factor: null,
  principalUsd: null,
  loading: false,
};

/** Two decimals, thousands-separated — the shape every other USDC figure uses. */
function formatUsdc(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function useBoostedYield(address: `0x${string}` | undefined): BoostedYield {
  const [state, setState] = useState<BoostedYield>({ ...EMPTY, loading: !!address });

  useEffect(() => {
    if (!address) {
      setState(EMPTY);
      return;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true }));

    (async () => {
      try {
        const [rate, apr] = await Promise.all([getDividendRate(), getPlatformApr()]);
        if (cancelled) return;

        // The clamp on `R_lock` is the one place the $GOAL price genuinely survives, so
        // without a price the engine's `m` is not trustworthy and the design's disabled
        // boost treatment is the correct render.
        const priced = Number.isFinite(rate.stats?.goalUsdPrice) && rate.stats.goalUsdPrice > 0;

        // Line ①'s rolling rate for the engine's default window; `windows` carries nulls
        // for windows with too little history to annualize.
        const line1Rate = apr.windows?.[apr.defaultWindow];
        if (!Number.isFinite(line1Rate as number)) {
          setState({ ...EMPTY, stats: rate.stats, loading: false });
          return;
        }

        /**
         * Clamped at zero before it is sent. `/vault/dividend-preview` rejects a negative
         * `line1Rate` with a 400 — a validation rule written when the pool was assumed to be
         * profitable — and Line ① is currently −3.10%, so the whole Rewards section went dark:
         * boost multiplier, entitlement and payout period all rendered as "—". Found by walking
         * the signed-in dashboard; no test could have caught it, because the engine only refuses
         * the request once the pool is actually losing money.
         *
         * Zero is the honest substitute, not a workaround. Line ② accelerates Line ①'s yield, so
         * a negative base has nothing to accelerate and the entitlement is genuinely $0 either
         * way. What the clamp recovers is `m`, which is a function of the wallet's own lock
         * weight rather than of the rate, and is therefore worth showing regardless.
         *
         * Filed as RE-10: the engine should accept a negative rate and return a zero
         * entitlement, rather than refusing to answer.
         */
        const preview = await getDividendPreview(address, Math.max(0, line1Rate as number));
        if (cancelled) return;

        const multiplier = priced ? boostMultiplierFromM(preview.m) : undefined;
        const annualEntitlementUsd = Number.isFinite(preview.entitlementUsd)
          ? preview.entitlementUsd
          : null;

        setState({
          boost: multiplier === undefined ? null : formatBoost(multiplier),
          boostedYield: annualEntitlementUsd === null ? null : formatUsdc(annualEntitlementUsd),
          annualEntitlementUsd,
          yieldBasisNote: annualEntitlementUsd === null ? null : YIELD_BASIS_NOTE,
          prorated: preview.prorated,
          boostUnavailableReason: multiplier === undefined ? NO_PRICE : null,
          yieldUnavailableReason: annualEntitlementUsd === null ? NO_FEED : null,
          stats: rate.stats,
          factor: Number.isFinite(rate.factor) ? rate.factor : null,
          principalUsd: Number.isFinite(preview.principalUsd) ? preview.principalUsd : null,
          loading: false,
        });
      } catch {
        // A 404 means the engine predates these endpoints; anything else is a transient
        // failure. Both render the same honest blank rather than a stale or invented figure.
        if (!cancelled) setState({ ...EMPTY, loading: false });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [address]);

  return state;
}
