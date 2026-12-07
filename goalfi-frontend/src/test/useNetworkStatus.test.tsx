import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useNetworkStatus, useNetworkStatusRef } from "@/hooks/useNetworkStatus";

let online = true;

const goOffline = () =>
  act(() => {
    online = false;
    window.dispatchEvent(new Event("offline"));
  });
const goOnline = () =>
  act(() => {
    online = true;
    window.dispatchEvent(new Event("online"));
  });

beforeEach(() => {
  online = true;
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useNetworkStatus", () => {
  it("starts from navigator.onLine with no history", () => {
    const { result } = renderHook(() => useNetworkStatus());
    expect(result.current).toEqual({ isOnline: true, wasOffline: false, checkCount: 0 });
  });

  it("starts offline when the browser already is, without claiming a disconnect was seen", () => {
    online = false;
    const { result } = renderHook(() => useNetworkStatus());
    expect(result.current).toEqual({ isOnline: false, wasOffline: false, checkCount: 0 });
  });

  it("tracks a disconnect → reconnect cycle", () => {
    const { result } = renderHook(() => useNetworkStatus());

    goOffline();
    expect(result.current).toEqual({ isOnline: false, wasOffline: true, checkCount: 1 });

    goOnline();
    // `wasOffline` stays latched so consumers can tell this was a reconnect.
    expect(result.current).toEqual({ isOnline: true, wasOffline: true, checkCount: 2 });
  });

  it("counts every event, including repeats, so effects keyed on it re-run", () => {
    const { result } = renderHook(() => useNetworkStatus());
    goOnline();
    goOnline();
    goOffline();
    goOffline();
    expect(result.current.checkCount).toBe(4);
    expect(result.current.isOnline).toBe(false);
  });

  it("stops listening after unmount", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { result, unmount } = renderHook(() => useNetworkStatus());
    unmount();
    expect(remove).toHaveBeenCalledWith("online", expect.any(Function));
    expect(remove).toHaveBeenCalledWith("offline", expect.any(Function));

    goOffline();
    expect(result.current).toEqual({ isOnline: true, wasOffline: false, checkCount: 0 });
  });
});

describe("useNetworkStatusRef", () => {
  it("reflects the current state without re-rendering", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useNetworkStatusRef();
    });
    const ref = result.current;
    expect(ref.current).toBe(true);

    goOffline();
    expect(ref.current).toBe(false);
    goOnline();
    expect(ref.current).toBe(true);
    expect(renders).toBe(1);
    expect(result.current).toBe(ref);
  });

  it("starts from navigator.onLine", () => {
    online = false;
    const { result } = renderHook(() => useNetworkStatusRef());
    expect(result.current.current).toBe(false);
  });

  it("stops updating after unmount", () => {
    const { result, unmount } = renderHook(() => useNetworkStatusRef());
    const ref = result.current;
    unmount();
    goOffline();
    expect(ref.current).toBe(true);
  });
});
