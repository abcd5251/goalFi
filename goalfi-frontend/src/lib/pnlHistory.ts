import { parseSignedDecimal } from "@/lib/totalAssetsChange";

/**
 * Betting P&L history (B7) — `GET /profile/pnl-history?window=&wallet=`, on the **risk engine**,
 * not matches-api. (The frontend board had it filed under matches-api for a week and probed the
 * wrong host, which is why it read as 404-forever.)
 *
 * `basis: "realized"` is the contract that matters: these are settled bets only, so an open
 * position that is currently winning contributes nothing. The caption has to say so, otherwise
 * a user with a big open bet reads the headline as their whole position.
 *
 * Two shapes in the live payload the chart has to survive:
 *
 * 1. **Points can share a timestamp.** Two bets settling in the same second produce two entries
 *    at the same `atUnix` (live: 1785873066 twice, 1785876966 twice). They are distinct events,
 *    so they must not be de-duplicated or averaged — the series is ordered by sequence, not by
 *    clock, and plotting it by index is what keeps both steps visible.
 * 2. **An empty window is a real answer.** `1W` today returns `realizedPnl: "0.00"`,
 *    `settledCount: 0`, `asOf: null`, `points: []`. That is "nothing settled this week", which
 *    is emphatically not "you broke even this week" — rendering $0.00 would state a result the
 *    user never had.
 */

export const PNL_WINDOWS = ["1D", "1W", "1M", "1Y", "All"] as const;
export type PnlWindow = (typeof PNL_WINDOWS)[number];

/**
 * What the window pills read on screen (Figma 2876:4178). The design speaks in days —
 * 7D, 30D — while the engine's `?window=` takes 1W and 1M, so the label is a presentation
 * detail and the wire value stays untouched.
 */
export const PNL_WINDOW_LABELS: Record<PnlWindow, string> = {
  "1D": "1D",
  "1W": "7D",
  "1M": "30D",
  "1Y": "1Y",
  All: "ALL",
};

export interface PnlPoint {
  atUnix: number;
  pnl: number;
}

export interface PnlHistory {
  window: PnlWindow;
  /** "realized" today. Surfaced so the caption can never drift from the engine's basis. */
  basis: string;
  realizedPnl: number;
  settledCount: number;
  asOf: number | null;
  points: PnlPoint[];
  /** No bets settled inside this window — distinct from a window that netted to zero. */
  empty: boolean;
}

export const isPnlWindow = (value: unknown): value is PnlWindow =>
  typeof value === "string" && (PNL_WINDOWS as readonly string[]).includes(value);

export function parsePnlHistory(payload: unknown, requested: PnlWindow): PnlHistory | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as Record<string, unknown>;

  const realizedPnl = parseSignedDecimal(raw.realizedPnl);
  if (realizedPnl === null) return null;

  const settledCount =
    typeof raw.settledCount === "number" && Number.isFinite(raw.settledCount)
      ? Math.max(0, Math.trunc(raw.settledCount))
      : 0;

  const points: PnlPoint[] = Array.isArray(raw.points)
    ? raw.points
        .map((point) => {
          if (!point || typeof point !== "object") return null;
          const entry = point as Record<string, unknown>;
          const atUnix = typeof entry.atUnix === "number" ? entry.atUnix : null;
          const pnl = parseSignedDecimal(entry.pnl);
          return atUnix !== null && Number.isFinite(atUnix) && pnl !== null ? { atUnix, pnl } : null;
        })
        .filter((point): point is PnlPoint => point !== null)
    : [];

  return {
    window: isPnlWindow(raw.window) ? raw.window : requested,
    basis: typeof raw.basis === "string" ? raw.basis : "realized",
    realizedPnl,
    settledCount,
    asOf: typeof raw.asOf === "number" && Number.isFinite(raw.asOf) ? raw.asOf : null,
    points,
    // Driven by the settled count, not by the amount: a window can genuinely net to $0.00 with
    // bets in it, and that is a different sentence from having none.
    empty: settledCount === 0,
  };
}

/**
 * The series the chart draws. `points` is already cumulative and oldest-first, so it is plotted
 * as-is — no running sum, which would square the totals.
 *
 * A leading zero is prepended so a single settlement still draws a line from "flat" to where it
 * landed, rather than one point the chart cannot render.
 */
export function pnlSeries(history: PnlHistory): number[] {
  if (history.points.length === 0) return [];
  return [0, ...history.points.map((point) => point.pnl)];
}

/** "17 settled" / "1 settled" / "no settled bets". */
export function settledCaption(history: PnlHistory): string {
  if (history.settledCount === 0) return "no settled bets";
  return `${history.settledCount} settled`;
}

/** "All" — the window the card showed before the selector worked, so nothing moves under a user. */
export const DEFAULT_PNL_WINDOW: PnlWindow = "All";
