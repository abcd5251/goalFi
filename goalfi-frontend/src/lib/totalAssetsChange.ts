/**
 * The Total Assets 24h change (B6), as the engine actually sends it.
 *
 * `/profile/overview?wallet=` now carries a `totalAssets` block whose `change24h` is **platform
 * performance only** — it deliberately does not move when the user deposits USDC or places a
 * bet. It is `goalLeg + lpLeg + betsLeg`: $GOAL price movement on the current balance, NAV
 * movement on the current shares, and P&L from bets that settled in the last 24h.
 *
 * Three things about the wire format decide everything below.
 *
 * **The numbers are signed decimal strings, and "-0.00" is one of them.** The live payload
 * returns exactly that today. Parsed naively it becomes `-0`, and `-0 >= 0` is `true` in
 * JavaScript, so a flat day renders as a green "+$0.00" gain. Zero is neutral here for the same
 * reason it is neutral in `rateColor`: flat is not a gain, and a signed zero is still zero.
 *
 * **`change24h` can be null, and `percentage` can be null inside a non-null `change24h`** — the
 * latter when the platform-exposed base (tokens + LP + active bets) is zero, i.e. a wallet
 * holding only idle USDC. A dollar move with no meaningful base is still worth showing; a
 * percentage of nothing is not.
 *
 * **`percentage` is already a percent.** "0.60" means 0.6%, not 60%. Multiplying by 100 is the
 * obvious mistake and it would be off by two orders of magnitude on the most prominent figure
 * on the page.
 */

export interface TotalAssetsBreakdown {
  walletBalance: number | null;
  activeBets: number | null;
  lpPosition: number | null;
  tokenAssets: number | null;
  total: number | null;
}

export interface TotalAssetsChange {
  /** Signed USD move. Never `-0`. */
  absoluteUsd: number;
  /** Already a percentage (0.6 = 0.6%), or `null` when there is no base to divide by. */
  percentage: number | null;
  /** `true` when the move rounds to zero at the precision shown — render neutral, not green. */
  flat: boolean;
}

/** A signed decimal string to a number. `null` for anything unparseable, never 0. */
export function parseSignedDecimal(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  // Normalise -0 to 0 so no downstream comparison has to know about signed zero.
  return parsed === 0 ? 0 : parsed;
}

export function parseTotalAssets(block: unknown): TotalAssetsBreakdown | null {
  if (!block || typeof block !== "object") return null;
  const raw = block as Record<string, unknown>;
  return {
    walletBalance: parseSignedDecimal(raw.walletBalance),
    activeBets: parseSignedDecimal(raw.activeBets),
    lpPosition: parseSignedDecimal(raw.lpPosition),
    tokenAssets: parseSignedDecimal(raw.tokenAssets),
    total: parseSignedDecimal(raw.total),
  };
}

/**
 * `null` means "say nothing" — no badge, no placeholder zero. That covers a missing block, a
 * null `change24h`, and an unparseable amount. Every one of those is "we don't know", and the
 * 24h move on total assets is not a figure to guess at.
 */
export function parseChange24h(block: unknown): TotalAssetsChange | null {
  if (!block || typeof block !== "object") return null;
  const change = (block as Record<string, unknown>).change24h;
  if (!change || typeof change !== "object") return null;

  const raw = change as Record<string, unknown>;
  const absoluteUsd = parseSignedDecimal(raw.absoluteUsd);
  if (absoluteUsd === null) return null;

  const percentage = parseSignedDecimal(raw.percentage);

  return {
    absoluteUsd,
    percentage,
    // Both legs must round to zero before it is called flat: a $0.004 move on a tiny base can
    // still be a real percentage, and vice versa.
    flat: Math.abs(absoluteUsd) < 0.005 && (percentage === null || Math.abs(percentage) < 0.005),
  };
}
