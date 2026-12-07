import type { ParlayLeg } from "@/types/domain";

const KEY = "goalfi.parlayCart.v1";
/** A slip older than this is stale: prices and kickoffs have moved on. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function loadParlayCart(): ParlayLeg[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const { savedAt, legs } = JSON.parse(raw) as { savedAt: number; legs: ParlayLeg[] };
    if (!Array.isArray(legs) || Date.now() - savedAt > MAX_AGE_MS) return [];
    const nowSec = Date.now() / 1000;
    return legs.filter(
      (l) =>
        l &&
        typeof l.matchId !== "undefined" &&
        typeof l.odds === "number" &&
        // A match that kicked off while the player was away can no longer be bet on.
        !(typeof l.kickoffTime === "number" && l.kickoffTime <= nowSec),
    );
  } catch {
    return [];
  }
}

export function saveParlayCart(legs: readonly ParlayLeg[]): void {
  try {
    if (legs.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), legs }));
  } catch {
    /* private mode / quota: the cart just won't survive a reload */
  }
}
