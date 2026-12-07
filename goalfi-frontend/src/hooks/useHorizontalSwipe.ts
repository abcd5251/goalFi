import { useRef, type TouchEvent } from "react";

/**
 * Horizontal swipe → next/previous item in a tab strip (Figma 2221:6697).
 *
 * The design asks for this on every section that has subtabs: Feed, Match,
 * Match Detail, Trade and Profile. Swiping past either end is a no-op rather
 * than a wrap, so the gesture cannot silently jump the user across the strip.
 *
 * Guards, in order of how often they fire:
 *   - a mostly-vertical drag is a scroll, not a swipe;
 *   - a short drag is a tap that wandered;
 *   - a multi-touch gesture is a pinch/zoom.
 *
 * Touch handlers only: a mouse drag on desktop is a text selection, and
 * hijacking it would break selecting the copy inside a tab.
 */
const MIN_DISTANCE_PX = 56;
/** How much more horizontal than vertical the drag has to be to count. */
const DIRECTION_RATIO = 1.6;

export interface SwipeHandlers {
  onTouchStart: (event: TouchEvent) => void;
  onTouchEnd: (event: TouchEvent) => void;
}

export function useHorizontalSwipe<T>({
  items,
  active,
  onChange,
  enabled = true,
}: {
  /** The tab strip, in display order. */
  items: readonly T[];
  active: T;
  onChange: (next: T) => void;
  enabled?: boolean;
}): SwipeHandlers {
  const start = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = (event: TouchEvent) => {
    if (!enabled || event.touches.length !== 1) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (event: TouchEvent) => {
    const origin = start.current;
    start.current = null;
    if (!origin || !enabled) return;
    // `changedTouches` is the lifted finger; `touches` is already empty here.
    const touch = event.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - origin.x;
    const dy = touch.clientY - origin.y;
    if (Math.abs(dx) < MIN_DISTANCE_PX) return;
    if (Math.abs(dx) < Math.abs(dy) * DIRECTION_RATIO) return;

    const index = items.indexOf(active);
    if (index === -1) return;
    // Swiping left (negative dx) advances, matching the content moving with the finger.
    const nextIndex = dx < 0 ? index + 1 : index - 1;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    onChange(items[nextIndex]);
  };

  return { onTouchStart, onTouchEnd };
}
