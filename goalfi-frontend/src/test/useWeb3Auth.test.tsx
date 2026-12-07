import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useWeb3Auth } from "@/hooks/useWeb3Auth";
import { useAppStore } from "@/store/useAppStore";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  handleSessionRevoked,
  setTokens,
  type AuthUser,
} from "@/lib/auth";
import type * as AuthModule from "@/lib/auth";
import type * as ApiModule from "@/lib/api";

/**
 * useWeb3Auth drives SIWE sign-in, session restore and every way a session ends (sign out,
 * wallet switch, wallet disconnect, another tab logging out, a revoked session). The wallet
 * (wagmi + CDP) and the auth network calls are mocked; token storage, the store and the
 * cross-tab sign-out plumbing in `@/lib/auth` are the real ones.
 */

const ADDR_A = `0x${"a".repeat(40)}`;
const ADDR_B = `0x${"b".repeat(40)}`;
const BASE_SEPOLIA = 84532;

const m = vi.hoisted(() => ({
  wallet: {
    address: undefined as string | undefined,
    isConnected: false,
    isConnecting: false,
    isReconnecting: false,
    status: "disconnected" as "connected" | "connecting" | "reconnecting" | "disconnected",
    chainId: 84532,
  },
  cdp: { isInitialized: true, isSignedIn: false },
  signMessageAsync: vi.fn<(args: { message: string }) => Promise<string>>(),
  disconnect: vi.fn<() => void>(),
  reconnectAsync: vi.fn<() => Promise<unknown>>(),
  signOutCdp: vi.fn<() => Promise<void>>(),
  requestNonce: vi.fn<(address: string, chainId: number) => Promise<{ message: string; expiresAt: string }>>(),
  loginWeb3: vi.fn<(message: string, signature: string) => Promise<{ accessToken: string; refreshToken: string; user: AuthUser }>>(),
  logoutServer: vi.fn<(token: string) => Promise<void>>(),
  getMe: vi.fn<(token: string) => Promise<AuthUser>>(),
  refreshAccessToken: vi.fn<(rt: string) => Promise<{ accessToken: string; refreshToken: string }>>(),
  checkSession: vi.fn<(opts?: { maxAgeMs?: number }) => Promise<string>>(),
  getFavorites: vi.fn<() => Promise<unknown>>(),
  broadcastSignOut: vi.fn<(reason: string) => void>(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({ ...m.wallet }),
  useChainId: () => m.wallet.chainId,
  useSignMessage: () => ({ signMessageAsync: m.signMessageAsync }),
  useDisconnect: () => ({ disconnect: m.disconnect }),
  useReconnect: () => ({ reconnectAsync: m.reconnectAsync }),
}));

vi.mock("@coinbase/cdp-hooks", () => ({
  useIsInitialized: () => ({ isInitialized: m.cdp.isInitialized }),
  useIsSignedIn: () => ({ isSignedIn: m.cdp.isSignedIn }),
  useSignOut: () => ({ signOut: m.signOutCdp }),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof AuthModule>();
  return {
    ...actual,
    broadcastSignOut: (reason: AuthModule.SignedOutReason) => {
      m.broadcastSignOut(reason);
      actual.broadcastSignOut(reason);
    },
    requestNonce: (address: string, chainId: number) => m.requestNonce(address, chainId),
    loginWeb3: (message: string, signature: string) => m.loginWeb3(message, signature),
    logoutServer: (token: string) => m.logoutServer(token),
    getMe: (token: string) => m.getMe(token),
    refreshAccessToken: (rt: string) => m.refreshAccessToken(rt),
    checkSession: (opts?: { maxAgeMs?: number }) => m.checkSession(opts),
  };
});

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getFavorites: () => m.getFavorites(),
}));

const user = (walletAddress: string, id = "u1"): AuthUser => ({ _id: id, walletAddress, displayName: null });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const connect = (address: string) => {
  m.wallet.address = address;
  m.wallet.isConnected = true;
  m.wallet.status = "connected";
  m.cdp.isSignedIn = true;
};

const disconnectWallet = () => {
  m.wallet.address = undefined;
  m.wallet.isConnected = false;
  m.wallet.status = "disconnected";
};

const toast = () => useAppStore.getState().toastMessage;
const state = () => useAppStore.getState();

/** Wire a backend that signs `address` in successfully. */
function happyBackend(address: string) {
  m.requestNonce.mockResolvedValue({ message: `sign in as ${address}`, expiresAt: "later" });
  m.signMessageAsync.mockResolvedValue("0xsig");
  m.loginWeb3.mockResolvedValue({ accessToken: "access-new", refreshToken: "refresh-new", user: user(address, "login") });
  m.getMe.mockResolvedValue(user(address, "me"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});

  m.wallet.address = undefined;
  m.wallet.isConnected = false;
  m.wallet.isConnecting = false;
  m.wallet.isReconnecting = false;
  m.wallet.status = "disconnected";
  m.wallet.chainId = BASE_SEPOLIA;
  m.cdp.isInitialized = true;
  m.cdp.isSignedIn = false;

  for (const fn of [
    m.signMessageAsync, m.disconnect, m.reconnectAsync, m.signOutCdp, m.requestNonce, m.loginWeb3,
    m.logoutServer, m.getMe, m.refreshAccessToken, m.checkSession, m.getFavorites, m.broadcastSignOut,
  ]) fn.mockReset();
  m.reconnectAsync.mockResolvedValue(undefined);
  m.signOutCdp.mockResolvedValue(undefined);
  m.logoutServer.mockResolvedValue(undefined);
  m.getFavorites.mockResolvedValue({ matches: [{ id: 7, name: "A v B" }], teams: [], leagues: [] });
  m.checkSession.mockResolvedValue("active");

  clearTokens();
  useAppStore.getState().clearAuth();
  useAppStore.setState({ toastMessage: null, betFlowOpen: false, drawerOpen: false, parlayStakeDrawerOpen: false });
});

afterEach(() => {
  clearTokens();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ─── Manual SIWE sign-in (effects off, so no auto-login or restore interferes) ──────────

describe("signIn", () => {
  const render = () => renderHook(() => useWeb3Auth({ runEffects: false }));

  beforeEach(() => connect(ADDR_A));

  it("runs nonce → sign → login, stores the tokens and the /auth/me user, and hydrates favorites", async () => {
    happyBackend(ADDR_A);
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(m.requestNonce).toHaveBeenCalledWith(ADDR_A, BASE_SEPOLIA);
    expect(m.signMessageAsync).toHaveBeenCalledWith({ message: `sign in as ${ADDR_A}` });
    expect(m.loginWeb3).toHaveBeenCalledWith(`sign in as ${ADDR_A}`, "0xsig");
    expect(getAccessToken()).toBe("access-new");
    expect(getRefreshToken()).toBe("refresh-new");
    expect(state().isAuthenticated).toBe(true);
    expect(state().authUser?._id).toBe("me");
    expect(state().accessToken).toBe("access-new");
    expect(state().favoritedMatchIds).toEqual(["7"]);
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isSigningIn).toBe(false);
    expect(toast()).toMatchObject({ message: "Signed in successfully", variant: "confirm" });
  });

  it("shows isSigningIn while the flow is pending", async () => {
    happyBackend(ADDR_A);
    const sig = deferred<string>();
    m.signMessageAsync.mockReturnValue(sig.promise);
    const { result } = render();

    let p: Promise<void> | undefined;
    act(() => {
      p = result.current.signIn();
    });
    expect(result.current.isSigningIn).toBe(true);

    await act(async () => {
      sig.resolve("0xsig");
      await p;
    });
    expect(result.current.isSigningIn).toBe(false);
    expect(state().isAuthenticated).toBe(true);
  });

  it("falls back to the login payload user when /auth/me fails", async () => {
    happyBackend(ADDR_A);
    m.getMe.mockRejectedValue(new Error("503"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(state().isAuthenticated).toBe(true);
    expect(state().authUser?._id).toBe("login");
  });

  it("ignores an /auth/me user for a different wallet and keeps the login payload user", async () => {
    happyBackend(ADDR_A);
    m.getMe.mockResolvedValue(user(ADDR_B, "other"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(state().authUser?._id).toBe("login");
    expect(state().authUser?.walletAddress).toBe(ADDR_A);
  });

  it("still signs in when favorites fail to load", async () => {
    happyBackend(ADDR_A);
    m.getFavorites.mockRejectedValue(new Error("favorites down"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(state().isAuthenticated).toBe(true);
    expect(toast()?.message).toBe("Signed in successfully");
  });

  it.each([
    "User rejected the request.",
    "MetaMask Tx Signature: User denied message signature.",
    "code 4001",
    "Signing cancelled by user",
  ])("a rejected signature (%s) leaves no session and shows no error toast", async (message) => {
    happyBackend(ADDR_A);
    m.signMessageAsync.mockRejectedValue(new Error(message));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(m.loginWeb3).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(result.current.isSigningIn).toBe(false);
    expect(toast()).toBeNull();
  });

  it("a backend login failure shows the error and leaves no tokens or auth", async () => {
    happyBackend(ADDR_A);
    m.loginWeb3.mockRejectedValue(new Error("Invalid signature"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(result.current.isSigningIn).toBe(false);
    expect(toast()).toMatchObject({ message: "Invalid signature", variant: "error" });
  });

  it("a nonce failure shows the error and never asks the wallet to sign", async () => {
    m.requestNonce.mockRejectedValue(new Error("Nonce service unavailable"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(m.signMessageAsync).not.toHaveBeenCalled();
    expect(toast()).toMatchObject({ message: "Nonce service unavailable", variant: "error" });
  });

  it("a non-Error failure falls back to a generic message", async () => {
    happyBackend(ADDR_A);
    m.loginWeb3.mockRejectedValue("boom");
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(toast()).toMatchObject({ message: "Sign-in failed", variant: "error" });
    expect(state().isAuthenticated).toBe(false);
  });

  it("refuses a login whose user is a different wallet and stores no tokens", async () => {
    happyBackend(ADDR_A);
    m.loginWeb3.mockResolvedValue({ accessToken: "x", refreshToken: "y", user: user(ADDR_B) });
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(toast()?.message).toMatch(/did not match the connected wallet/);
  });

  it("silent sign-in shows no toast on success or failure", async () => {
    happyBackend(ADDR_A);
    m.loginWeb3.mockRejectedValueOnce(new Error("Invalid signature"));
    const { result } = render();

    await act(async () => {
      await result.current.signIn({ silent: true });
    });
    expect(toast()).toBeNull();
    expect(state().isAuthenticated).toBe(false);

    await act(async () => {
      await result.current.signIn({ silent: true });
    });
    expect(state().isAuthenticated).toBe(true);
    expect(toast()).toBeNull();
  });

  it("asks to connect the wallet first when none is connected (silent: no toast)", async () => {
    disconnectWallet();
    const { result } = render();

    await act(async () => {
      await result.current.signIn({ silent: true });
    });
    expect(toast()).toBeNull();

    await act(async () => {
      await result.current.signIn();
    });
    expect(toast()).toMatchObject({ message: "Connect your wallet first", variant: "warning" });
    expect(m.requestNonce).not.toHaveBeenCalled();
    expect(result.current.isSigningIn).toBe(false);
  });

  it("asks to switch to Base Sepolia on any other chain", async () => {
    m.wallet.chainId = 1;
    const { result } = render();

    await act(async () => {
      await result.current.signIn({ silent: true });
    });
    expect(toast()).toBeNull();

    await act(async () => {
      await result.current.signIn();
    });
    expect(toast()).toMatchObject({ message: "Switch to Base Sepolia to sign in", variant: "warning" });
    expect(m.requestNonce).not.toHaveBeenCalled();
  });

  it("does nothing when already authenticated", async () => {
    happyBackend(ADDR_A);
    useAppStore.getState().setAuth(user(ADDR_A), "existing", "existing-r");
    const { result } = render();

    await act(async () => {
      await result.current.signIn();
    });

    expect(m.requestNonce).not.toHaveBeenCalled();
    expect(result.current.isSigningIn).toBe(false);
  });

  it("a second call while one is in flight shares it instead of asking for a second signature", async () => {
    happyBackend(ADDR_A);
    const sig = deferred<string>();
    m.signMessageAsync.mockReturnValue(sig.promise);
    const { result } = render();

    let first: Promise<void> | undefined;
    let second: Promise<void> | undefined;
    await act(async () => {
      first = result.current.signIn();
      second = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(second).toBeDefined();
    expect(m.requestNonce).toHaveBeenCalledTimes(1);
    expect(m.signMessageAsync).toHaveBeenCalledTimes(1);

    await act(async () => {
      sig.resolve("0xsig");
      await Promise.all([first, second]);
    });
    expect(m.loginWeb3).toHaveBeenCalledTimes(1);
    expect(state().isAuthenticated).toBe(true);
  });

  it("abandons the flow without a session or error toast if the wallet switches mid-signature", async () => {
    happyBackend(ADDR_A);
    const sig = deferred<string>();
    m.signMessageAsync.mockReturnValue(sig.promise);
    const { result, rerender } = render();

    let p: Promise<void> | undefined;
    await act(async () => {
      p = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });

    m.wallet.address = ADDR_B;
    rerender();

    await act(async () => {
      sig.resolve("0xsig");
      await p;
    });

    expect(m.loginWeb3).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(toast()).toBeNull();
    expect(result.current.isSigningIn).toBe(false);
  });

  it("abandons the flow if the wallet disconnects while the backend login is pending", async () => {
    happyBackend(ADDR_A);
    const login = deferred<{ accessToken: string; refreshToken: string; user: AuthUser }>();
    m.loginWeb3.mockReturnValue(login.promise);
    const { result, rerender } = render();

    let p: Promise<void> | undefined;
    await act(async () => {
      p = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(m.loginWeb3).toHaveBeenCalled();

    disconnectWallet();
    rerender();

    await act(async () => {
      login.resolve({ accessToken: "late", refreshToken: "late-r", user: user(ADDR_A) });
      await p;
    });

    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(toast()).toBeNull();
  });

  it("signing out during a pending sign-in cancels it: a late login response is not stored", async () => {
    happyBackend(ADDR_A);
    const login = deferred<{ accessToken: string; refreshToken: string; user: AuthUser }>();
    m.loginWeb3.mockReturnValue(login.promise);
    const { result } = render();

    let p: Promise<void> | undefined;
    await act(async () => {
      p = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });

    await act(async () => {
      await result.current.signOut();
    });
    expect(result.current.isSigningIn).toBe(false);

    await act(async () => {
      login.resolve({ accessToken: "late", refreshToken: "late-r", user: user(ADDR_A) });
      await p;
    });

    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(toast()).toMatchObject({ message: "Signed out" });
  });

  it("a new sign-in can start after a cancelled one", async () => {
    happyBackend(ADDR_A);
    const sig = deferred<string>();
    m.signMessageAsync.mockReturnValueOnce(sig.promise);
    const { result } = render();

    let stale: Promise<void> | undefined;
    await act(async () => {
      stale = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await result.current.signOut();
    });

    await act(async () => {
      await result.current.signIn();
    });
    expect(state().isAuthenticated).toBe(true);

    // The stale attempt finishing later must not undo the new session or flip isSigningIn.
    await act(async () => {
      sig.resolve("0xstale");
      await stale;
    });
    expect(state().isAuthenticated).toBe(true);
    expect(getAccessToken()).toBe("access-new");
    expect(result.current.isSigningIn).toBe(false);
  });

  it("a wallet switch during /auth/me leaves no tokens behind", async () => {
    happyBackend(ADDR_A);
    const me = deferred<AuthUser>();
    m.getMe.mockReturnValue(me.promise);
    const { result, rerender } = render();

    let pending: Promise<void> | undefined;
    await act(async () => {
      pending = result.current.signIn();
      await vi.advanceTimersByTimeAsync(0);
    });
    // Wallet A's tokens are stored while /auth/me is in flight; then the user switches to B.
    m.wallet.address = ADDR_B;
    rerender();
    await act(async () => {
      me.resolve(user(ADDR_A));
      await pending;
    });

    expect(state().isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
});

// ─── signOut ────────────────────────────────────────────────────────────────

describe("signOut", () => {
  it("revokes the server session, clears tokens and auth, disconnects and tells other tabs", async () => {
    connect(ADDR_A);
    setTokens("access-1", "refresh-1");
    useAppStore.getState().setAuth(user(ADDR_A), "access-1", "refresh-1");
    const { result } = renderHook(() => useWeb3Auth({ runEffects: false }));

    await act(async () => {
      await result.current.signOut();
    });

    expect(m.logoutServer).toHaveBeenCalledWith("access-1");
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(state().authUser).toBeNull();
    expect(m.disconnect).toHaveBeenCalled();
    expect(m.broadcastSignOut).toHaveBeenCalledWith("logout");
    expect(toast()).toMatchObject({ message: "Signed out", variant: "info" });
  });

  it("skips the server logout when there is no token", async () => {
    const { result } = renderHook(() => useWeb3Auth({ runEffects: false }));
    await act(async () => {
      await result.current.signOut();
    });
    expect(m.logoutServer).not.toHaveBeenCalled();
    expect(m.disconnect).toHaveBeenCalled();
  });
});

// ─── Session restore on mount ───────────────────────────────────────────────

describe("session restore", () => {
  it("restores a saved session for the connected wallet without a new signature", async () => {
    connect(ADDR_A);
    setTokens("access-1", "refresh-1");
    m.getMe.mockResolvedValue(user(ADDR_A, "restored"));

    const { result } = renderHook(() => useWeb3Auth());
    await flush();

    expect(m.getMe).toHaveBeenCalledWith("access-1");
    expect(result.current.isAuthenticated).toBe(true);
    expect(state().authUser?._id).toBe("restored");
    expect(state().favoritedMatchIds).toEqual(["7"]);

    await flush(5000);
    expect(m.requestNonce).not.toHaveBeenCalled();
  });

  it("a saved session for another wallet is dropped", async () => {
    connect(ADDR_B);
    setTokens("access-1", "refresh-1");
    m.getMe.mockResolvedValue(user(ADDR_A));
    m.requestNonce.mockRejectedValue(new Error("stop auto login here"));

    renderHook(() => useWeb3Auth());
    await flush();

    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
  });

  it("refreshes an expired access token and restores the session", async () => {
    connect(ADDR_A);
    setTokens("stale", "refresh-1");
    m.getMe.mockImplementation(async (token) => {
      if (token === "stale") throw new Error("401");
      return user(ADDR_A, "refreshed");
    });
    m.refreshAccessToken.mockResolvedValue({ accessToken: "access-2", refreshToken: "refresh-2" });

    renderHook(() => useWeb3Auth());
    await flush();

    expect(m.refreshAccessToken).toHaveBeenCalledWith("refresh-1");
    expect(getAccessToken()).toBe("access-2");
    expect(getRefreshToken()).toBe("refresh-2");
    expect(state().isAuthenticated).toBe(true);
    expect(state().accessToken).toBe("access-2");
    expect(state().favoritedMatchIds).toEqual(["7"]);
  });

  it("drops everything when the refresh also fails", async () => {
    connect(ADDR_A);
    setTokens("stale", "refresh-1");
    m.getMe.mockRejectedValue(new Error("401"));
    m.refreshAccessToken.mockRejectedValue(new Error("refresh expired"));
    m.requestNonce.mockRejectedValue(new Error("stop auto login here"));

    renderHook(() => useWeb3Auth());
    await flush();

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
  });

  it("drops a refreshed session that belongs to another wallet", async () => {
    connect(ADDR_A);
    setTokens("stale", "refresh-1");
    m.getMe.mockImplementation(async (token) => {
      if (token === "stale") throw new Error("401");
      return user(ADDR_B);
    });
    m.refreshAccessToken.mockResolvedValue({ accessToken: "access-2", refreshToken: "refresh-2" });
    m.requestNonce.mockRejectedValue(new Error("stop auto login here"));

    renderHook(() => useWeb3Auth());
    await flush();

    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
  });

  it("clears saved tokens when the embedded wallet is signed out", async () => {
    setTokens("access-1", "refresh-1");
    m.cdp.isSignedIn = false;

    renderHook(() => useWeb3Auth());
    await flush();

    expect(m.getMe).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
  });

  it("waits for CDP to initialise before touching saved tokens", async () => {
    setTokens("access-1", "refresh-1");
    m.cdp.isInitialized = false;

    const { rerender } = renderHook(() => useWeb3Auth());
    await flush();
    expect(getAccessToken()).toBe("access-1");

    connect(ADDR_A);
    m.cdp.isInitialized = true;
    m.getMe.mockResolvedValue(user(ADDR_A));
    rerender();
    await flush();

    expect(state().isAuthenticated).toBe(true);
  });

  it("reconnects the CDP wallet once and restores after it comes back", async () => {
    setTokens("access-1", "refresh-1");
    m.cdp.isSignedIn = true;
    const reconnect = deferred<unknown>();
    m.reconnectAsync.mockReturnValue(reconnect.promise);
    m.getMe.mockResolvedValue(user(ADDR_A));

    const { rerender } = renderHook(() => useWeb3Auth());
    await flush();

    expect(m.reconnectAsync).toHaveBeenCalledTimes(1);
    expect(m.getMe).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("access-1");

    connect(ADDR_A);
    await act(async () => {
      reconnect.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
    });
    rerender();
    await flush();

    expect(m.reconnectAsync).toHaveBeenCalledTimes(1);
    expect(state().isAuthenticated).toBe(true);
  });

  it("keeps the saved session when the CDP reconnect fails (it waits for the wallet)", async () => {
    setTokens("access-1", "refresh-1");
    m.cdp.isSignedIn = true;
    m.reconnectAsync.mockRejectedValue(new Error("no wallet"));

    renderHook(() => useWeb3Auth());
    await flush();
    await flush();

    expect(m.reconnectAsync).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("access-1");
    expect(state().isAuthenticated).toBe(false);
  });
});

// ─── Auto-login ─────────────────────────────────────────────────────────────

describe("auto-login", () => {
  it("silently signs in a freshly connected wallet with no saved session", async () => {
    connect(ADDR_A);
    happyBackend(ADDR_A);

    renderHook(() => useWeb3Auth());
    await flush();
    expect(m.requestNonce).not.toHaveBeenCalled();

    await flush(800);
    expect(state().isAuthenticated).toBe(true);
    expect(toast()).toBeNull();
  });

  it("retries once after a failure, then stops", async () => {
    connect(ADDR_A);
    happyBackend(ADDR_A);
    m.loginWeb3.mockRejectedValue(new Error("Invalid signature"));

    renderHook(() => useWeb3Auth());
    await flush(800);
    expect(m.loginWeb3).toHaveBeenCalledTimes(1);

    await flush(2500);
    expect(m.loginWeb3).toHaveBeenCalledTimes(2);

    await flush(10_000);
    expect(m.loginWeb3).toHaveBeenCalledTimes(2);
    expect(state().isAuthenticated).toBe(false);
    expect(toast()).toBeNull();
  });

  it("does not auto-login while disconnected", async () => {
    renderHook(() => useWeb3Auth());
    await flush(10_000);
    expect(m.requestNonce).not.toHaveBeenCalled();
  });
});

// ─── Ending a session from the outside ──────────────────────────────────────

async function renderSignedIn(address = ADDR_A) {
  connect(address);
  setTokens("access-1", "refresh-1");
  m.getMe.mockResolvedValue(user(address));
  const hook = renderHook(() => useWeb3Auth());
  await flush();
  expect(state().isAuthenticated).toBe(true);
  return hook;
}

describe("wallet switch and disconnect", () => {
  it("switching to another wallet signs the old session out on the server and locally", async () => {
    const { rerender } = await renderSignedIn(ADDR_A);
    m.requestNonce.mockRejectedValue(new Error("stop auto login here"));

    m.wallet.address = ADDR_B;
    rerender();
    await flush();

    expect(m.logoutServer).toHaveBeenCalledWith("access-1");
    expect(getAccessToken()).toBeNull();
    expect(state().isAuthenticated).toBe(false);
    expect(state().authUser).toBeNull();
  });

  it("then signs the new wallet in automatically", async () => {
    const { rerender } = await renderSignedIn(ADDR_A);
    happyBackend(ADDR_B);

    m.wallet.address = ADDR_B;
    rerender();
    await flush();
    await flush(800);

    expect(m.requestNonce).toHaveBeenCalledWith(ADDR_B, BASE_SEPOLIA);
    expect(state().isAuthenticated).toBe(true);
    expect(state().authUser?.walletAddress).toBe(ADDR_B);
  });

  it("a wallet that stays disconnected for 2.5s ends the session", async () => {
    const { rerender } = await renderSignedIn();

    disconnectWallet();
    rerender();
    await flush(2000);
    expect(state().isAuthenticated).toBe(true);

    await flush(600);
    expect(state().isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(m.logoutServer).toHaveBeenCalledWith("access-1");
  });

  it("a brief disconnect that reconnects within 2.5s keeps the session", async () => {
    const { rerender } = await renderSignedIn();

    disconnectWallet();
    rerender();
    await flush(1000);

    connect(ADDR_A);
    rerender();
    await flush(5000);

    expect(state().isAuthenticated).toBe(true);
    expect(getAccessToken()).toBe("access-1");
    expect(m.logoutServer).not.toHaveBeenCalled();
  });

  it("unmounting cancels a pending disconnect sign-out", async () => {
    const { rerender, unmount } = await renderSignedIn();

    disconnectWallet();
    rerender();
    await flush(100);
    unmount();
    await flush(5000);

    expect(state().isAuthenticated).toBe(true);
    expect(m.logoutServer).not.toHaveBeenCalled();
  });
});

describe("signed out elsewhere", () => {
  it("another tab clearing the tokens clears this tab's auth", async () => {
    await renderSignedIn();

    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "goalfi_access_token", oldValue: "access-1", newValue: null }));
    });

    expect(state().isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it("a revoked session clears auth, closes the bet UI, disconnects both wallets and says why", async () => {
    await renderSignedIn();
    useAppStore.setState({ betFlowOpen: true, drawerOpen: true, parlayStakeDrawerOpen: true });

    await act(async () => {
      handleSessionRevoked();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(state().isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(state().betFlowOpen).toBe(false);
    expect(state().drawerOpen).toBe(false);
    expect(state().parlayStakeDrawerOpen).toBe(false);
    expect(m.disconnect).toHaveBeenCalled();
    expect(m.signOutCdp).toHaveBeenCalled();
    expect(toast()).toMatchObject({ message: "You were signed out. Please sign in again.", variant: "info" });
  });

  it("a logout broadcast from another tab signs this one out with a plain toast", async () => {
    await renderSignedIn();

    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", {
        key: "goalfi_signed_out",
        newValue: JSON.stringify({ type: "signed-out", id: `test-${Math.random()}`, reason: "logout" }),
      }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(state().isAuthenticated).toBe(false);
    expect(toast()).toMatchObject({ message: "Signed out", variant: "info" });
  });

  it("still finishes the local sign-out when disconnecting the wallets throws", async () => {
    await renderSignedIn();
    m.disconnect.mockImplementation(() => {
      throw new Error("connector gone");
    });
    m.signOutCdp.mockRejectedValue(new Error("cdp gone"));

    await act(async () => {
      handleSessionRevoked();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(state().isAuthenticated).toBe(false);
    expect(toast()?.message).toBe("You were signed out. Please sign in again.");
  });

  it("does not auto-login straight back in after being revoked (the wallet was disconnected)", async () => {
    const { rerender } = await renderSignedIn();
    m.disconnect.mockImplementation(() => disconnectWallet());
    happyBackend(ADDR_A);

    await act(async () => {
      handleSessionRevoked();
      await vi.advanceTimersByTimeAsync(0);
    });
    rerender();
    await flush(10_000);

    expect(m.requestNonce).not.toHaveBeenCalled();
    expect(state().isAuthenticated).toBe(false);
  });
});

describe("session re-check when the tab becomes visible", () => {
  const setVisibility = (value: DocumentVisibilityState) =>
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });

  afterEach(() => setVisibility("visible"));

  const show = () =>
    act(async () => {
      setVisibility("visible");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });

  it("signs out when the session has expired", async () => {
    await renderSignedIn();
    m.checkSession.mockResolvedValue("expired");

    await show();

    expect(m.checkSession).toHaveBeenCalledWith({ maxAgeMs: 15_000 });
    expect(state().isAuthenticated).toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it("keeps an active session", async () => {
    await renderSignedIn();
    m.checkSession.mockResolvedValue("active");

    await show();

    expect(state().isAuthenticated).toBe(true);
    expect(getAccessToken()).toBe("access-1");
  });

  it("does not check when hidden or signed out", async () => {
    renderHook(() => useWeb3Auth());
    await flush();

    await show();
    expect(m.checkSession).not.toHaveBeenCalled();

    await act(async () => {
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(m.checkSession).not.toHaveBeenCalled();
  });
});
