import { useEffect, useState } from "react";

/**
 * One process-wide 1 Hz clock instead of one `setInterval` per component.
 *
 * Countdown UI used to mount its own interval per list item, so an N-card Trade
 * list ran N timers and re-rendered N components every second. Subscribers here
 * share a single timer that only runs while at least one subscriber is mounted.
 */
type TickListener = (now: number) => void;

const listeners = new Set<TickListener>();
let timerId: number | null = null;
let sharedNow = Date.now();

function subscribe(listener: TickListener): () => void {
  listeners.add(listener);
  if (timerId === null) {
    timerId = window.setInterval(() => {
      sharedNow = Date.now();
      for (const notify of listeners) notify(sharedNow);
    }, 1000);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  };
}

/** Current wall-clock ms, refreshed once per second from a shared timer. */
export function useNowTick(enabled = true): number {
  const [value, setValue] = useState(sharedNow);

  useEffect(() => {
    if (!enabled) return;
    setValue(Date.now());
    return subscribe(setValue);
  }, [enabled]);

  return enabled ? value : sharedNow;
}

/**
 * Derive a value from the shared clock and re-render only when the derived
 * result actually changes — a card showing `"in 3h"` re-renders once an hour
 * instead of once a second.
 */
export function useNowDerived<T>(derive: (now: number) => T, enabled = true): T {
  const [value, setValue] = useState(() => derive(Date.now()));

  useEffect(() => {
    if (!enabled) return;
    setValue(derive(Date.now()));
    return subscribe((tick) => {
      const next = derive(tick);
      setValue((prev) => (Object.is(prev, next) ? prev : next));
    });
    // `derive` must be a pure function of `now`; re-subscribing on each render
    // would tear the shared timer down every frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return value;
}
