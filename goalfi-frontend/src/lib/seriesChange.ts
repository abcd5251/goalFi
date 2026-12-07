/**
 * Percentage change over a dated series — the "% today" figures the CEO dashboard puts on the
 * token position and the LP position.
 *
 * Both are derived client-side from feeds that already exist (`/vault/goal-price-history` and
 * `/vault/nav-curve`), which is why they can ship without new backend work. The total-assets
 * delta cannot: it spans wallet, bets, LP and token, and nothing serves that history.
 *
 * The rule these helpers exist to enforce: a change figure is only honest when the series
 * genuinely reaches back over the period being claimed. The NAV curve is a settlement-event
 * series, so on a quiet testnet its newest and oldest points can be twelve hours apart — and
 * "−0.4% today" computed off a twelve-hour span is a made-up number wearing a day's label.
 * Both helpers return null in that case, and the cards print nothing rather than a guess.
 */

export interface DatedPoint {
  value: number;
  atUnix: number;
}

const DAY_SECONDS = 86_400;

/** Plain first→last change in percent. Null unless both ends are usable and the first is non-zero. */
export function percentChange(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return null;
  const first = clean[0];
  const last = clean[clean.length - 1];
  if (!(first > 0)) return null;
  return (last / first - 1) * 100;
}

/**
 * Change from the point closest to `spanSeconds` ago up to the newest point.
 *
 * Returns null unless the series actually spans the period: the baseline is the newest point
 * at or before the cutoff, so a series that only reaches back half the period has no baseline
 * and yields null instead of an exaggerated figure computed over the shorter span.
 */
export function changeOverSpan(
  points: DatedPoint[],
  spanSeconds: number = DAY_SECONDS,
  nowUnix: number = Math.floor(Date.now() / 1000),
): number | null {
  const clean = points
    .filter((p) => Number.isFinite(p?.value) && Number.isFinite(p?.atUnix))
    .sort((a, b) => a.atUnix - b.atUnix);
  if (clean.length < 2) return null;

  const latest = clean[clean.length - 1];
  const cutoff = nowUnix - spanSeconds;
  // The newest point at or before the cutoff — i.e. what the value was a period ago.
  let baseline: DatedPoint | undefined;
  for (const point of clean) {
    if (point.atUnix <= cutoff) baseline = point;
    else break;
  }
  if (!baseline || baseline.atUnix === latest.atUnix) return null;
  if (!(baseline.value > 0)) return null;

  return (latest.value / baseline.value - 1) * 100;
}

/** `+0.6%` / `-3.2%`, one decimal — the precision the dashboard's deltas use. */
export function formatChangePct(change: number | null): string | null {
  if (change === null || !Number.isFinite(change)) return null;
  return `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
}
