/**
 * Parlay leg management utilities: the allowed leg counts and the progressive status
 * messaging built from them.
 */

import { combineScaledOdds, payoutBaseUnits, type ScaledOdds } from "@/lib/odds";

/**
 * A parlay's leg count. Only the counts in `getAllowedParlayLegCounts()` can be signed.
 */
export type ParlaySize = number;

export interface ParlayStatus {
  /** Current number of legs added */
  legCount: number;
  /** Whether the parlay is ready to confirm */
  isReady: boolean;
  /** Whether the largest allowed count has been reached */
  isMaxReached: boolean;
  /** Nearest allowed count at or above the current one */
  targetSize: ParlaySize;
  /** Legs remaining to reach the current target */
  legsRemaining: number;
  /** User-facing status message */
  message: string;
  /** Primary CTA label */
  ctaLabel: string;
  /** Whether the CTA should navigate to Trade */
  shouldNavigateToTrade: boolean;
}

/**
 * The launch rule (Kami, 2026-09-16): exactly 3 or 5 legs. It is config on the signer
 * (`PARLAY_ALLOWED_LEGS`, risk-engine `parlay-legs.ts`), and the parlay spec asks that
 * widening it never needs a frontend redeploy — so every count, limit and message here
 * derives from one set, and `setAllowedParlayLegCounts` is the single place a served
 * value lands. Nothing serves it yet; until something does, this default must match the
 * signer's, or the UI offers a ticket the signer then refuses.
 */
export const DEFAULT_PARLAY_LEG_COUNTS: readonly ParlaySize[] = [3, 5];

/** The signer's own floor: a one-leg "parlay" is a single with the wrong flag. */
const SIGNER_MIN_LEGS = 2;

let allowedLegCounts: readonly ParlaySize[] = DEFAULT_PARLAY_LEG_COUNTS;
const listeners = new Set<() => void>();

/**
 * Replace the allowed counts, sanitised the way the signer sanitises its env value:
 * integers of 2 or more, de-duplicated and sorted, and anything unusable falls back to
 * the launch rule rather than to "nothing allowed" or "everything allowed".
 */
export function setAllowedParlayLegCounts(counts: unknown): readonly ParlaySize[] {
  const parsed = Array.isArray(counts)
    ? counts.map(Number).filter((n) => Number.isInteger(n) && n >= SIGNER_MIN_LEGS)
    : [];
  const unique = [...new Set(parsed)].sort((a, b) => a - b);
  const next = unique.length > 0 ? unique : DEFAULT_PARLAY_LEG_COUNTS;
  if (next.join(",") !== allowedLegCounts.join(",")) {
    allowedLegCounts = next;
    listeners.forEach((listener) => listener());
  }
  return allowedLegCounts;
}

/**
 * The launch rule (Kami, 2026-10-08): parlays open 1X2, over/under and handicap; correct
 * score joins once singles launch it. Served by `GET /parlay/config` (`parlayAllowedMarkets`),
 * so a market is opened without a redeploy. Until it is served this must match the
 * engine's default.
 */
export const DEFAULT_PARLAY_MARKETS: readonly string[] = ["MATCH_ODDS_1X2", "OVER_UNDER", "HANDICAP"];

let allowedMarkets: readonly string[] = DEFAULT_PARLAY_MARKETS;

/** Replace the allowed markets; anything unusable falls back to the launch rule. */
export function setAllowedParlayMarkets(markets: unknown): readonly string[] {
  const parsed = Array.isArray(markets)
    ? markets.filter((m): m is string => typeof m === "string" && m.trim() !== "").map((m) => m.trim().toUpperCase())
    : [];
  allowedMarkets = parsed.length > 0 ? [...new Set(parsed)] : DEFAULT_PARLAY_MARKETS;
  return allowedMarkets;
}

export function isParlayMarketAllowed(marketTypeKey: string): boolean {
  return allowedMarkets.includes(marketTypeKey);
}

export function getAllowedParlayLegCounts(): readonly ParlaySize[] {
  return allowedLegCounts;
}

/** For `useSyncExternalStore` — see `useParlayLegCounts`. */
export function subscribeParlayLegCounts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function minParlayLegs(): ParlaySize {
  return allowedLegCounts[0];
}

export function maxParlayLegs(): ParlaySize {
  return allowedLegCounts[allowedLegCounts.length - 1];
}

/** "3 or 5", "2, 3, 4 or 5" — the signer's own phrasing for its rejection message. */
export function describeAllowedParlayLegCounts(counts: readonly ParlaySize[] = allowedLegCounts): string {
  return counts.length === 1
    ? String(counts[0])
    : `${counts.slice(0, -1).join(", ")} or ${counts[counts.length - 1]}`;
}

/** The smallest allowed count strictly above `legCount`, or null past the largest. */
function nextAllowedAbove(legCount: number, counts: readonly ParlaySize[]): ParlaySize | null {
  return counts.find((count) => count > legCount) ?? null;
}

/**
 * Build the full parlay status for a given leg count.
 */
export function getParlayStatus(legCount: number): ParlayStatus {
  const counts = allowedLegCounts;
  const max = counts[counts.length - 1];
  const isReady = counts.includes(legCount);
  const isMaxReached = legCount >= max;
  const nextTarget = nextAllowedAbove(legCount, counts);
  const targetSize: ParlaySize = isReady ? legCount : nextTarget ?? max;
  const legsRemaining = Math.max(0, targetSize - legCount);

  let message: string;
  let ctaLabel: string;
  let shouldNavigateToTrade = false;

  if (legCount <= 0) {
    message = "Add legs to build your parlay.";
    ctaLabel = "Add Legs";
  } else if (isReady) {
    message =
      nextTarget === null
        ? `${legCount}-leg parlay ready! Go to Trade to confirm.`
        : `${legCount}-leg parlay ready! Go to Trade to confirm or add ${nextTarget - legCount} more for a ${nextTarget}-leg parlay.`;
    ctaLabel = "Go to Trade";
    shouldNavigateToTrade = true;
  } else if (nextTarget === null) {
    message = `Maximum ${max} legs reached. Go to Trade to confirm your parlay.`;
    ctaLabel = "Go to Trade";
    shouldNavigateToTrade = true;
  } else {
    const toNext = nextTarget - legCount;
    const after = nextAllowedAbove(nextTarget, counts);
    message =
      `${legCount} leg${legCount === 1 ? "" : "s"} added. Add ${toNext} more to complete a ${nextTarget}-leg parlay` +
      (after === null ? "." : `, or ${after - legCount} more for a ${after}-leg parlay.`);
    ctaLabel = `Add ${toNext} More`;
  }

  return {
    legCount,
    isReady,
    isMaxReached,
    targetSize,
    legsRemaining,
    message,
    ctaLabel,
    shouldNavigateToTrade,
  };
}

/**
 * Check if adding another leg would exceed the maximum.
 */
export function canAddLeg(legCount: number): boolean {
  return legCount < maxParlayLegs();
}

/**
 * Combined odds from the legs' quoted prices, scaled x1000.
 *
 * Both the legs and the result are `ScaledOdds`. Truncation happens once, on the
 * product, so the combined figure reconciles with a user multiplying the per-leg
 * numbers on screen — that reconciliation is the whole point, see `src/lib/odds.ts`.
 */
export function computeCombinedOdds(legs: { odds: ScaledOdds }[]): ScaledOdds {
  return combineScaledOdds(legs.map((leg) => leg.odds));
}

/**
 * Potential payout in USDC base units — `stake * odds / 1000`, exactly as the vault
 * computes it. Both arguments are integers, so nothing here can round.
 */
export function computePayout(stakeBaseUnits: bigint, combinedOdds: ScaledOdds): bigint {
  return payoutBaseUnits(stakeBaseUnits, combinedOdds);
}

/**
 * Only the allowed counts are signable: the risk-engine rejects any other count after the
 * user has committed a stake, so e.g. a 4-leg cart under the 3-or-5 rule must not reach
 * /sign-bet.
 */
export function isSignableParlayLegCount(legCount: number): boolean {
  return allowedLegCounts.includes(legCount);
}
