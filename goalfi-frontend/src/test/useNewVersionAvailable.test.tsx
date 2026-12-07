import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useNewVersionAvailable } from "@/hooks/useNewVersionAvailable";

const POLL_MS = 5 * 60_000;
const RUNNING = "/assets/index-running1.js";

const page = (bundle: string) => `<html><head><script type="module" src="${bundle}"></script></head></html>`;

/** What the deployed `index.html` currently serves; a function so a test can change it mid-flight. */
let deployed: () => Promise<Response>;
const fetchMock = vi.fn((..._args: unknown[]) => deployed());

const serve = (bundle: string) => {
  deployed = () => Promise.resolve(new Response(page(bundle), { status: 200 }));
};

let visibility: DocumentVisibilityState = "visible";
const setVisibility = async (state: DocumentVisibilityState) => {
  visibility = state;
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
};

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

let script: HTMLScriptElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  fetchMock.mockClear();
  serve(RUNNING);
  vi.stubGlobal("fetch", fetchMock);
  // The tab "runs" a hashed entry bundle, as a production build does.
  script = document.createElement("script");
  script.src = RUNNING;
  document.head.appendChild(script);
});

afterEach(() => {
  script.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useNewVersionAvailable", () => {
  it("does not fetch on mount", () => {
    const { result } = renderHook(() => useNewVersionAvailable());
    expect(result.current).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("polls index.html every 5 minutes, bypassing the cache", async () => {
    renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/index.html", expect.objectContaining({ cache: "no-store" }));
    await advance(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stays false while the deployed bundle is the one running", async () => {
    const { result } = renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS * 3);
    expect(result.current).toBe(false);
  });

  it("flips to true once a new bundle is deployed, then stops polling", async () => {
    const { result } = renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS);
    expect(result.current).toBe(false);

    serve("/assets/index-newBuild2.js");
    await advance(POLL_MS);
    expect(result.current).toBe(true);

    fetchMock.mockClear();
    await advance(POLL_MS * 3);
    await setVisibility("visible");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current).toBe(true);
  });

  it("stays quiet through network failures and bad responses", async () => {
    deployed = () => Promise.reject(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(false);

    deployed = () => Promise.resolve(new Response("oops", { status: 503 }));
    await advance(POLL_MS);
    expect(result.current).toBe(false);

    // And recovers on the next good poll.
    serve("/assets/index-newBuild2.js");
    await advance(POLL_MS);
    expect(result.current).toBe(true);
  });

  it("checks at once when the tab becomes visible, at most once a minute", async () => {
    const { result } = renderHook(() => useNewVersionAvailable());
    serve("/assets/index-newBuild2.js");

    await setVisibility("hidden");
    expect(fetchMock).not.toHaveBeenCalled();

    await setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(true);
  });

  it("throttles repeated visibility checks inside the one-minute gap", async () => {
    renderHook(() => useNewVersionAvailable());
    await setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await advance(59_999);
    await setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await advance(1);
    await setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("skips interval polls while the tab is hidden", async () => {
    renderHook(() => useNewVersionAvailable());
    visibility = "hidden";
    await advance(POLL_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never nags in dev, where no hashed bundle is running", async () => {
    script.remove();
    serve("/assets/index-newBuild2.js");
    const { result } = renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(false);
  });

  it("stops polling and listening after unmount, and ignores a check still in flight", async () => {
    let resolveFetch: (r: Response) => void = () => {};
    deployed = () => new Promise<Response>((resolve) => (resolveFetch = resolve));
    const { result, unmount } = renderHook(() => useNewVersionAvailable());
    await advance(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    unmount();
    const errors = vi.spyOn(console, "error");
    await act(async () => {
      resolveFetch(new Response(page("/assets/index-newBuild2.js"), { status: 200 }));
    });
    expect(result.current).toBe(false);
    expect(errors).not.toHaveBeenCalled();

    fetchMock.mockClear();
    await advance(POLL_MS * 2);
    await setVisibility("visible");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
