import { useEffect, useRef, useState } from "react";

/**
 * The Profit / Loss plot — Figma 2876:4192.
 *
 * The geometry is taken straight off the design's exported vector rather than guessed:
 *
 * - 120px tall, with the baseline on y = 119 drawn as a 0.5px dashed rule at 20% white
 * - a solid 1px left axis at x = 0.5, and 0.5px gridlines every 30px up from the baseline
 * - 3.5px ticks along the bottom every 30px, in #9FBAD4
 * - a 1px line with a gradient area under it fading to transparent at the baseline
 * - 2.5px radius dots, stroked #1B3034, on the highest and lowest points, each carrying a
 *   value badge
 *
 * The width is measured rather than stretched. `preserveAspectRatio="none"` would scale the
 * viewBox horizontally and take the stroke widths and the circular dots with it, so the SVG
 * is drawn in real pixels at whatever width the card gives it.
 */

const HEIGHT = 120;
/** Baseline, gridline pitch and tick pitch all come off the exported vector. */
const BASELINE = 119;
const PITCH = 30;
const TOP = 41.5;
const AXIS_X = 0.5;

/** Enough of a Catmull-Rom pass to read like the design's spline instead of a sawtooth. */
export function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x} ${points[0].y}`;

  let path = `M${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return path;
}

export function PnlAreaChart({
  values,
  lineColor,
  areaColor,
  label,
  formatValue,
  showValueBadges = true,
  badgeFromIndex = 0,
}: {
  values: number[];
  /** The stroke. #D4FF00 in the design; a loss switches it to the loss tone. */
  lineColor: string;
  /** Top stop of the area gradient — it fades to transparent at the baseline. */
  areaColor: string;
  label: string;
  formatValue: (value: number) => string;
  /** Off under privacy mode, where the badges would print the amounts the mask hides. */
  showValueBadges?: boolean;
  /** First point eligible for a value badge — lets a synthetic leading point go unlabelled. */
  badgeFromIndex?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const measure = () => setWidth(node.clientWidth);
    measure();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const right = Math.max(width - 2.5, AXIS_X + 1);

  const points = values.map((value, index) => ({
    value,
    x:
      values.length === 1
        ? right
        : AXIS_X + 1 + (index / (values.length - 1)) * (right - AXIS_X - 1),
    y: TOP + (1 - (value - min) / range) * (BASELINE - 0.5 - TOP),
  }));

  const line = smoothPath(points);
  const area = points.length
    ? `${line} L${points[points.length - 1].x} ${BASELINE - 0.5} L${points[0].x} ${BASELINE - 0.5} Z`
    : "";

  // Gridlines climb from the baseline at the same 30px pitch as the ticks.
  const gridlines: number[] = [];
  for (let y = BASELINE - PITCH; y > 0; y -= PITCH) gridlines.push(y);

  const ticks: number[] = [];
  for (let x = PITCH + 0.5; x <= right; x += PITCH) ticks.push(x);

  const labelled = points.slice(Math.min(badgeFromIndex, Math.max(points.length - 1, 0)));
  const peak = labelled.reduce((best, point) => (point.value > best.value ? point : best), labelled[0]);
  const trough = labelled.reduce((best, point) => (point.value < best.value ? point : best), labelled[0]);
  const badges = showValueBadges && labelled.length > 1 && peak !== trough ? [peak, trough] : [];

  return (
    <div ref={ref} className="relative h-[120px] w-full" role="img" aria-label={label}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="pnl-area" x1="0" y1={TOP} x2="0" y2={BASELINE - 0.5} gradientUnits="userSpaceOnUse">
              <stop stopColor={areaColor} />
              <stop offset="1" stopColor={areaColor} stopOpacity="0" />
            </linearGradient>
          </defs>

          {gridlines.map((y) => (
            <line
              key={y}
              x1={AXIS_X + 0.56}
              y1={y}
              x2={right}
              y2={y}
              stroke="#F1F9FF"
              strokeOpacity="0.2"
              strokeWidth="0.5"
            />
          ))}
          <path
            d={`M${AXIS_X + 0.56} ${BASELINE}H${right}`}
            stroke="#F1F9FF"
            strokeOpacity="0.2"
            strokeWidth="0.5"
            strokeLinecap="round"
            strokeDasharray="2 2"
          />
          <path
            d={`M${AXIS_X} ${BASELINE - 0.37}L${AXIS_X} ${AXIS_X}`}
            stroke="#F1F9FF"
            strokeOpacity="0.2"
            strokeLinecap="round"
          />
          {ticks.map((x) => (
            <line key={x} x1={x} y1={HEIGHT} x2={x} y2={HEIGHT - 3.5} stroke="#9FBAD4" strokeLinecap="round" />
          ))}

          <path d={area} fill="url(#pnl-area)" fillOpacity="0.5" />
          <path d={line} stroke={lineColor} />

          {badges.map((point) => (
            <circle
              key={`${point.x}-${point.y}`}
              cx={point.x}
              cy={point.y}
              r="2.5"
              fill={lineColor}
              stroke="#1B3034"
            />
          ))}
        </svg>
      )}

      {width > 0 &&
        badges.map((point) => (
          <div
            key={`badge-${point.x}-${point.y}`}
            className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full items-center rounded-[4px] bg-[#0B151F] px-1.5 py-1"
            style={{
              // Clamped so a badge on the first or last point stays inside the card.
              left: Math.min(Math.max(point.x, 34), Math.max(width - 34, 34)),
              top: Math.max(point.y - 6, 18),
            }}
          >
            <span className="whitespace-nowrap text-center font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#F1F9FF]">
              {formatValue(point.value)}
            </span>
          </div>
        ))}
    </div>
  );
}
