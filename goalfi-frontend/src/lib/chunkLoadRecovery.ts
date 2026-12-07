import { lazy, type ComponentType } from "react";

/**
 * Recovery for the "Failed to fetch dynamically imported module" crash.
 *
 * Every tab and overlay in `App.tsx` is a `lazy(() => import(...))`, so the
 * route chunk is fetched on first navigation — potentially minutes or hours
 * after `index.html` was served. A deploy in between is fatal: the open tab is
 * still running the old `index.html`, which asks for `assets/Profile-<oldhash>.js`,
 * and that file no longer exists in the release directory nginx serves. The
 * import rejects, Suspense hands the rejection to the nearest ErrorBoundary and
 * the user gets an error card on a tab that works perfectly after a refresh.
 *
 * The fix has to be a reload, not a retry: the stale hash is baked into the
 * running document, so re-requesting the same URL 404s just as hard. Reloading
 * fetches a fresh `index.html` pointing at the chunks that actually exist.
 */

/** sessionStorage key holding the module keys we have already reloaded for. */
const RELOAD_MARKER_KEY = "goalfi:chunk-reload";

/**
 * Message text for a failed dynamic import, which is worded differently in
 * every engine and is the only signal available — the browsers do not give
 * these rejections a distinguishable error type.
 *
 * The MIME-type variant is the same failure wearing a different hat: nginx's
 * SPA fallback answers a request for a missing `/assets/*.js` with `index.html`,
 * so instead of a 404 the browser gets HTML where it expected a module.
 */
const CHUNK_LOAD_MESSAGES = [
  /failed to fetch dynamically imported module/i, // Chrome, Edge
  /error loading dynamically imported module/i, // Firefox
  /importing a module script failed/i, // Safari
  /is not a valid javascript mime type/i, // SPA fallback served HTML
];

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return CHUNK_LOAD_MESSAGES.some((pattern) => pattern.test(message));
}

/**
 * The side effects `decideChunkLoadRecovery` needs, injected so the decision
 * itself stays a pure function the tests can drive without a DOM.
 */
export interface ChunkRecoveryEnvironment {
  /** `window.sessionStorage`, or null where it is unavailable or throws. */
  readSessionStorage: () => string | null;
  writeSessionStorage: (value: string) => void;
}

/**
 * Decides what to do about a failed lazy import.
 *
 * Reloading is a blunt instrument, so it fires at most once per module per tab
 * session. If the chunk is still missing after a reload the problem is not a
 * stale document — the file is genuinely gone, or the network is down — and a
 * second reload would put the user in a refresh loop. In that case the error is
 * rethrown so the ErrorBoundary can show its fallback, which is a bad outcome
 * but a *stable* one.
 */
export function decideChunkLoadRecovery(
  error: unknown,
  moduleKey: string,
  env: ChunkRecoveryEnvironment,
): "reload" | "rethrow" {
  if (!isChunkLoadError(error)) return "rethrow";

  const alreadyReloaded = readReloadedKeys(env);
  if (alreadyReloaded.includes(moduleKey)) return "rethrow";

  env.writeSessionStorage(JSON.stringify([...alreadyReloaded, moduleKey]));
  return "reload";
}

function readReloadedKeys(env: ChunkRecoveryEnvironment): string[] {
  const raw = env.readSessionStorage();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    // Someone else's key collision, or a truncated write. Treat it as empty
    // rather than letting a JSON error escape into the import path.
    return [];
  }
}

/**
 * `sessionStorage` rather than `localStorage`: the marker should not outlive
 * the tab. Access is wrapped because Safari throws on *reading* it in Lockdown
 * mode and in some embedded webviews, not just on writing.
 */
function browserEnvironment(): ChunkRecoveryEnvironment {
  return {
    readSessionStorage: () => {
      try {
        return window.sessionStorage.getItem(RELOAD_MARKER_KEY);
      } catch {
        return null;
      }
    },
    writeSessionStorage: (value) => {
      try {
        window.sessionStorage.setItem(RELOAD_MARKER_KEY, value);
      } catch {
        // Storage is unavailable, so we cannot remember that we reloaded. The
        // reload still happens — the one-shot guard degrades, it does not fail
        // closed, because a user stuck on a broken tab is worse than a user who
        // reloads twice in the rare case where storage is blocked.
      }
    },
  };
}

/**
 * Drop-in replacement for `React.lazy` that recovers from a stale chunk.
 *
 * `moduleKey` names the chunk in the reload marker; it only has to be stable
 * and unique across the call sites.
 */
export function lazyWithChunkRecovery<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>,
  moduleKey: string,
  env: ChunkRecoveryEnvironment = browserEnvironment(),
) {
  return lazy(() =>
    factory().catch((error: unknown) => {
      if (decideChunkLoadRecovery(error, moduleKey, env) === "rethrow") throw error;

      window.location.reload();

      /*
       * A promise that never settles. `reload()` is asynchronous — the document
       * keeps running until the navigation commits — so resolving or rejecting
       * here would flash the ErrorBoundary's red card for the last frames
       * before the page goes away. Staying pending keeps Suspense's fallback up
       * instead.
       */
      return new Promise<{ default: T }>(() => {});
    }),
  );
}
