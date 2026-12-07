import type { DividendDistribution } from "@/services/riskEngine";

/**
 * The most recent Line ② period, as Dashboard v9's "Lock boosted yield · this period" card
 * needs it: "$18.60 · 82% paid out · Annualized reference 9.2%".
 *
 * All three numbers come from one persisted distribution row (B5). None is derived from a live
 * rate, and that is the point — §5.6 computes an individual entitlement cap first, then checks
 * whether the pool covers every locked LP's entitlement, and pro-rates everyone down when it
 * does not. So "82% paid out" is a fact about that specific round, frozen at distribution time,
 * not a property of the LP or of the current pool.
 *
 * The annualized figure is deliberately called a *reference*. v9's own disclosure says it is
 * "annualized from this period's actual payout — not a stable guarantee", and it is the most
 * misreadable number on the card: it scales one week's haircut payout to a year, so it moves
 * with both Line ①'s performance and network-wide lock demand. It is only computed when the
 * round carries real period bounds — annualizing over a guessed window would invent precision.
 */

export interface BoostedYieldPeriod {
  /** What this LP was actually paid for the period. */
  paidUsd: number;
  /** §5.6 Step 1's cap — what they were owed before the pool check. Null on legacy rounds. */
  entitlementUsd: number | null;
  /** 0–100. Null when the round carries no haircut data. */
  paidOutPercent: number | null;
  /** True only when the engine says the pool was short and everyone was pro-rated. */
  prorated: boolean;
  periodStartUnix: number | null;
  periodEndUnix: number | null;
  /** Period length in days, from the round's own bounds. Null when they are missing. */
  periodDays: number | null;
  /**
   * The payout scaled to a year, as a decimal. Null unless the round has real bounds AND a
   * principal to measure against — a return needs a denominator, and this row has none of its
   * own, so the caller supplies it.
   */
  annualizedReference: number | null;
}

const DAY = 86_400;

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * Builds the card from the newest distribution.
 *
 * `principalUsd` is the LP's own position, used only for the annualized reference. Without it
 * the payout and the paid-out ratio still render — they need no denominator.
 */
export function boostedYieldPeriod(
  distributions: DividendDistribution[] | undefined,
  principalUsd?: number | null,
): BoostedYieldPeriod | null {
  if (!distributions || distributions.length === 0) return null;
  const latest = [...distributions].sort((a, b) => b.atUnix - a.atUnix)[0];
  if (!latest) return null;

  const start = finite(latest.periodStartUnix);
  const end = finite(latest.periodEndUnix);
  const periodDays = start !== null && end !== null && end > start ? (end - start) / DAY : null;

  const ratio = finite(latest.haircutRatio);
  // A ratio of exactly 1 means the pool covered everyone — that is "100% paid out", not a
  // missing value, so it is kept rather than folded into null.
  const paidOutPercent = ratio === null ? null : Math.min(100, Math.max(0, ratio * 100));

  const paidUsd = finite(latest.amountUsd) ?? 0;
  const principal = finite(principalUsd ?? null);
  const annualizedReference =
    periodDays !== null && periodDays > 0 && principal !== null && principal > 0
      ? (paidUsd / principal) * (365 / periodDays)
      : null;

  return {
    paidUsd,
    entitlementUsd: finite(latest.entitlementUsd),
    paidOutPercent,
    // Trust the engine's own flag over inferring one from the ratio: a round can be paid in
    // full at ratio 1 without a haircut, and inferring from `< 1` would misread a rounding tail.
    prorated: latest.haircutApplied === true,
    periodStartUnix: start,
    periodEndUnix: end,
    periodDays,
    annualizedReference,
  };
}

/** "12–19 Sep" — the window the payout covers, or null when the round has no bounds. */
export function formatPeriodRange(period: BoostedYieldPeriod): string | null {
  if (period.periodStartUnix === null || period.periodEndUnix === null) return null;
  const fmt = (unix: number) =>
    new Date(unix * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `${fmt(period.periodStartUnix)} – ${fmt(period.periodEndUnix)}`;
}

/**
 * Why the LP was not paid their full entitlement. Returns null when they were — an explanation
 * for something that did not happen is noise.
 *
 * This is v9's "Why 82%, not full" disclosure, and it has to name the cause: the shortfall is
 * network-wide demand exceeding the pool, not anything about this LP's own position.
 */
export function proratedExplanation(period: BoostedYieldPeriod): string | null {
  if (!period.prorated) return null;
  return (
    "Every locked LP's entitlement added up to more than the dividend pool held this period, " +
    "so everyone was paid the same proportion of what they were owed. Nothing was lost to you " +
    "specifically, and nobody reached their full entitlement."
  );
}
