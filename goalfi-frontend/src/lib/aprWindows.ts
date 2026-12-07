/**
 * Window vocabulary and formatting shared by the Platform APR tile and the Active NAV chart.
 *
 * APR spec §3.2 is explicit that the two selectors are INDEPENDENT and that their option sets
 * differ: the NAV chart offers Real-time, the APR figure does not. Annualizing a NAV movement
 * that happened seconds ago yields an exaggerated number with no meaning, so "realtime" is
 * only ever used to show raw NAV movement.
 */

/**
 * 90D was added engine-side on 2026-09-14 alongside NAV-history alerting, and it is the window
 * Token §XIII names as a candidate basis for Line ①'s rolling rate (7 / 30 / 90d). It sits
 * between 30D and 1Y so the APR selector reads shortest-to-longest.
 *
 * The NAV chart does NOT offer it: Figma 2748:5118 gives that row exactly five 36px pills
 * (LIVE / 7D / 30D / 1Y / ALL) so it shares one line with the card title, and a sixth pushed
 * the row past it on a 390px phone.
 */
export const NAV_WINDOWS = ["realtime", "7D", "30D", "1Y", "All"] as const;
export const APR_WINDOWS = ["7D", "30D", "90D", "1Y", "All"] as const;

export type NavWindow = (typeof NAV_WINDOWS)[number];
export type AprWindow = (typeof APR_WINDOWS)[number];

/** Spec §3.2: both selectors default to 30D. */
export const DEFAULT_NAV_WINDOW: NavWindow = "30D";
export const DEFAULT_APR_WINDOW: AprWindow = "30D";

/** "realtime" is the only window whose wire value isn't already display-ready. */
export const windowLabel = (window: string): string =>
  window === "realtime" ? "Real-time" : window;

/**
 * Spec §3.2 wants a "high volatility, for reference only" note next to the 7D figure, and
 * treats 30D / 1Y / All as the stable primary references. The engine also volunteers its own
 * verdict via `volatileWindows`, which wins when present — it knows how much history it has.
 */
export const isVolatileWindow = (
  window: string,
  volatileWindows: string[] | undefined,
): boolean => (volatileWindows ? volatileWindows.includes(window) : window === "7D");

export const VOLATILITY_NOTE = "High volatility — for reference only";

/**
 * Spec §3.4 / §4.6: every APR figure must state its basis, because the same pool produces
 * wildly different numbers across windows and users cannot otherwise tell them apart.
 */
export const aprBasisLabel = (window: AprWindow): string =>
  `Platform APR (${window}, annualized)`;

/**
 * A decimal rate to a percentage string. The engine sends 2.5588898528719315 for what is
 * 255.89% — a young pool genuinely annualizes that high, so the figure is NOT clamped. Two
 * decimals matches every other percentage on the Profile screen.
 */
export const formatRatePct = (rate: number): string => `${(rate * 100).toFixed(2)}%`;

/**
 * Colour for a rate, by sign — brand green for a gain, brand red for a loss.
 *
 * Both APR tiles used to paint every rate `#00E676` unconditionally. That was invisible while
 * the testnet vault only ever reported gains, and stopped being invisible the moment
 * `/vault/your-apr` went live and returned −28.78%: a loss rendered in the gain colour, as the
 * largest number on the LP card. The digits carried a minus sign, but nobody reads the sign
 * when the colour has already told them the answer.
 *
 * Zero is deliberately neutral rather than green — "flat" is not a gain, and rounding a tiny
 * negative to `0.00%` should not repaint it as one.
 */
export const RATE_POSITIVE = "#00E676";
export const RATE_NEGATIVE = "#EA1955";
export const RATE_NEUTRAL = "#F1F9FF";

export const rateColor = (rate: number | null | undefined): string => {
  if (typeof rate !== "number" || !Number.isFinite(rate)) return RATE_NEUTRAL;
  // Compare on the ROUNDED figure so the colour always agrees with the digits shown:
  // -0.00004 renders as "0.00%", and painting that red would read as a loss that isn't there.
  const shown = Number((rate * 100).toFixed(2));
  if (shown > 0) return RATE_POSITIVE;
  if (shown < 0) return RATE_NEGATIVE;
  return RATE_NEUTRAL;
};

/**
 * Spec §3.3: the "as of" label means "time of the most recent match settlement", not a daily
 * batch time. Unix seconds in, local short time out.
 */
export const formatAsOf = (unixSeconds: number | null | undefined): string | null => {
  if (!Number.isFinite(unixSeconds as number) || (unixSeconds as number) <= 0) return null;
  const date = new Date((unixSeconds as number) * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

/**
 * Spec §3.2 / AC6: when the pool has been live for less than a year the Year window must be
 * greyed out rather than showing a figure extrapolated from a few weeks of data. The engine
 * signals exactly this by sending `windows["1Y"] === null`, so "no rate" is the disabled test
 * for every window — no separate pool-age lookup needed.
 */
export const isWindowDisabled = (
  window: string,
  windows: Record<string, number | null> | undefined,
): boolean => !Number.isFinite(windows?.[window] as number);

/**
 * §3.2's first bullet, for the NAV chart: "if the pool has been live for less than a year, the
 * Year option should be greyed out". The pool-age signal is the same one AC6 uses — the engine
 * reporting no 1Y rate — but it may only ever disable 1Y here. The chart's other windows,
 * Real-time included, are not in the APR payload at all and must never be greyed off it.
 */
export const isNavWindowDisabled = (
  window: string,
  aprWindows: Record<string, number | null> | undefined,
): boolean => window === "1Y" && isWindowDisabled("1Y", aprWindows);

/**
 * AC6's fallback: if the selected window has no data, drop to All specifically — not to
 * "whatever happens to be first" — rather than render a blank or a forced figure. Returns the
 * window that should actually be displayed.
 */
export const resolveAprWindow = (
  requested: AprWindow,
  windows: Record<string, number | null> | undefined,
): AprWindow => {
  if (!isWindowDisabled(requested, windows)) return requested;
  if (!isWindowDisabled("All", windows)) return "All";
  return APR_WINDOWS.find((w) => !isWindowDisabled(w, windows)) ?? requested;
};

/**
 * Surface tint for a rate, by sign — the container half of `rateColor`.
 *
 * Both APR tiles were painted onto a fixed `rgba(0,230,118,0.1)` green wash. Colouring the
 * digits by sign fixed the number and left the card around it still saying "gain": at −6.05%
 * the tile read as a green card with a red number in it, which is a mixed signal at the exact
 * moment the LP needs an unambiguous one.
 *
 * Neutral is a plain light wash rather than a third hue — flat is not an event.
 */
export const SURFACE_POSITIVE = "rgba(0,230,118,0.1)";
export const SURFACE_NEGATIVE = "rgba(234,25,85,0.1)";
export const SURFACE_NEUTRAL = "rgba(241,249,255,0.06)";

export const rateSurface = (rate: number | null | undefined): string => {
  // Share `rateColor`'s rounding so the card and its number can never disagree.
  switch (rateColor(rate)) {
    case RATE_POSITIVE:
      return SURFACE_POSITIVE;
    case RATE_NEGATIVE:
      return SURFACE_NEGATIVE;
    default:
      return SURFACE_NEUTRAL;
  }
};

/**
 * The net move across a NAV series — first settlement to last — as a fraction of where it
 * started, so the curve can be coloured the same way the rate beside it is.
 *
 * The chart drew its stroke, fill and settlement dots in `#00E676` unconditionally. That was
 * invisible while NAV only ever rose; live NAV now falls (1.014696 → 1.013811 over 7D) and a
 * descending curve in the gain colour is the same defect the APR tiles had, one component over.
 *
 * Returns `null` for a series too short to have a move. That is not zero: one settlement has no
 * direction, and painting it neutral is honest where painting it green is a claim.
 */
export const navTrend = (points: { nav: number }[]): number | null => {
  if (points.length < 2) return null;
  const first = points[0]?.nav;
  const last = points[points.length - 1]?.nav;
  if (!Number.isFinite(first) || !Number.isFinite(last) || first === 0) return null;
  return (last - first) / first;
};

/**
 * The one line a negative rate needs on the card face.
 *
 * Token §12.1's full disclosure lives in each tile's info tooltip, which is the right home for
 * the method, the window and the volatility warning — but it has to be tapped. A negative
 * headline is a question the LP asks the instant they see it, and answering it only behind an
 * (i) leaves the largest number on the screen unexplained. Live today: Platform APR −3.10%.
 *
 * Shown only while the figure is negative. A positive rate needs no inline gloss, and adding
 * one to every state would just be noise the eye learns to skip — which would also teach it to
 * skip this.
 */
export const PLATFORM_APR_LOSS_NOTE =
  "Over this window the pool paid out more than it took in, so the share price fell. NAV moves " +
  "when a match settles, not on a schedule.";

export const YOUR_APR_LOSS_NOTE =
  "Your position is worth less than you put in. Base yield follows the pool's share price, so " +
  "it falls with it; lock boosted yield is paid to your wallet separately and never goes below " +
  "zero.";

/** Whether a rate should carry the inline loss note — the rounded sign, as everywhere else. */
export const isLossRate = (rate: number | null | undefined): boolean =>
  rateColor(rate) === RATE_NEGATIVE;
