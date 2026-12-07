import { describe, expect, it } from "vitest";
import { ApiHttpError, isEndpointUnavailable } from "@/lib/apiHttpError";

/**
 * Every surface that reads a route the backend has not built yet must tell the two failures
 * apart, because they need opposite UI.
 *
 * A 404 means the feature is absent — retrying cannot help, so a "Try again" button is one that
 * can only ever fail. A 500 or a dropped connection is real and retryable. The Profile screen
 * learned this the hard way on `/profile/quests`; Trade's smart-parlays and outrights, and
 * Buzz's topics, were all still treating an unbuilt route as a breakage.
 *
 * These four are 404 on the live backend right now:
 *   /trade/smart-parlays   /trade/outrights   /buzz/topics   /profile/follows
 */
describe("absent vs failed endpoints", () => {
  it("treats 404 as absent — the route was never built", () => {
    expect(isEndpointUnavailable(new ApiHttpError(404, "Cannot GET /trade/outrights", "/trade/outrights")))
      .toBe(true);
  });

  it("treats 501 as absent — explicitly not implemented", () => {
    expect(isEndpointUnavailable(new ApiHttpError(501, "Not Implemented", "/buzz/topics"))).toBe(true);
  });

  /** These are the ones that deserve a retry button. */
  it.each([500, 502, 503, 504])("treats %i as a real, retryable failure", (status) => {
    expect(isEndpointUnavailable(new ApiHttpError(status, "boom", "/trade/smart-parlays"))).toBe(false);
  });

  it("treats a network drop as retryable, not absent", () => {
    expect(isEndpointUnavailable(new TypeError("Failed to fetch"))).toBe(false);
  });

  /** A 404 carried on a plain Error has lost its status and cannot be classified as absent. */
  it("does not infer absence from a message alone", () => {
    expect(isEndpointUnavailable(new Error("404 Not Found"))).toBe(false);
  });
});
