/**
 * Decimal-string ↔ bigint helpers for token amounts.
 *
 * The vault hooks get away with `BigInt(Math.round(value * 1e6))` because USDC
 * has 6 decimals and stays inside float precision. $GOAL and esGOAL have 18, so
 * that trick silently corrupts amounts — these parse the string directly.
 */

/** Parse a human decimal string (e.g. "12.5") into base units. Truncates excess precision. */
export function parseTokenAmount(input: string, decimals: number): bigint {
  const trimmed = input.trim();
  if (!trimmed) return 0n;
  if (!/^\d*\.?\d*$/.test(trimmed)) {
    throw new Error(`Invalid amount: ${input}`);
  }

  const [whole = "", fractionRaw = ""] = trimmed.split(".");
  const fraction = fractionRaw.slice(0, decimals).padEnd(decimals, "0");
  return BigInt(`${whole || "0"}${fraction}`);
}

/** Format base units as a human decimal string, trimming trailing zeros. */
export function formatTokenAmount(value: bigint, decimals: number, maxFractionDigits = 4): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const divisor = 10n ** BigInt(decimals);

  const whole = abs / divisor;
  const fraction = (abs % divisor).toString().padStart(decimals, "0").slice(0, maxFractionDigits).replace(/0+$/, "");

  const body = fraction ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${body}` : body;
}

/** Format base units with thousands separators, for display tiles. */
export function formatTokenDisplay(value: bigint, decimals: number, maxFractionDigits = 2): string {
  const plain = formatTokenAmount(value, decimals, maxFractionDigits);
  const [whole, fraction] = plain.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/**
 * Like `formatTokenDisplay`, but rounds half-up instead of truncating.
 *
 * Truncation is the right default for a *balance*: rounding 0.9999 up to "1.00" invites a
 * user to spend more than they hold. It is the wrong default for a derived statistic that
 * nobody spends — Multiplier Points accrue per-second off a rate whose 4th decimal is
 * meaningful, and truncating there renders 0.9863 as "0.98", visibly under the figure the
 * design (and the whitepaper's own arithmetic) states. Use this only for display-only
 * quantities; keep truncation for anything a Max button might fill in.
 */
export function formatTokenRounded(value: bigint, decimals: number, maxFractionDigits = 2): string {
  if (maxFractionDigits >= decimals) return formatTokenDisplay(value, decimals, maxFractionDigits);

  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals - maxFractionDigits);
  const rounded = ((abs + scale / 2n) / scale) * scale;

  const body = formatTokenDisplay(rounded, decimals, maxFractionDigits);
  return negative ? `-${body}` : body;
}

/** Apply a basis-point ratio to a base-unit amount (e.g. 3500 bps of 100 GOAL). */
export function applyBps(value: bigint, bps: number): bigint {
  return (value * BigInt(Math.round(bps))) / 10000n;
}

/** Render a bps value as a percent string, e.g. 3500 → "35%". */
export function bpsToPercent(bps: number, maxFractionDigits = 2): string {
  const pct = bps / 100;
  return `${Number(pct.toFixed(maxFractionDigits))}%`;
}

/**
 * Normalise what a user typed or pasted into an amount field to digits and at most one ".".
 *
 * A bare comma used to be stripped, so a European "1,5" became 15 — ten times the stake the
 * user meant. A single comma with at most two digits after it ("1,5", "1,25", "1,") is a
 * decimal separator; anything else ("5,000", "1,234,567") is a thousands separator and is
 * dropped. Spaces are dropped. Letters, signs and exponents are removed, never evaluated.
 */
export function normalizeDecimalInput(raw: string): string {
  const compact = raw.replace(/[\s\u00a0']/g, "");
  const commas = compact.split(",").length - 1;
  const asDecimal = commas === 1 && !compact.includes(".") && /^\d*,\d{0,2}$/.test(compact);
  const withDot = asDecimal ? compact.replace(",", ".") : compact.replace(/,/g, "");
  const cleaned = withDot.replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return `${cleaned.slice(0, firstDot + 1)}${cleaned.slice(firstDot + 1).replace(/\./g, "")}`;
}
