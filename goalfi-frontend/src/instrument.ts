/**
 * Sentry initialisation, kept in a sidecar module so `main.tsx` can import it
 * before anything else — the SDK has to install its global error and unhandled
 * rejection handlers before app code gets a chance to throw.
 *
 * No DSN means no Sentry. `.env.example` leaves `VITE_SENTRY_DSN` unset so a
 * local dev session never reports into the production project; the deploy
 * workflow sets it for the builds that ship.
 */
import * as Sentry from "@sentry/react";

import { isThirdPartyNoise } from "@/lib/sentryNoiseFilter";

const dsn = import.meta.env.VITE_SENTRY_DSN;

/**
 * `app.goalfi.io` and `test.app.goalfi.io` are served the *same* build artefact
 * out of the same nginx release directory, so the environment cannot be baked
 * in at build time the way `release` can — read it off the host instead.
 */
function currentEnvironment(): string {
  if (import.meta.env.DEV) return "development";

  switch (window.location.hostname) {
    case "app.goalfi.io":
      return "production";
    case "test.app.goalfi.io":
      return "staging";
    // `vite preview` serves a production bundle, so `DEV` is false — without
    // this every developer's preview would mint its own Sentry environment.
    case "localhost":
    case "127.0.0.1":
      return "development";
    default:
      return window.location.hostname || "unknown";
  }
}

if (dsn) {
  Sentry.init({
    dsn,
    environment: currentEnvironment(),
    // Empty when the build had no git SHA to hand. Passing `undefined` leaves
    // events untagged, which is better than pinning them to a bogus release.
    release: __SENTRY_RELEASE__ || undefined,

    /*
     * Plain browser tracing rather than `tanstackRouterBrowserTracingIntegration`.
     * Every route in this app is a static path (`/feed`, `/match`, `/trade`,
     * `/buzz`, `/profile`, `/playground`) with no params, so URL-based
     * transaction names already *are* the route names — which is the whole
     * point of the router integration. It would also need the router instance
     * here, meaning the entire app tree gets imported before `init` runs. Worth
     * revisiting when a route first takes a param.
     */
    integrations: [Sentry.browserTracingIntegration()],

    // Full sampling while developing; a fraction in production, where the
    // traffic is real and the quota is not.
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 1,

    /*
     * Same-origin requests only. The matches API and the risk engine are
     * relative paths proxied by the nginx vhost, so they match and get linked
     * into traces. The Base Sepolia RPC and the Coinbase CDP endpoints are
     * absolute third-party origins that must *not* receive `sentry-trace` /
     * `baggage` headers — they are not in those services' CORS allow-lists and
     * the preflight would fail, breaking the wallet.
     */
    tracePropagationTargets: [/^\//],

    /*
     * Staging's issue list was two thirds other people's software — a wallet
     * extension's disconnect and a stack overflow inside a script injected into
     * the page — so real crashes were the minority of the quota. `isThirdPartyNoise`
     * only drops events with a stack that contains no frame of ours; anything
     * stackless, including the failed dynamic imports, still reports.
     */
    beforeSend: (event) => (isThirdPartyNoise(event) ? null : event),
  });
}
