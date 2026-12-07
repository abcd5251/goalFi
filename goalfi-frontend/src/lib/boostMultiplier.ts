/**
 * Boosted Yield acceleration — Whitepaper §5.5.
 *
 * §5.5's individual weight, verbatim:
 *
 *   R_lock      = (network-wide veGOAL + MPs USD value) / LP Equity Value
 *   R_effective = max(5%, min(25%, R_lock))
 *   Factor      = 0.6 / R_effective
 *   m           = min(1, 0.4 + Factor × (individual veGOAL+MPs USD value / principal))
 *
 * Then §5.5 Step 2 caps the entitlement at `1.5 ×` Line ①'s rate at full lock, which with
 * Line ①'s own `1×` is the platform's headline "2.5× acceleration". So the multiplier a
 * card shows runs 1.0x (unlocked, m = 0.4) → 2.5x (fully locked, m = 1.0).
 *
 * ── The $GOAL price mostly cancels ───────────────────────────────────────────────────
 *
 * Writing P for the $GOAL price, W for veGOAL+MPs in *token* units, E for LP Equity Value
 * and p for principal, the unclamped case is:
 *
 *   m = 0.4 + [0.6·E / (W_net·P)] × (W_ind·P / p)
 *     = 0.4 + 0.6 × (E/p) × (W_ind / W_net)
 *
 * P appears in both the Factor's denominator and the individual-weight numerator, so it
 * drops out. Inside the band, the boost is a pure ratio of *token* weights against a ratio
 * of *USD* balances, and no price feed is required.
 *
 * The price survives in exactly one place: the clamp. Evaluating
 * `R_effective = max(5%, min(25%, W_net·P/E))` needs P to decide which regime applies, and
 * once the clamp binds, `Factor` freezes at a constant (12 at the 5% floor, 2.4 at the 25%
 * ceiling) and the surviving `W_ind·P/p` term keeps the price. The floor is the likely
 * early-protocol regime, when little is locked network-wide — so this is a real dependency,
 * not a theoretical one.
 *
 * ── Where the inputs come from now ───────────────────────────────────────────────────
 *
 * This module once documented `W_net` — network-wide veGOAL **plus MPs** — as having no
 * source, and every caller rendered the design's em-dash. The risk-engine has since
 * shipped `/vault/dividend-rate`, which publishes `totalVeSupply`, `totalMps`,
 * `goalUsdPrice` and `lpEquityUsd` together, and `/vault/dividend-preview`, which returns
 * `m` for one wallet already clamped. Both blockers named above are answered.
 *
 * So the live path reads the engine's `m` via `boostMultiplierFromM` (see
 * `hooks/useBoostedYield.ts`) rather than re-deriving §5.5 here. The client-side
 * `boostWeightM` / `boostMultiplier` below stay as the offline reference implementation
 * and back the lock sheets' *projected* multiplier, where the user has typed an amount
 * the engine has not seen and cannot price.
 *
 * The em-dash remains the render whenever a feed is genuinely absent — an LP sizes a
 * four-year lock against this number, so a blank beats a guess.
 */

/** Token-denominated weights (veGOAL + MPs) and USD-denominated balances. */
export type BoostInputs = {
  /** This wallet's veGOAL + MPs, in token units (18 decimals' worth, as a number). */
  individualWeight?: number;
  /** Network-wide veGOAL + MPs, in token units. No source yet — see the module note. */
  networkWeight?: number;
  /** This wallet's LP principal in USD (gUSDC equity is already USD-denominated). */
  principalUsd?: number;
  /** `Vault.lpEquityValue()` in USD. */
  lpEquityValueUsd?: number;
  /** $GOAL price in USD. Needed only to resolve the clamp — see the module note. */
  goalPriceUsd?: number;
};

/** The floor and ceiling §5.5 clamps `R_lock` to before deriving `Factor`. */
const R_EFFECTIVE_MIN = 0.05;
const R_EFFECTIVE_MAX = 0.25;

/** `m` runs 0.4 (no participation) → 1.0 (full lock). */
const M_FLOOR = 0.4;
const M_CEILING = 1;

/** Boosted Yield alone reaches 1.5× Line ①'s rate at full lock (§5.5 Step 2). */
const MAX_BOOST_OVER_BASE = 1.5;

/** Which side of §5.5's clamp the network currently sits on. */
export type BoostRegime = "interior" | "floor" | "ceiling";

export type BoostWeight = {
  /** §5.5 Step 1's `m`, in [0.4, 1.0]. */
  m: number;
  regime: BoostRegime;
  /** True when `m` was derived without needing the $GOAL price (the interior case). */
  priceIndependent: boolean;
};

/**
 * §5.5 Step 1's `m`, or `undefined` when an input has no source.
 *
 * Exported separately from the display multiplier because Step 2's entitlement formula
 * needs `m` itself, not the 1.0–2.5x presentation of it.
 */
export function boostWeightM({
  individualWeight,
  networkWeight,
  principalUsd,
  lpEquityValueUsd,
  goalPriceUsd,
}: BoostInputs): BoostWeight | undefined {
  const required = [individualWeight, networkWeight, principalUsd, lpEquityValueUsd];
  if (required.some((v) => v === undefined) || !required.every((v) => Number.isFinite(v))) {
    return undefined;
  }
  // No principal means no LP position, and §5.3 makes locking LP-only — there is no
  // meaningful weight to report, and the divisions below would be divide-by-zero.
  if (principalUsd! <= 0 || lpEquityValueUsd! <= 0 || networkWeight! <= 0) return undefined;

  // The clamp is the only place the price survives, so the regime cannot be established
  // without it. Guessing "interior" would silently overstate the boost for every wallet
  // whenever the network sits at the floor, which is the likely early-protocol state.
  if (goalPriceUsd === undefined || !Number.isFinite(goalPriceUsd) || goalPriceUsd <= 0) {
    return undefined;
  }

  const rLock = (networkWeight! * goalPriceUsd) / lpEquityValueUsd!;
  const regime: BoostRegime =
    rLock < R_EFFECTIVE_MIN ? "floor" : rLock > R_EFFECTIVE_MAX ? "ceiling" : "interior";

  let m: number;
  if (regime === "interior") {
    // P cancels — see the module note.
    m = M_FLOOR + 0.6 * (lpEquityValueUsd! / principalUsd!) * (individualWeight! / networkWeight!);
  } else {
    const factor = 0.6 / (regime === "floor" ? R_EFFECTIVE_MIN : R_EFFECTIVE_MAX);
    m = M_FLOOR + factor * ((individualWeight! * goalPriceUsd) / principalUsd!);
  }

  return {
    m: Math.min(M_CEILING, m),
    regime,
    priceIndependent: regime === "interior",
  };
}

/**
 * The 1.0x–2.5x acceleration figure the cards display, or `undefined` when unknowable.
 *
 * `undefined` is the expected result in this deployment — see the module note.
 */
export function boostMultiplier(inputs: BoostInputs): number | undefined {
  const weight = boostWeightM(inputs);
  if (weight === undefined) return undefined;
  return 1 + MAX_BOOST_OVER_BASE * ((weight.m - M_FLOOR) / (1 - M_FLOOR));
}

/**
 * A *projected* multiplier for the lock sheets, which quote a boost for an amount the
 * user has typed but not yet committed.
 *
 * The added weight lands in both the individual and the network totals — locking does not
 * dilute everyone else while leaving the network unchanged.
 */
export function projectedBoostMultiplier(
  inputs: BoostInputs,
  addedWeight: number,
): number | undefined {
  if (
    inputs.individualWeight === undefined ||
    inputs.networkWeight === undefined ||
    !Number.isFinite(addedWeight)
  ) {
    return undefined;
  }
  return boostMultiplier({
    ...inputs,
    individualWeight: inputs.individualWeight + addedWeight,
    networkWeight: inputs.networkWeight + addedWeight,
  });
}

/**
 * The disclaimer Token doc §5.1 makes mandatory beside any "up to 2.5x" figure.
 *
 * 2.5x is a ceiling, not a promise: §5.6 Step 2 compares the sum of every locked LP's
 * entitlement against Line ②'s actual pool, and if demand exceeds it *everyone* is
 * pro-rated down and nobody reaches the ceiling. The spec is explicit that the figure
 * must never be shown without this, so it lives as one constant shared by every surface
 * that quotes a boost.
 */
export const BOOST_PRORATA_NOTE =
  "The lock boost is a ceiling, not a guarantee: up to 1.5x extra (2.5x in total), pro-rated " +
  "down if the dividend pool can't cover every lock.";

/** `2.10x`, or the design's em-dash when there is no source. */
export function formatBoost(multiplier: number | undefined): string {
  if (multiplier === undefined || !Number.isFinite(multiplier)) return "—";
  return `${multiplier.toFixed(2)}x`;
}

/**
 * The 1.0x–2.5x display multiplier from §5.5 Step 1's `m` alone.
 *
 * The risk-engine now computes `m` itself (`/vault/dividend-preview`), so the frontend
 * takes its answer rather than re-deriving the clamp and the weight ratios above. That
 * keeps one implementation of the maths on the side that owns the ledger, and it is why
 * `boostWeightM`'s "returns undefined today" note no longer describes the live path —
 * the module's own inputs are still unsourced client-side, but they no longer have to be.
 */
export function boostMultiplierFromM(m: number | undefined | null): number | undefined {
  if (typeof m !== "number" || !Number.isFinite(m)) return undefined;
  const clamped = Math.min(M_CEILING, Math.max(M_FLOOR, m));
  return 1 + MAX_BOOST_OVER_BASE * ((clamped - M_FLOOR) / (1 - M_FLOOR));
}

/**
 * A projected `m` built on the risk-engine's own `Factor`, for the lock sheets.
 *
 * The sheets quote a boost for an amount the user has typed but not committed, which the
 * engine has never seen — so `/vault/dividend-preview` cannot answer it. Rather than
 * re-deriving the clamp client-side (which needs `R_lock`, and therefore an LP-equity
 * figure the frontend does not own), this reuses the `factor` the engine publishes on
 * `/vault/dividend-rate`. The projection then sits on exactly the same basis as the live
 * multiplier the $Goal card shows, so the two can never disagree — and both improve
 * together if the engine's inputs are corrected.
 *
 * `weightTokens` is the wallet's veGOAL + MPs *after* the pending action, not a delta:
 * a re-lock recomputes the whole veGOAL balance rather than adding to it, so passing an
 * increment would double-count the existing position.
 *
 * §5.5 Step 1 with the network term already folded into `factor`:
 *   m = min(1, 0.4 + factor x (individual veGOAL+MPs USD value / principal))
 */
export function projectedBoostFromFactor({
  factor,
  weightTokens,
  goalUsdPrice,
  principalUsd,
}: {
  /** `0.6 / R_effective`, from `/vault/dividend-rate`. */
  factor: number | undefined;
  /** Projected veGOAL + MPs after the pending lock, in token units. */
  weightTokens: number | undefined;
  goalUsdPrice: number | undefined;
  /** This wallet's LP principal in USD. Locking is LP-only, so zero means no projection. */
  principalUsd: number | undefined;
}): number | undefined {
  const inputs = [factor, weightTokens, goalUsdPrice, principalUsd];
  if (inputs.some((v) => typeof v !== "number" || !Number.isFinite(v))) return undefined;
  if (principalUsd! <= 0 || goalUsdPrice! <= 0 || weightTokens! < 0) return undefined;

  const m = Math.min(M_CEILING, M_FLOOR + factor! * ((weightTokens! * goalUsdPrice!) / principalUsd!));
  return boostMultiplierFromM(m);
}
