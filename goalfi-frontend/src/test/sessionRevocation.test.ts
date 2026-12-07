import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  broadcastSignOut,
  checkSession,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  onSignedOut,
  resetSessionCheckCache,
  setTokens,
} from "@/lib/auth";
import { getFavorites } from "@/lib/api";
import { assertBettingSession, BettingSessionError, SESSION_EXPIRED_BET_TEXT } from "@/lib/bettingSession";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const revoked = () => json(401, { statusCode: 401, code: "SESSION_REVOKED", message: "Session revoked" });
const expired = () => json(401, { statusCode: 401, message: "Unauthorized" });

const urlOf = (input: unknown) => (typeof input === "string" ? input : input instanceof Request ? input.url : String(input));

describe("session revoked by a logout anywhere (#92, #38)", () => {
  let stop: (() => void) | undefined;

  beforeEach(() => {
    resetSessionCheckCache();
    setTokens("access-1", "refresh-1");
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
    clearTokens();
    vi.restoreAllMocks();
  });

  it("checkSession: SESSION_REVOKED is never refreshed, drops the tokens and signs out", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => revoked());
    const onOut = vi.fn();
    stop = onSignedOut(onOut);

    await expect(checkSession()).resolves.toBe("revoked");

    expect(fetchMock.mock.calls.map(([input]) => urlOf(input))).toEqual([expect.stringContaining("/auth/me")]);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onOut).toHaveBeenCalledWith("revoked");
  });

  it("checkSession: an expired access token is refreshed once, then the session is active", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = urlOf(input);
      if (url.includes("/auth/refresh")) return json(200, { accessToken: "access-2", refreshToken: "refresh-2" });
      const calls = fetchMock.mock.calls.filter(([i]) => urlOf(i).includes("/auth/me")).length;
      return calls === 1 ? expired() : json(200, { _id: "u", walletAddress: "0x1", displayName: null });
    });

    await expect(checkSession()).resolves.toBe("active");
    expect(getAccessToken()).toBe("access-2");
  });

  it("checkSession: a refresh token issued before the logout is refused as revoked", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      urlOf(input).includes("/auth/refresh") ? revoked() : expired(),
    );
    await expect(checkSession()).resolves.toBe("revoked");
  });

  it("checkSession: /auth/refresh's bare 'Session revoked' (no code) also counts as revoked", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      urlOf(input).includes("/auth/refresh")
        ? json(401, { statusCode: 401, message: "Session revoked", error: "Unauthorized" })
        : expired(),
    );
    await expect(checkSession()).resolves.toBe("revoked");
  });

  it("assertBettingSession: expired → the bet stops with the 'nothing was charged' message", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => expired());
    const error = await assertBettingSession().catch((e) => e);
    expect(error).toBeInstanceOf(BettingSessionError);
    expect(error.kind).toBe("expired");
    expect(error.message).toBe(SESSION_EXPIRED_BET_TEXT);
  });

  it("assertBettingSession: an unreachable auth service or no session at all does not block the bet", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(assertBettingSession()).resolves.toBeUndefined();
    clearTokens();
    await expect(assertBettingSession()).resolves.toBeUndefined();
  });

  it("a guarded matches-api route answering SESSION_REVOKED signs out without trying to refresh", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => revoked());
    const onOut = vi.fn();
    stop = onSignedOut(onOut);

    await expect(getFavorites()).rejects.toThrow(/signed out/i);

    expect(fetchMock.mock.calls.some(([input]) => urlOf(input).includes("/auth/refresh"))).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(onOut).toHaveBeenCalledWith("revoked");
  });

  it("a logout broadcast from another tab reaches this one once, even over both transports", () => {
    const onOut = vi.fn();
    stop = onSignedOut(onOut);
    const message = JSON.stringify({ type: "signed-out", id: "other-tab-1", reason: "logout" });

    window.dispatchEvent(new StorageEvent("storage", { key: "goalfi_signed_out", newValue: message }));
    window.dispatchEvent(new StorageEvent("storage", { key: "goalfi_signed_out", newValue: message }));

    expect(onOut).toHaveBeenCalledTimes(1);
    expect(onOut).toHaveBeenCalledWith("logout");
    expect(getAccessToken()).toBeNull();
  });

  it("the tab that broadcasts does not sign itself out through the listener", () => {
    const onOut = vi.fn();
    stop = onSignedOut(onOut);
    broadcastSignOut("logout");
    expect(onOut).not.toHaveBeenCalled();
  });
});
