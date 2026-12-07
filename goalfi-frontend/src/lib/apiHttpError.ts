/**
 * A non-OK HTTP response, with its status preserved.
 *
 * `request()` used to collapse every failure into a bare `Error` carrying only the body's
 * message, which made "this endpoint does not exist" indistinguishable from "this endpoint
 * broke". The Profile screen paid for that: `GET /profile/quests` 404s on this backend
 * (Career Growth Center is a Phase-2 teaser and the route was never implemented), and the
 * catch turned it into "Unable to load your quests." above a Try again button that could
 * never succeed — retrying a 404 fails forever.
 */
export class ApiHttpError extends Error {
  readonly status: number;
  readonly endpoint: string;

  constructor(status: number, message: string, endpoint: string) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

/**
 * Statuses that mean "this backend does not serve that route", as opposed to "the route
 * exists and something went wrong".
 *
 * 404 is the shape this backend actually returns for an unimplemented route (`Cannot GET
 * /api/v1/profile/quests`); 501 is the explicit spelling. Deliberately narrow: a 500 means
 * the endpoint is real and failing, and a 502/503/504 is transient — both are genuinely
 * retryable and must keep their retry affordance.
 */
const UNAVAILABLE_STATUSES = new Set([404, 501]);

/**
 * True when a caller should treat the feature as *not present in this deployment* and fall
 * back to its own empty or teaser state, instead of showing a retryable error.
 *
 * Note what this deliberately excludes: a schema mismatch (`ApiContractError`) means the
 * endpoint answered with the wrong shape. That is a real contract break between frontend
 * and backend, and hiding it behind a teaser would let a genuine regression ship silently.
 */
export function isEndpointUnavailable(error: unknown): boolean {
  return error instanceof ApiHttpError && UNAVAILABLE_STATUSES.has(error.status);
}

/**
 * For a primary-then-fallback chain: which failure actually deserves reporting.
 *
 * Bets read the risk engine first and the legacy matches-api second. That legacy route is a
 * 404 on this backend, so judging the chain by the *last* error would let an absent fallback
 * swallow a real risk-engine outage — and an empty bet list is not a neutral thing to show
 * someone who has money on a match; it reads as "your bets are gone".
 *
 * So an absent fallback is transparent: the primary failure is the story. A fallback that
 * genuinely broke is reported on its own terms, since by then both sources are down.
 */
export function effectiveChainError(primaryError: unknown, fallbackError: unknown): unknown {
  return isEndpointUnavailable(fallbackError) ? primaryError : fallbackError;
}
