import type { EsGoalTierParams } from "@/services/riskEngine";

/**
 * Turning `/esgoal/params` into copy an LP can act on (Token doc §9.1.2–9.1.3).
 *
 * Until this endpoint existed the frontend could state the *condition* for a Tier 1 / 2A award
 * but never the amount, because every threshold, rate and cap is env-tunable and §VII calls all
 * of them provisional. Now the numbers arrive with the rest of the payload, so they can be
 * shown — with two things this module exists to enforce.
 *
 * **1. Tier 2A's headline rate is not reachable at Tier 2A's minimum.** The award is
 * `min(locked × termCoefficient(term) × rate, cap)`, and the 1-year coefficient is 0.35. So the
 * 5% headline becomes 1.75% at a 1-year lock: $500 locked for 1 year earns $8.75, not $25.
 * Printing "5%" beside "$500, 1 year" would quote a rate that combination cannot earn. Every
 * tier therefore carries a worked example priced at its OWN minimum, and a scaling note
 * whenever the headline needs a longer term than the minimum.
 *
 * **2. `provisional` is not decoration.** §VII has not settled these values, so they are
 * current settings rather than commitments, and the copy says so.
 */

export interface TierOffer {
  key: "tier1" | "tier2";
  /** The qualifying rule. Safe before any award exists; never promises an outcome. */
  headline: string;
  /** What the MINIMUM qualifying position actually earns, in money. */
  example: string | null;
  /** Set only when the headline rate needs more than the minimum term to reach. */
  scalingNote: string | null;
}

const money = (value: number): string =>
  `$${value.toLocaleString(undefined, {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** Trims a percentage to at most two decimals without forcing a trailing `.00`. */
const pct = (value: number): string => `${Number(value.toFixed(2))}%`;

/**
 * The shortest lock term that earns the full headline rate, i.e. the first coefficient of 1.
 * Returns null when the table has no full-rate term, in which case no scaling claim is made.
 */
function fullRateTerm(coefficients: Record<string, number>): number | null {
  const terms = Object.keys(coefficients)
    .map(Number)
    .filter((term) => Number.isFinite(term))
    .sort((a, b) => a - b);
  for (const term of terms) {
    if (coefficients[String(term)] >= 1) return term;
  }
  return null;
}

export function tier1Offer(params: EsGoalTierParams): TierOffer {
  const t = params.tier1;
  return {
    key: "tier1",
    // A flat rate with no coefficient, so the headline IS achievable at the minimum.
    headline: `Deposit ${money(t.minDepositUsd)} or more on your first deposit and earn ${pct(
      t.ratePct,
    )} of it in esGOAL, up to ${money(t.capUsd)}.`,
    example:
      t.example && t.example.awardUsd > 0
        ? `A ${money(t.example.depositUsd)} first deposit earns ${money(t.example.awardUsd)}.`
        : null,
    scalingNote: null,
  };
}

export function tier2Offer(params: EsGoalTierParams): TierOffer {
  const t = params.tier2A;
  const example = t.example;
  // The rate the minimum combination actually earns, not the headline.
  const effectivePct =
    example && example.lockedUsd > 0 ? (example.awardUsd / example.lockedUsd) * 100 : null;
  const fullTerm = fullRateTerm(t.termCoefficients ?? {});

  return {
    key: "tier2",
    // "up to", because the coefficient means most terms earn less than the headline.
    headline: `Lock ${money(t.minLockUsd)} or more for ${t.minTermYears}+ year${
      t.minTermYears === 1 ? "" : "s"
    } on your first lock and earn up to ${pct(t.ratePct)} in esGOAL, up to ${money(
      t.capUsd,
    )} — scaled by how long you lock for.`,
    example:
      example && example.awardUsd > 0
        ? `${money(example.lockedUsd)} locked for ${example.termYears} year${
            example.termYears === 1 ? "" : "s"
          } earns ${money(example.awardUsd)}${
            effectivePct === null ? "" : ` — that's ${pct(effectivePct)}, not ${pct(t.ratePct)}`
          }.`
        : null,
    scalingNote:
      fullTerm !== null && fullTerm > t.minTermYears
        ? `The full ${pct(t.ratePct)} needs a ${fullTerm}-year lock.`
        : null,
  };
}

export function tierOffer(params: EsGoalTierParams, tier: "tier1" | "tier2"): TierOffer {
  return tier === "tier1" ? tier1Offer(params) : tier2Offer(params);
}

/**
 * The §VII caveat, shown wherever a figure from this endpoint is. Short on purpose — it sits
 * under a number, not in a disclosure panel.
 */
export const PROVISIONAL_NOTE = "Current programme settings — still being calibrated, so they can change.";

/** Whether the caveat applies at all. An engine that omits the flag is treated as provisional. */
export const isProvisional = (params: EsGoalTierParams | null | undefined): boolean =>
  params?.provisional !== false;
