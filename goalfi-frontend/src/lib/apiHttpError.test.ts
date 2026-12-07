import { describe, expect, it } from "vitest";
import { ApiHttpError, effectiveChainError, isEndpointUnavailable } from "@/lib/apiHttpError";

/**
 * A 404 from this backend means "that endpoint was never implemented", not "your data
 * failed to load". The Profile screen's Career Growth Center hit exactly this: the quests
 * endpoint 404s (the section is a Phase-2 teaser), and because the status was thrown away
 * the UI showed "Unable to load your quests." over a Try again button that could never
 * succeed. These pin the distinction the fix relies on.
 */
describe("ApiHttpError", () => {
  it("carries the HTTP status so callers can branch on it", () => {
    const error = new ApiHttpError(404, "Cannot GET /api/v1/profile/quests", "/profile/quests");
    expect(error.status).toBe(404);
    expect(error.endpoint).toBe("/profile/quests");
    expect(error.message).toBe("Cannot GET /api/v1/profile/quests");
    expect(error).toBeInstanceOf(Error);
  });
});

describe("isEndpointUnavailable", () => {
  it("is true for a 404 — the endpoint does not exist", () => {
    expect(isEndpointUnavailable(new ApiHttpError(404, "Not Found", "/profile/quests"))).toBe(true);
  });

  it("is true for a 501 — explicitly not implemented", () => {
    expect(isEndpointUnavailable(new ApiHttpError(501, "Not Implemented", "/profile/quests"))).toBe(
      true,
    );
  });

  it("is false for a 500 — the endpoint exists and broke, so retrying is meaningful", () => {
    expect(isEndpointUnavailable(new ApiHttpError(500, "Server Error", "/profile/quests"))).toBe(
      false,
    );
  });

  it("is false for a transient gateway error", () => {
    expect(isEndpointUnavailable(new ApiHttpError(503, "Unavailable", "/profile/quests"))).toBe(
      false,
    );
  });

  it("is false for a network failure, which is retryable", () => {
    expect(isEndpointUnavailable(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("is false for a schema mismatch — the endpoint answered, its shape is wrong", () => {
    // That is a real contract break and must stay loud rather than hide behind a teaser.
    expect(isEndpointUnavailable(new Error("id: Required"))).toBe(false);
  });

  it("is false for anything that is not an error", () => {
    expect(isEndpointUnavailable(undefined)).toBe(false);
    expect(isEndpointUnavailable("404")).toBe(false);
  });
});

describe("effectiveChainError", () => {
  const primaryDown = new ApiHttpError(500, "Risk engine exploded", "/profile/bets/0x1");
  const fallbackAbsent = new ApiHttpError(404, "Cannot GET /profile/bets", "/profile/bets");

  it("reports the primary failure when the fallback simply does not exist", () => {
    // The bets chain is risk-engine first, legacy matches-api second. The legacy route is
    // a 404 on this backend, and letting that mask a real risk-engine outage would render
    // an empty bet list — telling a user their bets vanished.
    expect(effectiveChainError(primaryDown, fallbackAbsent)).toBe(primaryDown);
  });

  it("reports the fallback failure when the fallback genuinely broke", () => {
    const fallbackDown = new ApiHttpError(503, "Unavailable", "/profile/bets");
    expect(effectiveChainError(primaryDown, fallbackDown)).toBe(fallbackDown);
  });

  it("stays silent when both sources are merely absent", () => {
    const primaryAbsent = new ApiHttpError(404, "Not Found", "/profile/bets/0x1");
    // Neither is retryable, so nothing should surface a retry button.
    expect(isEndpointUnavailable(effectiveChainError(primaryAbsent, fallbackAbsent))).toBe(true);
  });

  it("surfaces a primary network failure through an absent fallback", () => {
    const offline = new TypeError("Failed to fetch");
    expect(effectiveChainError(offline, fallbackAbsent)).toBe(offline);
    expect(isEndpointUnavailable(effectiveChainError(offline, fallbackAbsent))).toBe(false);
  });
});
