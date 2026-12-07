/** Default deadline for one request. Generous for the slowest signing call, short enough to recover from. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 25_000;

/** Thrown when the server accepted a request and never answered in time. */
export class RequestTimeoutError extends Error {
  constructor(message = "The request timed out. Check your connection and try again.") {
    super(message);
    this.name = "RequestTimeoutError";
  }
}

/**
 * `fetch` with a deadline.
 *
 * Nothing in the app had one, so a connection that was accepted and then went silent left the bet
 * flow on "securing", and every LP sheet on "Confirming…", with no way out. The deadline is merged
 * with the caller's own `signal` rather than replacing it: the offline handler, a superseded quote
 * and an unmounted screen still abort exactly as before, and reject with the reason they gave.
 *
 * The timer is deliberately not cleared when the headers arrive, so a body that stalls mid-read is
 * covered too. Aborting a request that already finished is a no-op.
 */
export function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const { signal: callerSignal } = init;

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener("abort", () => controller.abort(callerSignal.reason), { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(new RequestTimeoutError()), timeoutMs);

  return fetch(input, { ...init, signal: controller.signal }).catch((error) => {
    clearTimeout(timer);
    throw error;
  });
}
