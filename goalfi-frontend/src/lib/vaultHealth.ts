/**
 * Safety Meter formatting for the Vault Health Dashboard.
 *
 * The risk-engine reports the Reserve Ratio (Platform Reserve / Active TVL) in basis
 * points — 30 bps on the live V6.2 vault, i.e. 0.30%. The dashboard used to round that
 * to a whole percent for both the dial and its label, so a real 0.30% reserve rendered
 * as "0%": "no reserve at all" rather than "a thin reserve". Keep the full precision.
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Parses the engine's pre-formatted `safetyMeter` string ("0.30%") or a raw number. */
export function parsePercent(value?: string | number | null): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = parseFloat((value ?? "").toString().replace("%", ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Reserve Ratio as a percentage, 0–100, decimals intact.
 *
 * `reserveRatioBps` (risk-engine V6.3) is the precise source; the `safetyMeter` string
 * is the fallback for backends that predate it. A reserve ratio is a safety claim, so
 * an unreachable API yields 0 — never an invented, reassuring number.
 */
export function reserveRatioPercent(
  reserveRatioBps?: number | null,
  safetyMeter?: string | number | null,
): number {
  if (typeof reserveRatioBps === "number" && Number.isFinite(reserveRatioBps)) {
    return clamp(reserveRatioBps / 100, 0, 100);
  }
  return clamp(parsePercent(safetyMeter), 0, 100);
}

/**
 * Dial label. Two decimals below 10% — the range where whole-percent rounding erased
 * the value entirely — and a whole percent above it, so the text still fits the 94px dial.
 */
export function formatReserveRatio(percent: number): string {
  return percent >= 10 ? `${Math.round(percent)}%` : `${percent.toFixed(2)}%`;
}
