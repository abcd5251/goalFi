/**
 * Scaled odds — the single representation of a price in this app.
 *
 * WHY THIS EXISTS
 * The odds rendered on screen were not the odds the payout came from: the API sent
 * full-precision float64 (2.7813…), the UI printed `toFixed(2)` ("2.78"), and the
 * payout multiplied the unrounded value — so "$100 at 2.78" showed a Potential of
 * $278.10. A user with a calculator could never reconcile it, and a 3-leg parlay
 * compounded three of those mismatches.
 *
 * The matches API now quantizes once, at the end of its pricing chain, and quotes
 * **integers scaled x1000** (2.78 -> 2780) — the same representation `placeBet.odds`
 * takes on-chain (uint256, decimal odds x1000). There is no second number anymore:
 * what is displayed IS what settles.
 *
 * THE THREE THINGS YOU MAY DO WITH A QUOTED PRICE
 *   1. Display  — `formatScaledOdds(2780)` -> "2.78". Integer division, never a float.
 *   2. Payout   — `payoutBaseUnits(stake, 2780)`, BigInt, mirroring the contract's
 *                 `stake * odds / 1000` exactly.
 *   3. Submit   — pass the integer straight to /sign-bet, unmodified.
 *
 * Anything else — in particular `odds / 1000` in JS float, or `Number(odds)` feeding
 * a payout — reintroduces the bug this module exists to remove. There is deliberately
 * no `toDecimalOdds()` export here: nothing in the frontend needs one.
 *
 * ROUNDING DIRECTION: truncate, never round-to-nearest. The platform must never quote
 * or pay above the computed price. Mirrors `toScaledOdds` in
 * goalfi-backend/matches-api/src/pricing-engine/math/odds-quantize.ts.
 */

/** Decimal odds are carried as uint256 scaled x1000 on-chain (`placeBet.odds`). */
export const ODDS_SCALE = 1000n;

/** 2dp display precision on the x1000 grid: every quoted price is a multiple of 10. */
export const ODDS_DISPLAY_STEP = 10n;

/** 1.01 floor, scaled. Mirrors MIN_ODDS_SCALED in the pricing engine. */
export const MIN_ODDS_SCALED = 1010;

/** USDC has 6 decimals; stakes and payouts are carried in those base units. */
export const USDC_DECIMALS = 6;

/**
 * A price as quoted: an integer, decimal odds x1000. Held as `number` because it
 * crosses the wire as a JSON integer and is always far inside Number.MAX_SAFE_INTEGER
 * (50.00 -> 50000). It becomes a BigInt the moment it touches money.
 */
export type ScaledOdds = number;

/** True for a legal quoted price: an integer at or above the 1.01 floor. */
export function isScaledOdds(value: unknown): value is ScaledOdds {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_ODDS_SCALED;
}

/**
 * Legacy decimal odds (2.78) -> scaled integer (2780), truncated to 2dp.
 *
 * Transitional only: it exists so a pre-quantization payload (or an endpoint the
 * backend sweep has not reached yet) still renders a price the payout can be derived
 * from, rather than "2.78" over "$278.13". Truncation direction matches the backend,
 * so a value converted here is never quoted above the computed price.
 *
 * The two steps are both load-bearing, exactly as in the backend:
 *  1. `Math.round(raw * 1e8)` absorbs binary64 noise — a naive `Math.floor(raw * 1000)`
 *     is one tick low for 2.01, stored as 2.00999999999999978.
 *  2. `Math.floor(… / 1e6) * 10` then truncates on the 2dp grid. Rounding to 3dp first
 *     would be wrong the other way: 2.7899 would survive as 2.79.
 */
export function decimalToScaledOdds(raw: number): ScaledOdds {
  if (!Number.isFinite(raw)) return MIN_ODDS_SCALED;
  const scaled = Math.floor(Math.round(raw * 1e8) / 1e6) * Number(ODDS_DISPLAY_STEP);
  return Math.max(scaled, MIN_ODDS_SCALED);
}

/**
 * Read an odds value off an API payload, returning null when it is not a usable price.
 *
 * Both representations are accepted so the frontend renders correctly on either side
 * of the backend's cutover, and they are unambiguous in practice: quoted odds live on
 * [1010, 50000] scaled, decimal odds on [1.01, 50.00]. Anything integral and >= 1010
 * is already scaled; anything else is a legacy decimal and gets truncated into the
 * scaled grid. A value below the 1.01 floor is not a tradeable price at all — reject
 * it rather than clamp, so a broken feed shows "Odds unavailable" instead of a
 * plausible-looking 1.01 button the user could stake on.
 */
export function coerceScaledOdds(value: unknown): ScaledOdds | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (Number.isInteger(value) && value >= MIN_ODDS_SCALED) return value;
  if (value >= 1.01 && value < 100) return decimalToScaledOdds(value);
  return null;
}

/**
 * Scaled odds -> the 2dp string the user reads. `2780` -> `"2.78"`.
 *
 * Integer arithmetic on purpose: this is the number the user checks with a calculator,
 * so it must be derived the same way the payout is, not through a float divide.
 */
export function formatScaledOdds(odds: unknown, fallback = "—"): string {
  if (typeof odds !== "number" || !Number.isFinite(odds)) return fallback;
  const truncated = Math.trunc(odds);
  if (truncated < 0) return fallback;
  const whole = Math.trunc(truncated / 1000);
  const hundredths = Math.trunc((truncated % 1000) / 10);
  return `${whole}.${String(hundredths).padStart(2, "0")}`;
}

/**
 * Combined parlay odds from already-quoted legs.
 *
 * Multiplies the values the user can see on each leg — not the hidden full-precision
 * ones — so "combined x stake" reconciles with both the per-leg display and the
 * contract. Truncation happens ONCE, on the final product: truncating between legs
 * would stack avoidable haircuts.
 *
 * Worked example: 2780 x 2140 x 1970 -> 11719 -> 11710 (11.71), and 11710 is what the
 * ticket is signed at. BigInt throughout — a 5-leg product overflows float64's exact
 * integer range (3000^5 = 2.4e17), where the backend's float implementation would
 * start dropping ticks.
 */
export function combineScaledOdds(legs: readonly ScaledOdds[]): ScaledOdds {
  if (legs.length === 0) return MIN_ODDS_SCALED;

  const product = legs.reduce<bigint>((acc, leg) => acc * BigInt(Math.trunc(leg)), 1n);
  // floor(floor(x / a) / b) === floor(x / (a * b)) for positive integers, so the
  // descale and the 2dp truncation collapse into one division.
  const divisor = ODDS_SCALE ** BigInt(legs.length - 1) * ODDS_DISPLAY_STEP;
  const truncated = Number((product / divisor) * ODDS_DISPLAY_STEP);

  return Math.max(truncated, MIN_ODDS_SCALED);
}

/**
 * Gross payout in USDC base units, mirroring the contract expression exactly:
 * `amount * odds / ODDS_SCALE`, integer division, truncating.
 *
 * Both operands are already integers, so this is the whole of the money math — there
 * is no rounding decision left to make and no float to lose a tick in.
 */
export function payoutBaseUnits(stakeBaseUnits: bigint, odds: ScaledOdds): bigint {
  return (stakeBaseUnits * BigInt(Math.trunc(odds))) / ODDS_SCALE;
}

/** Profit = payout − stake, in base units. Negative is impossible above the 1.00 floor. */
export function profitBaseUnits(stakeBaseUnits: bigint, odds: ScaledOdds): bigint {
  return payoutBaseUnits(stakeBaseUnits, odds) - stakeBaseUnits;
}

/**
 * A stake exactly as typed ("100", "12.5", "") -> USDC base units.
 *
 * The digits are read straight out of the string, so nothing is ever routed through a
 * float: "0.07" is 70000n, not `Math.round(0.07 * 1e6)`. Anything unparseable — a bare
 * ".", an empty field mid-typing — is 0n, which every caller already treats as "no
 * stake yet" rather than an error to surface.
 */
export function parseStakeBaseUnits(input: string): bigint {
  const trimmed = input.trim();
  if (!/^\d*\.?\d*$/.test(trimmed) || trimmed === "" || trimmed === ".") return 0n;

  const [whole = "", fractionRaw = ""] = trimmed.split(".");
  const fraction = fractionRaw.slice(0, USDC_DECIMALS).padEnd(USDC_DECIMALS, "0");
  return BigInt(`${whole || "0"}${fraction}`);
}

/**
 * A USDC amount that arrived from an API as a JSON float -> base units, truncated.
 *
 * Only for reading legacy payloads (settled bet history, the pre-BigInt profile
 * endpoints). Never use it on a stake the user typed — `parseStakeBaseUnits` reads that
 * string without a float in the middle. `toFixed(6)` fixes the binary64 representation
 * at USDC precision before the digits are taken, so 92.6574 is 92657400n rather than
 * whatever 92.65739999999999 truncates to.
 */
export function usdcFromNumber(value: number): bigint {
  if (!Number.isFinite(value)) return 0n;
  const negative = value < 0;
  const base = parseStakeBaseUnits(Math.abs(value).toFixed(USDC_DECIMALS));
  return negative ? -base : base;
}

/**
 * Base units -> a fixed-2dp money string, **truncated**.
 *
 * Never round up here. A payout of 92.657400 must read "$92.65": the user is credited
 * the full 92.657400, so showing less than they receive is safe, while "$92.66" would
 * promise a cent the vault never pays.
 */
export function formatBaseUnitsTruncated(
  value: bigint,
  decimals = USDC_DECIMALS,
  fractionDigits = 2,
  options: { grouping?: boolean } = {},
): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const divisor = 10n ** BigInt(decimals);

  const whole = (abs / divisor).toString();
  const fraction = (abs % divisor).toString().padStart(decimals, "0").slice(0, fractionDigits);

  const head = options.grouping === false ? whole : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = fractionDigits > 0 ? `${head}.${fraction.padEnd(fractionDigits, "0")}` : head;
  return negative ? `-${body}` : body;
}
