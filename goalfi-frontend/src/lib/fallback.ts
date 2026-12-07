import * as Sentry from "@sentry/react";

/**
 * A fallback keeps the screen usable, but a fallback that looks like real data hides the
 * bug that caused it. Every one goes through here: users see a neutral, working UI, while
 * devs get a console warning (once per id), a Sentry message when a DSN is configured, and
 * a magenta dashed outline on any element tagged with `fallbackAttr` in dev or `?debug`.
 */
const reported = new Set<string>();

export const isDebugMode = (): boolean => {
  if (import.meta.env.DEV) return true;
  try {
    return new URLSearchParams(window.location.search).has("debug");
  } catch {
    return false;
  }
};

export function reportFallback(id: string, detail?: string): void {
  if (reported.has(id)) return;
  reported.add(id);
  console.warn(`[fallback:${id}]${detail ? ` ${detail}` : ""}`);
  Sentry.captureMessage(`fallback:${id}`, { level: "warning", extra: { detail } });
}

/** Spread onto the element standing in for missing data: `<div {...fallbackAttr("feed-thumb")} />`. */
export const fallbackAttr = (id: string) => ({ "data-fallback": id }) as const;

if (typeof document !== "undefined" && isDebugMode()) {
  document.documentElement.dataset.debug = "true";
}
