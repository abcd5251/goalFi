/**
 * GoalFi Web3 Authentication
 *
 * SIWE flow: connect wallet → request nonce → sign message → exchange for JWTs.
 * Tokens are persisted in localStorage so sessions survive page reloads.
 */

import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

const STORAGE_ACCESS  = "goalfi_access_token";
const STORAGE_REFRESH = "goalfi_refresh_token";
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;
let tokensExplicitlyCleared = false;

import { API_ORIGIN } from "@/config/constants";
export { API_ORIGIN };

function authUrl(path: string) {
  return `${API_ORIGIN}/api/v1${path}`;
}

function readPersistedToken(key: string): string | null {
  try {
    const value = localStorage.getItem(key);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

// ─── Token helpers ────────────────────────────────────────────────────────────

export function getAccessToken(): string | null {
  if (memoryAccessToken) return memoryAccessToken;
  if (tokensExplicitlyCleared) return null;

  const persisted = readPersistedToken(STORAGE_ACCESS);
  if (persisted) {
    memoryAccessToken = persisted;
  }
  return memoryAccessToken;
}

export function getRefreshToken(): string | null {
  if (memoryRefreshToken) return memoryRefreshToken;
  if (tokensExplicitlyCleared) return null;

  const persisted = readPersistedToken(STORAGE_REFRESH);
  if (persisted) {
    memoryRefreshToken = persisted;
  }
  return memoryRefreshToken;
}

export function setTokens(access: string, refresh: string) {
  tokensExplicitlyCleared = false;
  memoryAccessToken = access;
  memoryRefreshToken = refresh;
  try {
    localStorage.setItem(STORAGE_ACCESS, access);
    localStorage.setItem(STORAGE_REFRESH, refresh);
  } catch { /* private browsing / quota — tokens stay in memory */ }
}

export function clearTokens() {
  tokensExplicitlyCleared = true;
  memoryAccessToken = null;
  memoryRefreshToken = null;
  try {
    localStorage.removeItem(STORAGE_ACCESS);
    localStorage.removeItem(STORAGE_REFRESH);
  } catch { /* no-op */ }
}

// ─── Auth user type ───────────────────────────────────────────────────────────

export interface AuthUser {
  _id: string;
  walletAddress: string;
  displayName: string | null;
}

// ─── API calls ────────────────────────────────────────────────────────────────

/**
 * A non-OK auth response, keeping the status and the backend's `code` so a revoked session
 * (`SESSION_REVOKED`) can be told apart from an access token that merely expired.
 */
export class AuthHttpError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "AuthHttpError";
    this.status = status;
    this.code = code;
  }
}

/** matches-api answers 401 with this code once the user logged out anywhere (#92, #38). */
export const SESSION_REVOKED_CODE = "SESSION_REVOKED";

export function isSessionRevokedError(error: unknown): boolean {
  if (!(error instanceof AuthHttpError) || error.status !== 401) return false;
  // Guarded routes and /auth/me send the code; /auth/refresh refuses a pre-logout refresh token
  // with only the message "Session revoked" (matches-api auth.service `refresh`).
  return error.code === SESSION_REVOKED_CODE || /^session revoked$/i.test(error.message.trim());
}

async function authFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, {
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
      credentials: "include",
      ...init,
    });
  } catch {
    throw new Error("Unable to reach auth service. Check your network and try again.");
  }
  if (!res.ok) {
    let msg = `Auth error (${res.status})`;
    let code: string | undefined;
    try {
      const body = await res.json();
      if (body?.message) msg = typeof body.message === "string" ? body.message : JSON.stringify(body.message);
      if (typeof body?.code === "string") code = body.code;
    } catch { /* no-op */ }
    throw new AuthHttpError(res.status, msg, code);
  }

  const text = await res.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Received an invalid response from auth service.");
  }
}

/** Step 1 — request SIWE challenge from backend. */
export async function requestNonce(address: string, chainId: number) {
  return authFetch<{ message: string; expiresAt: string }>(
    authUrl("/auth/web3/nonce"),
    { method: "POST", body: JSON.stringify({ address, chainId }) },
  );
}

/** Step 3 — exchange signed message for JWTs. */
export async function loginWeb3(message: string, signature: string) {
  return authFetch<{ accessToken: string; refreshToken: string; user: AuthUser }>(
    authUrl("/auth/web3/login"),
    { method: "POST", body: JSON.stringify({ message, signature }) },
  );
}

/** Refresh expired access token. */
export async function refreshAccessToken(refreshToken: string) {
  return authFetch<{ accessToken: string; refreshToken: string }>(
    authUrl("/auth/refresh"),
    { method: "POST", body: JSON.stringify({ refreshToken }) },
  );
}

let refreshInFlight: Promise<{ accessToken: string; refreshToken: string }> | null = null;

/** One refresh at a time: parallel 401s share it rather than each spending the refresh token. */
export function refreshTokensOnce(refreshToken: string) {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken(refreshToken).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** Server-side logout (invalidate refresh token). */
export async function logoutServer(accessToken: string) {
  try {
    await fetchWithTimeout(authUrl("/auth/logout"), {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: "include",
    });
  } catch (err) {
    console.warn("logoutServer failed:", err);
  }
}

/** Verify current session. */
export async function getMe(accessToken: string) {
  return authFetch<AuthUser>(authUrl("/auth/me"), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/**
 * Run `onCleared` when ANOTHER tab signs out. Tokens live in localStorage, so a sign-out
 * elsewhere removes them there, but this tab keeps its own copy in memory and would carry on
 * placing bets and signing. `storage` events fire only in the other tabs, never the writer.
 */
export function onTokensClearedElsewhere(onCleared: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: StorageEvent) => {
    const clearedAll = event.key === null;
    const clearedAccess = event.key === STORAGE_ACCESS && event.newValue === null;
    if (!clearedAll && !clearedAccess) return;
    tokensExplicitlyCleared = true;
    memoryAccessToken = null;
    memoryRefreshToken = null;
    onCleared();
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

// ─── Signed out everywhere (#92, #38) ────────────────────────────────────────
//
// A logout anywhere revokes every session. Each tab must then drop its tokens, disconnect the
// wallet and close the bet slip. Two ways reach it: an explicit broadcast from the tab that
// logged out or noticed the revocation, and a SESSION_REVOKED 401 seen by this tab itself.

const SIGN_OUT_CHANNEL = "goalfi-auth";
/** localStorage fallback for browsers without BroadcastChannel (`storage` fires in other tabs). */
const STORAGE_SIGNED_OUT = "goalfi_signed_out";

export type SignedOutReason = "logout" | "revoked";

type SignedOutListener = (reason: SignedOutReason) => void;

const signedOutListeners = new Set<SignedOutListener>();
const seenSignOutIds = new Set<string>();

function newSignOutId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function dropTokensInMemory() {
  tokensExplicitlyCleared = true;
  memoryAccessToken = null;
  memoryRefreshToken = null;
}

function emitSignedOut(reason: SignedOutReason) {
  for (const listener of [...signedOutListeners]) {
    try {
      listener(reason);
    } catch (error) {
      console.warn("[auth] signed-out listener failed:", error);
    }
  }
}

/** Both transports may deliver the same sign-out; act on it once. */
function receiveSignOut(message: unknown) {
  if (!message || typeof message !== "object") return;
  const { type, id, reason } = message as { type?: unknown; id?: unknown; reason?: unknown };
  if (type !== "signed-out" || typeof id !== "string" || seenSignOutIds.has(id)) return;
  seenSignOutIds.add(id);
  dropTokensInMemory();
  emitSignedOut(reason === "revoked" ? "revoked" : "logout");
}

let channel: BroadcastChannel | null = null;
let channelListening = false;

function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  try {
    channel = new BroadcastChannel(SIGN_OUT_CHANNEL);
  } catch {
    channel = null;
  }
  return channel;
}

/** Tell every other tab this user is signed out. The sending tab does its own cleanup. */
export function broadcastSignOut(reason: SignedOutReason) {
  const message = { type: "signed-out", id: newSignOutId(), reason };
  seenSignOutIds.add(message.id);
  try {
    getChannel()?.postMessage(message);
  } catch { /* closed channel: the storage fallback still reaches the other tabs */ }
  try {
    localStorage.setItem(STORAGE_SIGNED_OUT, JSON.stringify(message));
  } catch { /* private browsing: BroadcastChannel above is the only path */ }
}

/**
 * The session was revoked (a SESSION_REVOKED 401): drop the tokens, tell this tab's app and
 * every other tab. Safe to call from many failing requests at once: only the first one, while
 * a token was still held, signs out.
 */
export function handleSessionRevoked() {
  const hadSession = getAccessToken() !== null || getRefreshToken() !== null;
  clearTokens();
  if (!hadSession) return;
  broadcastSignOut("revoked");
  emitSignedOut("revoked");
}

/**
 * Run `listener` when this user is signed out by another tab's logout, or by a revoked session
 * noticed here or in another tab. Not for this tab's own Sign out button, which cleans up itself.
 */
export function onSignedOut(listener: SignedOutListener): () => void {
  if (typeof window === "undefined") return () => {};
  signedOutListeners.add(listener);

  const bc = getChannel();
  const onMessage = (event: MessageEvent) => receiveSignOut(event.data);
  if (bc && !channelListening) {
    bc.addEventListener("message", onMessage);
    channelListening = true;
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_SIGNED_OUT || !event.newValue) return;
    try {
      receiveSignOut(JSON.parse(event.newValue));
    } catch { /* not ours */ }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    signedOutListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    if (bc && channelListening && signedOutListeners.size === 0) {
      bc.removeEventListener("message", onMessage);
      channelListening = false;
    }
  };
}

// ─── Session check before betting ────────────────────────────────────────────

/**
 * - `active`: `/auth/me` answered for this token (after at most one refresh).
 * - `revoked`: SESSION_REVOKED — the user logged out somewhere. Tokens are already dropped.
 * - `expired`: 401 and the one refresh failed too.
 * - `none`: this tab holds no session tokens at all, so there is nothing to check.
 * - `unknown`: the auth service could not be reached (network, 5xx). Not a sign-out.
 */
export type SessionCheck = "active" | "revoked" | "expired" | "none" | "unknown";

let lastActiveAt = 0;
let checkInFlight: Promise<SessionCheck> | null = null;

async function runSessionCheck(): Promise<SessionCheck> {
  const token = getAccessToken();
  const refreshToken = getRefreshToken();
  if (!token && !refreshToken) return "none";

  const classify = (error: unknown): SessionCheck | null => {
    if (isSessionRevokedError(error)) return "revoked";
    if (error instanceof AuthHttpError && (error.status === 401 || error.status === 403)) return null;
    return "unknown";
  };

  if (token) {
    try {
      await getMe(token);
      return "active";
    } catch (error) {
      const verdict = classify(error);
      if (verdict) return verdict;
    }
  }

  // Access token expired (any 401 that is not a revocation): one refresh, then ask again.
  const rt = getRefreshToken();
  if (!rt) return "expired";
  try {
    const next = await refreshTokensOnce(rt);
    setTokens(next.accessToken, next.refreshToken);
    await getMe(next.accessToken);
    return "active";
  } catch (error) {
    return classify(error) ?? "expired";
  }
}

/**
 * GET /auth/me (refreshing once on an ordinary 401). risk-engine's /sign-bet and /parlay/quote
 * do not look at the session, so this is what stops betting after a logout elsewhere.
 * `maxAgeMs` lets a polled caller reuse a recent `active` answer; pass 0 for a fresh one.
 * A `revoked` answer has already signed this tab (and the others) out.
 */
export async function checkSession({ maxAgeMs = 0 }: { maxAgeMs?: number } = {}): Promise<SessionCheck> {
  if (maxAgeMs > 0 && lastActiveAt > 0 && Date.now() - lastActiveAt < maxAgeMs && getAccessToken()) {
    return "active";
  }
  if (!checkInFlight) {
    checkInFlight = runSessionCheck().finally(() => {
      checkInFlight = null;
    });
  }
  const result = await checkInFlight;
  if (result === "active") lastActiveAt = Date.now();
  else lastActiveAt = 0;
  if (result === "revoked") handleSessionRevoked();
  return result;
}

/** Test hook: forget the cached `active` answer. */
export function resetSessionCheckCache() {
  lastActiveAt = 0;
  checkInFlight = null;
}
