import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { RequestTimeoutError, DEFAULT_REQUEST_TIMEOUT_MS } from "@/lib/fetchWithTimeout";
import { getMatchesData } from "@/lib/api";
import { postParlayQuote } from "@/services/riskEngine";

/**
 * A server that accepts a connection and never answers used to hang every caller forever: the bet
 * flow stayed on "securing", the quote on "Getting price…". Each network layer now has a deadline,
 * and a timed-out read is not retried (three silent attempts would be a 75s wait).
 */
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("network deadlines", () => {
  it("risk-engine requests (sign-bet, quotes) time out", async () => {
    const pending = postParlayQuote({} as never);
    const assertion = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
    await assertion;
  });

  it("matches-api reads time out and are not retried", async () => {
    const pending = getMatchesData("2026-11-04");
    const assertion = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
