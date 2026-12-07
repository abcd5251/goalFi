import { CHART_HEIGHT, ChartAxes, useMeasuredWidth } from "./ChartAxes";
import { smoothPath } from "./PnlAreaChart";

/**
 * The $GOAL Price plot — Figma 2849:7740 (Frame 504 over Group 85).
 *
 * A smooth 1px line over a wash of the same series fading to transparent, on the shared 76px
 * frame. Off the exported vector: the highest point sits at y = 0.5 and the lowest at
 * y = 54.5, and the wash runs from the top of the frame to y = 77.5.
 */
const TOP_Y = 0.5;
const BOTTOM_Y = 54.5;
const FILL_BOTTOM_Y = 77.5;
const LEFT_X = 0.39;

export function FinancialLineChart({
  values,
  color,
  label,
}: {
  values: number[];
  /** The stroke — #D4FF00 in the design; a loss switches it to the loss tone. */
  color: string;
  label: string;
}) {
  const [ref, width] = useMeasuredWidth<HTMLDivElement>();

  if (values.length < 2) {
    return (
      <div className="flex h-[76px] items-center justify-center px-4 text-center font-oxanium text-[10px] text-[#9FBAD4]">
        Waiting for at least two historical points.
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const right = width - 3.67;
  const points = values.map((value, index) => ({
    x: LEFT_X + (index / (values.length - 1)) * (right - LEFT_X),
    // A flat series sits mid-band rather than pinned to the top.
    y: range > 0 ? TOP_Y + (1 - (value - min) / range) * (BOTTOM_Y - TOP_Y) : (TOP_Y + BOTTOM_Y) / 2,
  }));
  const line = smoothPath(points);
  const area = `${line} L${right} ${FILL_BOTTOM_Y} L${LEFT_X} ${FILL_BOTTOM_Y} Z`;
  // The design pairs a lime stroke with a green wash; a loss paints both in its own tone.
  const fill = color === "#D4FF00" ? "#00E676" : color;

  return (
    <div ref={ref} className="w-full" style={{ height: CHART_HEIGHT }} role="img" aria-label={label}>
      <svg
        width={width}
        height={CHART_HEIGHT}
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        fill="none"
        overflow="visible"
        className="block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="goal-price-area" x1="0" y1={TOP_Y} x2="0" y2={FILL_BOTTOM_Y} gradientUnits="userSpaceOnUse">
            <stop stopColor={fill} />
            <stop offset="1" stopColor={fill} stopOpacity="0" />
          </linearGradient>
        </defs>
        <ChartAxes width={width} />
        <path d={area} fill="url(#goal-price-area)" fillOpacity="0.5" />
        <path d={line} stroke={color} />
      </svg>
    </div>
  );
}
