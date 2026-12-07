import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fetchWithTimeout, RequestTimeoutError } from "@/lib/fetchWithTimeout";

/**
 * No request in the app had a deadline, so a connection that was accepted and never answered left
 * the bet flow on "securing" (and every LP sheet on "Confirming…") forever, with no way out. A
 * caller's own AbortSignal (the offline handler, a superseded quote) must still work exactly as it
 * did, so it is merged with the deadline rather than replaced by it.
 */
const hangingFetch = () =>
  vi.fn((_url: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      // Real fetch rejects at once on a signal that is already aborted.
      if (init?.signal?.aborted) reject(init.signal.reason);
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }),
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchWithTimeout", () => {
  it("passes a normal response straight through", async () => {
    const response = new Response("ok");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(fetchWithTimeout("/x", {}, 1_000)).resolves.toBe(response);
  });

  it("rejects with a RequestTimeoutError when nothing answers in time", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const pending = fetchWithTimeout("/x", {}, 1_000);
    const assertion = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
  });

  it("does not time out a request that answers in time", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => setTimeout(() => r(new Response("late-ish")), 500))));
    const pending = fetchWithTimeout("/x", {}, 1_000);
    await vi.advanceTimersByTimeAsync(600);
    await expect(pending).resolves.toBeInstanceOf(Response);
  });

  it("still honours the caller's own abort, with the caller's reason", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const caller = new AbortController();
    const pending = fetchWithTimeout("/x", { signal: caller.signal }, 60_000);
    const assertion = expect(pending).rejects.toBe("network-disconnect");
    caller.abort("network-disconnect");
    await assertion;
  });

  it("rejects at once when the caller's signal is already aborted", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const caller = new AbortController();
    caller.abort("gone");
    await expect(fetchWithTimeout("/x", { signal: caller.signal }, 60_000)).rejects.toBe("gone");
  });

  it("explains itself in words a user can act on", () => {
    expect(new RequestTimeoutError().message).toMatch(/timed out/i);
  });
});
