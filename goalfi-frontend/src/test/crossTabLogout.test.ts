import { afterEach, describe, expect, it, vi } from "vitest";
import { getAccessToken, onTokensClearedElsewhere, setTokens } from "@/lib/auth";

const fire = (init: StorageEventInit) => window.dispatchEvent(new StorageEvent("storage", init));

describe("signing out in another tab", () => {
  let stop: (() => void) | undefined;
  afterEach(() => {
    stop?.();
    try {
      localStorage.removeItem("goalfi_access_token");
      localStorage.removeItem("goalfi_refresh_token");
    } catch {
      /* the test environment may not provide storage */
    }
  });

  it("drops this tab's in-memory token and tells the app", () => {
    setTokens("access-1", "refresh-1");
    const onCleared = vi.fn();
    stop = onTokensClearedElsewhere(onCleared);

    fire({ key: "goalfi_access_token", oldValue: "access-1", newValue: null });

    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it("treats storage.clear() as a sign-out too", () => {
    setTokens("access-2", "refresh-2");
    const onCleared = vi.fn();
    stop = onTokensClearedElsewhere(onCleared);
    fire({ key: null });
    expect(onCleared).toHaveBeenCalledTimes(1);
  });

  it("ignores a sign-in or token refresh in another tab, and unrelated keys", () => {
    setTokens("access-3", "refresh-3");
    const onCleared = vi.fn();
    stop = onTokensClearedElsewhere(onCleared);
    fire({ key: "goalfi_access_token", oldValue: "access-3", newValue: "access-4" });
    fire({ key: "something_else", oldValue: "x", newValue: null });
    expect(onCleared).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("access-3");
  });

  it("stops listening once unsubscribed", () => {
    const onCleared = vi.fn();
    onTokensClearedElsewhere(onCleared)();
    fire({ key: "goalfi_access_token", oldValue: "a", newValue: null });
    expect(onCleared).not.toHaveBeenCalled();
  });
});
