/**
 * Drops crashes that did not come from this app.
 *
 * Staging Sentry filled up with two flavours of other people's bugs:
 *
 *  - GOALFI-FRONTEND-4, an unhandled rejection whose serialised payload is
 *    `{code: 4900, message: "The provider is disconnected from all chains."}`
 *    with a stack entirely inside `chrome-extension://…/background.js` — a
 *    wallet extension losing its RPC connection on a page that happened to be
 *    ours.
 *  - GOALFI-FRONTEND-6 through -C, seven separate groups of
 *    `RangeError: Maximum call stack size exceeded` from one iPhone session,
 *    two mutually recursive functions with no frame in `/assets/`. The reported
 *    line/column pairs do not exist anywhere in the bundle that release
 *    actually shipped, and one route's frames are attributed to a *different*
 *    route's URL — the signature of a script injected into the page (an in-app
 *    browser or a translate feature), not of code we compiled.
 *
 * Neither is actionable, both are unfixable from this repo, and both burn the
 * event quota that real crashes need. The filter is deliberately narrow: it
 * asks whether a frame belongs to us, never whether an error *looks* boring.
 */

interface NoiseFilterFrame {
  filename?: string;
}

interface NoiseFilterEvent {
  exception?: {
    values?: Array<{ stacktrace?: { frames?: NoiseFilterFrame[] } }>;
  };
  extra?: Record<string, unknown>;
}

/**
 * Every frame this app can produce lives in a built chunk, because
 * `rollupOptions.output` names them all `assets/[name]-[hash].js` and
 * `index.html` carries no inline script beyond the shell's background colour.
 * So "no frame under /assets/" means "no frame of ours".
 */
const OWN_CODE = /\/assets\/[^/]+\.js/;

function framesOf(event: NoiseFilterEvent): NoiseFilterFrame[] {
  return (event.exception?.values ?? []).flatMap((value) => value.stacktrace?.frames ?? []);
}

/**
 * The extension stack in GOALFI-FRONTEND-4 never reached `exception.values` —
 * the rejection was a plain object, so Sentry stringified it into
 * `extra.__serialized__` and left the event stackless. Search the extra payload
 * for the same evidence.
 */
function extraMentionsExtension(event: NoiseFilterEvent): boolean {
  const serialized = event.extra?.__serialized__;
  if (!serialized) return false;
  const stack = (serialized as { stack?: unknown }).stack;
  return typeof stack === "string" && /(chrome|moz|safari-web|ms-browser)-extension:\/\//i.test(stack);
}

export function isThirdPartyNoise(event: NoiseFilterEvent): boolean {
  if (extraMentionsExtension(event)) return true;

  const frames = framesOf(event);

  /*
   * A stackless event is kept. Two of the most valuable reports in this project
   * have no frames at all — the failed dynamic import Sentry records with
   * "No stacktrace available", and anything the browser reduces to
   * "Script error." — and a rule that dropped them would be worse than the
   * noise it removes.
   */
  if (frames.length === 0) return false;

  /*
   * One frame of ours is enough to keep the event, even when the rest of the
   * stack is an extension's. An extension calling into our code and blowing up
   * inside it is our bug — the trigger is exotic, the defect is not.
   */
  return !frames.some((frame) => OWN_CODE.test(frame.filename ?? ""));
}
