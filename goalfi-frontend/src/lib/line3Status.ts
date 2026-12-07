import type { Line3StatusResponse } from "@/services/riskEngine";

/**
 * Reading Line ③'s program state out of `/esgoal/status` (Token doc §XII, §9.1.4).
 *
 * The panel's honesty problem is that the interesting states all look like zeroes. Today the
 * live engine reports `distributedTokens: 0` with ~523k tokens carried at epoch 5: the daily
 * accrual has been running for weeks and the 20% network-yield ceiling has clipped every
 * single day, so nothing has been distributed yet. Rendered naively that is indistinguishable
 * from "the program is broken", when in fact it is the cold-start behaviour §9.1.4 designs for
 * — "not wasted, not force-fed to current LPs".
 *
 * So the phase is derived explicitly, and each phase carries its own sentence. What is NOT
 * derived here: whether the program has genuinely started. `currentEpoch: 0` means either
 * "no start timestamp configured" or "the first week", and the payload cannot separate them —
 * so no copy claims a start date, and none claims the program is off.
 */

export type Line3Phase =
  /** Nothing distributed and nothing accruing — the program is not producing at all. */
  | "idle"
  /** Accruing daily, but the ceiling has clipped every day so far: carry up, distributed nil. */
  | "accruing"
  /** Distributing, with the ceiling still clipping part of the daily target. */
  | "throttled"
  /** Distributing the full daily target — the ceiling is not binding. */
  | "distributing"
  /** All 300M accounted for; §8.3's zero-emission era for Line ③. */
  | "exhausted";

export interface Line3View {
  phase: Line3Phase;
  /** One sentence naming the phase, written for an LP rather than an operator. */
  note: string;
  /** 0–100, clamped. Distribution progress across the whole 300M pool. */
  progressPercent: number;
  /** Green until the pool is mostly gone, then amber — §XII's green → yellow indicator. */
  progressTone: "green" | "amber";
  tiers: { key: "tier1" | "tier2" | "tier3"; label: string; consumed: number; cap: number }[];
  /** The wallet's accrued-but-unpublished tokens, or null when no wallet was passed. */
  pendingTokens: number | null;
}

/** §XII: the bar shifts colour as distribution nears its end. */
const AMBER_FROM_PERCENT = 75;

const NOTES: Record<Line3Phase, string> = {
  idle: "No token incentive is accruing right now.",
  accruing:
    "Accruing daily. Nothing has been distributed yet because the 20% network yield ceiling " +
    "has capped every day so far — the excess is carried forward, not lost.",
  throttled:
    "The 20% network yield ceiling is capping today's distribution. The remainder carries " +
    "forward and is released as the pool grows.",
  distributing: "Distributing the full daily target. Paid in weekly batches, then vested over 365 days.",
  exhausted: "Sub-Ledger A is fully distributed. Line ③ has ended; yield is now Lines ① and ② only.",
};

const consumedOf = (pool: { paidTokens?: number; distributedTokens?: number }) =>
  Number(pool.paidTokens ?? pool.distributedTokens ?? 0);

export function line3View(status: Line3StatusResponse): Line3View {
  const distributed = Number(status.distributedTokens ?? 0);
  const remaining = Number(status.remainingTokens ?? 0);
  const carried = Number(status.rate?.carriedTokens ?? 0);

  let phase: Line3Phase;
  if (remaining <= 0 && Number(status.pools?.totalTokens ?? 0) > 0) phase = "exhausted";
  else if (distributed <= 0) phase = carried > 0 ? "accruing" : "idle";
  else phase = carried > 0 ? "throttled" : "distributing";

  const rawProgress = Number(status.progressPercent);
  const progressPercent = Number.isFinite(rawProgress)
    ? Math.min(100, Math.max(0, rawProgress))
    : 0;

  return {
    phase,
    note: NOTES[phase],
    progressPercent,
    progressTone: progressPercent >= AMBER_FROM_PERCENT ? "amber" : "green",
    tiers: [
      {
        key: "tier1",
        label: "Tier 1 · first deposit",
        consumed: consumedOf(status.pools?.tier1 ?? { remainingTokens: 0, capTokens: 0 }),
        cap: Number(status.pools?.tier1?.capTokens ?? 0),
      },
      {
        key: "tier2",
        label: "Tier 2A · first lock",
        consumed: consumedOf(status.pools?.tier2 ?? { remainingTokens: 0, capTokens: 0 }),
        cap: Number(status.pools?.tier2?.capTokens ?? 0),
      },
      {
        key: "tier3",
        label: "Tier 3 · ongoing",
        consumed: consumedOf(status.pools?.tier3 ?? { remainingTokens: 0, capTokens: 0 }),
        cap: Number(status.pools?.tier3?.capTokens ?? 0),
      },
    ],
    pendingTokens:
      status.wallet && Number.isFinite(Number(status.wallet.pendingTokens))
        ? Number(status.wallet.pendingTokens)
        : null,
  };
}

/**
 * `300M`, `4.2M`, `523.3K`, `0` — pool sizes run to hundreds of millions, so full digits do
 * not fit the card.
 *
 * One decimal at every scale, with a trailing `.0` trimmed: rounding to whole units above 100
 * would print the daily rate and the carry as `175K` and `523K`, dropping the precision that
 * makes those two figures comparable day to day.
 */
export function formatPoolTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  const scaled = (value: number, suffix: string) => `${Number(value.toFixed(1))}${suffix}`;
  if (tokens >= 1_000_000) return scaled(tokens / 1_000_000, "M");
  if (tokens >= 1_000) return scaled(tokens / 1_000, "K");
  return tokens.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
