import { useCallback, useEffect, useState } from "react";

/**
 * The shared 76px chart frame of the Active NAV (Figma 2748:5132) and $GOAL Price (2769:5368)
 * cards, taken off the design's exported vector:
 *
 * - a solid 1px left axis at x = 0.5, 20% white
 * - 0.5px gridlines at y = 15 and y = 45, 20% white
 * - a 0.5px dashed (2 2) baseline at y = 75, 20% white
 * - seven 4px ticks along the bottom, evenly spaced across the width, in #9FBAD4
 *
 * Both cards draw it at whatever width the card gives them rather than scaling a fixed
 * viewBox: `preserveAspectRatio="none"` would stretch the strokes and turn the dots into
 * ellipses on anything but a 390px phone.
 */
export const CHART_HEIGHT = 76.25;
export const CHART_BASELINE = 75;
const GRIDLINES = [15.006, 45.008];
const TICK_COUNT = 7;
/** Width used before the first measurement (and in jsdom, which has no layout). */
export const FALLBACK_CHART_WIDTH = 332;

/**
 * The rendered width of a container, re-measured whenever it resizes.
 *
 * A callback ref rather than an object ref: the charts render a loading or empty note first
 * and only mount the plot once data arrives, and a mount-time effect would never see it.
 */
export function useMeasuredWidth<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  const ref = useCallback((next: T | null) => setNode(next), []);
  return [ref, width || FALLBACK_CHART_WIDTH] as const;
}

/** The right-hand end of the gridlines and baseline for a given chart width. */
export const chartRight = (width: number) => width - 0.25;

export function ChartAxes({ width }: { width: number }) {
  const right = chartRight(width);
  const tickPitch = (width - 3) / (TICK_COUNT - 1);
  return (
    <g>
      {GRIDLINES.map((y) => (
        <line key={y} x1={1.06} y1={y} x2={right} y2={y} stroke="#F1F9FF" strokeOpacity="0.2" strokeWidth="0.5" />
      ))}
      <path
        d={`M1.06 ${CHART_BASELINE}H${right}`}
        stroke="#F1F9FF"
        strokeOpacity="0.2"
        strokeWidth="0.5"
        strokeLinecap="round"
        strokeDasharray="2 2"
      />
      <path d="M0.5 74.5L0.5 0.5" stroke="#F1F9FF" strokeOpacity="0.2" strokeLinecap="round" />
      {Array.from({ length: TICK_COUNT }, (_, i) => {
        const x = 0.56 + i * tickPitch;
        return (
          <line key={i} x1={x} y1={76.25} x2={x} y2={72.25} stroke="#9FBAD4" strokeLinecap="round" />
        );
      })}
    </g>
  );
}
