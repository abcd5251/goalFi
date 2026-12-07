/**
 * Active NAV — a step chart over the engine's real settlement points.
 *
 * Replaces NavSparkline, which drew a hardcoded 47-point curve that only ever rose and had to
 * be watermarked "Illustrative trend" because it was not vault history at all. The points here
 * come from `/vault/nav-curve`, so the plot is now evidence for the Platform APR figure beside
 * it (APR spec §3.4) rather than decoration.
 *
 * Step, not line, is a correctness requirement (spec §3.3): NAV moves only at the instant a
 * match settles and is flat in between. Interpolating between two settlements would tell the
 * user NAV drifts continuously, which is false. So each point holds its level until the next
 * settlement jumps it, and the final level runs flat to the right edge because that is the NAV
 * right now.
 *
 * The pool is young — the live engine serves two points, and every window returns both because
 * both fall inside even the shortest one; the engine does clip to the window cutoff (api-issues
 * #5), the windows just haven't diverged yet — so the sparse states are the states
 * users will actually see for months, and they are rendered deliberately rather than as a
 * broken-looking chart.
 */

import { formatNav as formatNavValue } from "@/lib/lpNav";
import { navTrend, rateColor, RATE_NEGATIVE } from "@/lib/aprWindows";
import { CHART_HEIGHT, ChartAxes, useMeasuredWidth } from "@/components/dashboard/ChartAxes";

export interface NavPoint {
  nav: number;
  atUnix: number;
}

interface NavStepChartProps {
  points: NavPoint[];
  /** Hide numeric labels when privacy mode is on. */
  masked?: boolean;
  /** True while the curve is being fetched. */
  loading?: boolean;
  /** Non-null when the fetch failed. */
  unavailableReason?: string | null;
  /** The selected window, so the empty copy can name it. */
  window?: string;
  /** "Now", in unix seconds — the right edge of the plot. Injectable for tests. */
  nowUnix?: number;
}

/**
 * Geometry off Figma 2751:5170, in the 76px frame's coordinates. The highest level sits on
 * y = 24 and the lowest on y = 68, so the step never touches the gridline band's edges, and
 * the area under it runs 10px past the dashed baseline to fade out just above the caption.
 */
const PLOT_LEFT_X = 0.5;
const LEVEL_TOP_Y = 24;
const LEVEL_BOTTOM_Y = 68;
const FILL_BOTTOM_Y = 85.5;
/** Clear space between a marker's centre and its value pill (2748:5154 / 2748:5156). */
const LABEL_GAP = 9;
/** A pill reads "$1.049" at 10px semibold plus 6px padding a side — ~45px wide. */
const LABEL_WIDTH = 45;

/**
 * The smallest level span, in USDC per gUSDC. Without a floor, two settlements 0.0006 apart
 * would fill the full plot height and read as a violent swing. A 1-cent floor keeps a small
 * real move looking small, while a move the size of the design's (1.040 → 1.049) still uses
 * most of the band.
 */
const MIN_LEVEL_SPAN = 0.01;

const CenteredNote = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-[76px] w-full items-center justify-center px-2">
    <p className="text-center font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
      {children}
    </p>
  </div>
);

const formatNav = (nav: number) => `$${formatNavValue(nav)}`;

export const NavStepChart = ({
  points,
  masked = false,
  loading = false,
  unavailableReason = null,
  nowUnix,
}: NavStepChartProps) => {
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();

  if (loading && points.length === 0) return <CenteredNote>Loading NAV history…</CenteredNote>;
  if (unavailableReason) return <CenteredNote>{unavailableReason}</CenteredNote>;

  const sorted = [...points].sort((a, b) => a.atUnix - b.atUnix);

  if (sorted.length === 0) {
    return (
      <CenteredNote>
        No settlements in this window yet — NAV moves only when a match settles.
      </CenteredNote>
    );
  }

  const plotRightX = width - 2.5;

  const navs = sorted.map((p) => p.nav);
  const dataMin = Math.min(...navs);
  const dataMax = Math.max(...navs);
  const span = Math.max(dataMax - dataMin, MIN_LEVEL_SPAN);
  const mid = (dataMin + dataMax) / 2;
  const levelFor = (value: number) =>
    LEVEL_BOTTOM_Y - ((value - (mid - span / 2)) / span) * (LEVEL_BOTTOM_Y - LEVEL_TOP_Y);

  /**
   * Time runs from the first settlement to NOW, not to the last settlement. The latest level
   * is the NAV right now, so it owns the stretch from its settlement to the right edge; ending
   * the axis on the last settlement would squash that level to zero width.
   */
  const firstAt = sorted[0].atUnix;
  const lastAt = sorted[sorted.length - 1].atUnix;
  const endAt = Math.max(nowUnix ?? Date.now() / 1000, lastAt);
  const timeSpan = endAt - firstAt;
  const xFor = (unix: number) =>
    timeSpan > 0
      ? PLOT_LEFT_X + ((unix - firstAt) / timeSpan) * (plotRightX - PLOT_LEFT_X)
      : PLOT_LEFT_X;

  // Step-after (spec §3.3): hold each level until the next settlement, then jump. NAV only
  // moves at the instant a match settles; interpolating would say it drifts, which is false.
  const segments: string[] = [`M ${xFor(firstAt)} ${levelFor(sorted[0].nav)}`];
  for (let i = 1; i < sorted.length; i += 1) {
    const x = xFor(sorted[i].atUnix);
    segments.push(`L ${x} ${levelFor(sorted[i - 1].nav)}`);
    segments.push(`L ${x} ${levelFor(sorted[i].nav)}`);
  }
  segments.push(`L ${plotRightX} ${levelFor(sorted[sorted.length - 1].nav)}`);
  const path = segments.join(" ");
  const area = `${path} L ${plotRightX} ${FILL_BOTTOM_Y} L ${xFor(firstAt)} ${FILL_BOTTOM_Y} Z`;

  /**
   * The design's lime step over a green wash (2751:5170) — unless the window lost money. The
   * curve keeps the loss colour the Platform APR figure uses, with the same rounding rule, so a
   * red APR tile never sits beside a lime chart describing the same period. A single
   * settlement has no direction and takes the design's colours.
   */
  const trend = navTrend(sorted);
  const falling = trend !== null && rateColor(trend) === RATE_NEGATIVE;
  const lineColor = falling ? RATE_NEGATIVE : "#D4FF00";
  const fillTop = falling ? RATE_NEGATIVE : "#00E676";
  const fillBottom = falling ? RATE_NEGATIVE : "#008042";

  /**
   * Markers on the highest and lowest levels, where each one starts, with the value in a pill
   * to its left (2748:5154 / 2748:5156). A flat window has one level, so one marker — on the
   * latest settlement, since that is the NAV now.
   */
  const peak = sorted.reduce((best, p) => (p.nav > best.nav ? p : best), sorted[0]);
  const trough = sorted.reduce((best, p) => (p.nav < best.nav ? p : best), sorted[0]);
  const markers = dataMax > dataMin ? [peak, trough] : [sorted[sorted.length - 1]];

  return (
    <div ref={ref} className="relative w-full" style={{ height: CHART_HEIGHT }}>
      <svg
        width={width}
        height={CHART_HEIGHT}
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        fill="none"
        overflow="visible"
        className="block"
        role="presentation"
      >
        <defs>
          <linearGradient id="nav-area" x1="0" y1={LEVEL_TOP_Y + 1} x2="0" y2={FILL_BOTTOM_Y + 0.5} gradientUnits="userSpaceOnUse">
            <stop stopColor={fillTop} />
            <stop offset="1" stopColor={fillBottom} stopOpacity="0" />
          </linearGradient>
        </defs>

        <ChartAxes width={width} />

        <path d={area} fill="url(#nav-area)" fillOpacity="0.5" stroke="none" />
        <path data-series="nav" d={path} stroke={lineColor} strokeWidth={1} strokeLinejoin="miter" />

        {markers.map((point) => (
          <circle
            key={`marker-${point.atUnix}-${point.nav}`}
            cx={xFor(point.atUnix)}
            cy={levelFor(point.nav)}
            r={2.5}
            fill={lineColor}
            stroke="#1B3034"
          />
        ))}
      </svg>

      {markers.map((point) => {
        const x = xFor(point.atUnix);
        // Left of the marker as designed; flipped right when the pill would leave the card.
        const onLeft = x - LABEL_GAP - LABEL_WIDTH >= 0;
        return (
          <div
            key={`label-${point.atUnix}-${point.nav}`}
            className="pointer-events-none absolute flex -translate-y-1/2 items-center rounded-[4px] bg-[#0B151F] px-1.5 py-1"
            style={
              onLeft
                ? { right: width - (x - LABEL_GAP), top: levelFor(point.nav) + 2 }
                : { left: x + LABEL_GAP, top: levelFor(point.nav) + 2 }
            }
          >
            <span className="whitespace-nowrap text-center font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#F1F9FF]">
              {masked ? "••••" : formatNav(point.nav)}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export default NavStepChart;
