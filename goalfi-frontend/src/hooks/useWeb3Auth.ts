import { useEffect, useRef, useState, useCallback } from "react";
import { useAccount, useChainId, useSignMessage, useDisconnect, useReconnect } from "wagmi";
import { useIsInitialized, useIsSignedIn, useSignOut as useCdpSignOut } from "@coinbase/cdp-hooks";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/store/useAppStore";
import {
  requestNonce,
  loginWeb3,
  logoutServer,
  getAccessToken,
  getRefreshToken,
  setTokens,
  clearTokens,
  getMe,
  refreshAccessToken,
  onTokensClearedElsewhere,
  onSignedOut,
  broadcastSignOut,
  checkSession,
} from "@/lib/auth";
import { walletAddressMatches } from "@/lib/walletAddress";
import { getFavorites } from "@/lib/api";

const BASE_SEPOLIA_CHAIN_ID = 84532;
const USER_REJECTED_SIGNATURE_PATTERNS = [
  "rejected",
  "denied",
  "4001",
  "cancelled by user",
];

interface SignInOptions {
  silent?: boolean;
}

function isUserRejectedSignatureError(message: string) {
  const lower = message.toLowerCase();
  return USER_REJECTED_SIGNATURE_PATTERNS.some((pattern) => lower.includes(pattern));
}

function isFlowCancellationError(message: string) {
  const lower = message.toLowerCase();
  return (
    lower.includes("sign-in was cancelled") ||
    lower.includes("wallet address changed") ||
    lower.includes("wallet disconnected")
  );
}

/**
 * Global auth hook — call once in App / MainApp.
 *
 * After the CDP wallet connects, this hook:
 * 1. Checks localStorage for an existing session (access token → GET /auth/me).
 * 2. If no session, waits for manual `signIn()` call from the UI.
 * 3. On disconnect, clears everything.
 */
export function useWeb3Auth({ runEffects = true } = {}) {
  const { address, isConnected, isConnecting, isReconnecting, status } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const { disconnect } = useDisconnect();
  const { reconnectAsync } = useReconnect();
  const { isInitialized: isCdpInitialized } = useIsInitialized();
  const { isSignedIn: isCdpSignedIn } = useIsSignedIn();
  const { signOut: signOutCdp } = useCdpSignOut();

  const {
    authUser,
    setAuth,
    clearAuth,
    hydrateFavorites,
    showToast,
    isAuthenticated,
    isSigningIn,
    setIsSigningIn,
  } = useAppStore(
    useShallow((s) => ({
      authUser: s.authUser,
      setAuth: s.setAuth,
      clearAuth: s.clearAuth,
      hydrateFavorites: s.hydrateFavorites,
      showToast: s.showToast,
      isAuthenticated: s.isAuthenticated,
      isSigningIn: s.isSigningIn,
      setIsSigningIn: s.setIsSigningIn,
    })),
  );

  const [autoLoginRetry, setAutoLoginRetry] = useState(0);
  const [authRestoreComplete, setAuthRestoreComplete] = useState(!runEffects);
  const [cdpReconnectPending, setCdpReconnectPending] = useState(false);

  const restoredRef = useRef(false);
  const restoreInFlightRef = useRef(false);
  const autoLoginRef = useRef(false);
  const wasConnectedRef = useRef(false);
  const addressRef = useRef(address);
  const isConnectedRef = useRef(isConnected);
  const disconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const signInAttemptRef = useRef(0);
  const signInPromiseRef = useRef<Promise<void> | null>(null);
  const autoLoginAddressRef = useRef<string | null>(null);
  const cdpReconnectInFlightRef = useRef(false);
  const cdpReconnectAttemptedRef = useRef(false);

  useEffect(() => {
    addressRef.current = address;
    if (address && !walletAddressMatches(autoLoginAddressRef.current, address)) {
      autoLoginAddressRef.current = null;
      setAutoLoginRetry(0);
    }
  }, [address]);

  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    if (!runEffects) return;

    if (!isCdpSignedIn) {
      cdpReconnectAttemptedRef.current = false;
      cdpReconnectInFlightRef.current = false;
      return;
    }

    if (isConnected) {
      cdpReconnectAttemptedRef.current = false;
      cdpReconnectInFlightRef.current = false;
      return;
    }

    if (
      !isCdpInitialized ||
      isConnecting ||
      isReconnecting ||
      status !== "disconnected" ||
      cdpReconnectAttemptedRef.current ||
      cdpReconnectInFlightRef.current
    ) {
      return;
    }

    cdpReconnectAttemptedRef.current = true;
    cdpReconnectInFlightRef.current = true;
    setCdpReconnectPending(true);
    void reconnectAsync()
      .catch((error) => {
        console.warn("[useWeb3Auth] CDP wallet reconnect failed:", error);
      })
      .finally(() => {
        cdpReconnectInFlightRef.current = false;
        setCdpReconnectPending(false);
      });
  }, [
    isCdpInitialized,
    isCdpSignedIn,
    isConnected,
    isConnecting,
    isReconnecting,
    reconnectAsync,
    runEffects,
    status,
  ]);

  useEffect(() => () => {
    if (disconnectTimeoutRef.current) {
      clearTimeout(disconnectTimeoutRef.current);
    }
  }, []);

  const cancelActiveSignIn = useCallback(() => {
    signInAttemptRef.current += 1;
    signInPromiseRef.current = null;
    setIsSigningIn(false);
  }, [setIsSigningIn]);

  const signOutBackend = useCallback(async () => {
    const token = getAccessToken();

    cancelActiveSignIn();
    clearTokens();
    clearAuth();
    autoLoginRef.current = false;
    autoLoginAddressRef.current = null;
    setAutoLoginRetry(0);

    if (token) {
      await logoutServer(token);
    }
  }, [cancelActiveSignIn, clearAuth]);

  // ─── Another tab signed out ─────────────────────────────────────────────────
  // This tab holds its own copy of the token, so without this it stays signed in and can still
  // place a bet or sign after the user logged out elsewhere.
  useEffect(() => {
    if (!runEffects) return;
    return onTokensClearedElsewhere(() => {
      cancelActiveSignIn();
      clearAuth();
      autoLoginRef.current = false;
      autoLoginAddressRef.current = null;
    });
  }, [runEffects, cancelActiveSignIn, clearAuth]);

  // ─── Signed out everywhere (#92, #38) ───────────────────────────────────────
  // A logout in another tab, or a session revoked by a logout on another device: clear this
  // tab's tokens, close the bet slip and disconnect the wallet. Leaving the wallet connected
  // would let the silent auto-login below sign straight back in.
  const disconnectRef = useRef(disconnect);
  disconnectRef.current = disconnect;
  const signOutCdpRef = useRef(signOutCdp);
  signOutCdpRef.current = signOutCdp;
  useEffect(() => {
    if (!runEffects) return;
    return onSignedOut((reason) => {
      cancelActiveSignIn();
      clearTokens();
      clearAuth();
      autoLoginRef.current = false;
      autoLoginAddressRef.current = null;
      const store = useAppStore.getState();
      store.closeBetFlow();
      store.closeParlayStakeDrawer();
      store.closeDrawer();
      try {
        disconnectRef.current();
      } catch (error) {
        console.warn("[useWeb3Auth] wallet disconnect after sign-out failed:", error);
      }
      void Promise.resolve()
        .then(() => signOutCdpRef.current())
        .catch((error) => console.warn("[useWeb3Auth] CDP sign-out after sign-out failed:", error));
      store.showToast(
        reason === "revoked" ? "You were signed out. Please sign in again." : "Signed out",
        { variant: "info" },
      );
    });
  }, [runEffects, cancelActiveSignIn, clearAuth]);

  // Re-check the session when the tab comes back: a logout on another device only shows up
  // as a SESSION_REVOKED from /auth/me. A revoked answer signs out through `onSignedOut`.
  useEffect(() => {
    if (!runEffects || typeof document === "undefined") return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!useAppStore.getState().isAuthenticated) return;
      void checkSession({ maxAgeMs: 15_000 }).then((result) => {
        if (result === "expired") {
          clearTokens();
          clearAuth();
        }
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [runEffects, clearAuth]);

  // ─── Restore session from localStorage on mount ────────────────────────────
  useEffect(() => {
    if (!runEffects || restoredRef.current) return;

    const token = getAccessToken();
    const savedRefreshToken = getRefreshToken();
    if (!token && !savedRefreshToken) {
      restoredRef.current = true;
      setAuthRestoreComplete(true);
      return;
    }

    if (
      !isCdpInitialized ||
      isConnecting ||
      isReconnecting ||
      cdpReconnectPending ||
      cdpReconnectInFlightRef.current ||
      (isCdpSignedIn && !address && status === "disconnected" && !cdpReconnectAttemptedRef.current)
    ) {
      return;
    }

    if (!isCdpSignedIn || !address) {
      // If CDP is signed in but wallet hasn't reconnected yet, don't clear the
      // saved session — wait for the wallet so restore can proceed properly.
      if (isCdpSignedIn && !address) return;
      restoredRef.current = true;
      clearTokens();
      clearAuth();
      setAuthRestoreComplete(true);
      return;
    }

    restoredRef.current = true;

    (async () => {
      restoreInFlightRef.current = true;
      try {
        const activeToken = token;
        if (!activeToken) throw new Error("Missing access token");

        const user = await getMe(activeToken);
        if (address && !walletAddressMatches(user.walletAddress, address)) {
          clearTokens();
          clearAuth();
          return;
        }

        setAuth(user, activeToken, savedRefreshToken ?? "");
        try {
          const fav = await getFavorites();
          hydrateFavorites({ matches: fav.matches, teams: fav.teams, leagues: fav.leagues });
        } catch { /* favorites optional */ }
      } catch {
        const rt = savedRefreshToken ?? getRefreshToken();
        if (rt) {
          try {
            const { accessToken, refreshToken } = await refreshAccessToken(rt);
            setTokens(accessToken, refreshToken);

            const user = await getMe(accessToken);
            if (address && !walletAddressMatches(user.walletAddress, address)) {
              clearTokens();
              clearAuth();
              return;
            }

            setAuth(user, accessToken, refreshToken);
            try {
              const fav = await getFavorites();
              hydrateFavorites({ matches: fav.matches, teams: fav.teams, leagues: fav.leagues });
            } catch { /* favorites optional */ }
          } catch {
            clearTokens();
            clearAuth();
          }
        } else {
          clearTokens();
          clearAuth();
        }
      } finally {
        restoreInFlightRef.current = false;
        setAuthRestoreComplete(true);
      }
    })();
  }, [
    address,
    cdpReconnectPending,
    clearAuth,
    hydrateFavorites,
    isCdpInitialized,
    isCdpSignedIn,
    isConnecting,
    isReconnecting,
    runEffects,
    setAuth,
    status,
  ]);

  // ─── Handle Account Switch ──────────────────────────────────────────────────
  useEffect(() => {
    if (!runEffects || !authRestoreComplete || restoreInFlightRef.current) return;

    if (isAuthenticated && authUser && address) {
      if (!walletAddressMatches(authUser.walletAddress, address)) {
        console.log("[useWeb3Auth] Account mismatch detected. Signing out old session...", {
          auth: authUser.walletAddress,
          wallet: address,
        });
        void signOutBackend();
      }
    }
  }, [address, isAuthenticated, authUser, signOutBackend, runEffects, authRestoreComplete]);

  // ─── On disconnect — clear auth ────────────────────────────────────────────
  // Only fire when isConnected transitions from true → false so we don't
  // wipe the restored session on initial mount before wagmi reconnects.
  useEffect(() => {
    if (!runEffects || !authRestoreComplete || restoreInFlightRef.current) return;

    if (isConnected && disconnectTimeoutRef.current) {
      clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }

    if (wasConnectedRef.current && !isConnected && isAuthenticated) {
      disconnectTimeoutRef.current = setTimeout(() => {
        disconnectTimeoutRef.current = null;
        if (!isConnectedRef.current && useAppStore.getState().isAuthenticated) {
          void signOutBackend();
        }
      }, 2500);
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected, isAuthenticated, signOutBackend, runEffects, authRestoreComplete]);

  const assertSignInStillValid = useCallback((attemptId: number, startAddress: string) => {
    if (signInAttemptRef.current !== attemptId) {
      throw new Error("Sign-in was cancelled.");
    }
    if (!isConnectedRef.current || !addressRef.current) {
      throw new Error("Wallet disconnected during sign-in. Please reconnect and try again.");
    }
    if (!walletAddressMatches(addressRef.current, startAddress)) {
      throw new Error("Wallet address changed. Please try again.");
    }
  }, []);

  // ─── Manual sign-in (SIWE flow) ───────────────────────────────────────────
  const signIn = useCallback(async (options: SignInOptions = {}) => {
    if (signInPromiseRef.current) return signInPromiseRef.current;

    if (!address || !isConnected) {
      if (!options.silent) showToast("Connect your wallet first", { variant: "warning" });
      return;
    }
    if (chainId !== BASE_SEPOLIA_CHAIN_ID) {
      if (!options.silent) showToast("Switch to Base Sepolia to sign in", { variant: "warning" });
      return;
    }

    const silent = options.silent === true;
    const startAddress = address;
    const attemptId = signInAttemptRef.current + 1;
    signInAttemptRef.current = attemptId;
    setIsSigningIn(true);

    const signInPromise = (async () => {
      // Tokens are stored before /auth/me so it can run authenticated; if the flow is cancelled
      // after that (wallet switched, signed out), they must not outlive the attempt.
      let storedAccessToken: string | null = null;
      let completed = false;
      try {
        assertSignInStillValid(attemptId, startAddress);
        if (useAppStore.getState().isAuthenticated) return;

        // Step 1: Get SIWE challenge
        const { message } = await requestNonce(startAddress, BASE_SEPOLIA_CHAIN_ID);
        assertSignInStillValid(attemptId, startAddress);

        // Step 2: Sign with wallet (personal_sign)
        const signature = await signMessageAsync({ message });
        assertSignInStillValid(attemptId, startAddress);

        // Step 3: Exchange for JWTs
        const { accessToken, refreshToken, user } = await loginWeb3(message, signature);
        assertSignInStillValid(attemptId, startAddress);

        if (!walletAddressMatches(user.walletAddress, startAddress)) {
          throw new Error("Authenticated wallet did not match the connected wallet. Please retry.");
        }

        setTokens(accessToken, refreshToken);
        storedAccessToken = accessToken;

        let hydratedUser = user;
        try {
          const me = await getMe(accessToken);
          assertSignInStillValid(attemptId, startAddress);
          if (walletAddressMatches(me.walletAddress, startAddress)) {
            hydratedUser = me;
          }
        } catch (error) {
          if (error instanceof Error && isFlowCancellationError(error.message)) {
            throw error;
          }
          // fallback to login payload user
        }

        setAuth(hydratedUser, accessToken, refreshToken);
        completed = true;
        setAutoLoginRetry(0);

        // Hydrate favorites after auth
        try {
          const fav = await getFavorites();
          hydrateFavorites({ matches: fav.matches, teams: fav.teams, leagues: fav.leagues });
        } catch { /* favorites optional */ }

        if (!silent) {
          showToast("Signed in successfully", { variant: "confirm" });
        }
      } catch (err) {
        // Only this attempt's own tokens: a newer session that replaced them is left alone.
        if (!completed && storedAccessToken && getAccessToken() === storedAccessToken) {
          clearTokens();
        }
        const msg = err instanceof Error ? err.message : "Sign-in failed";
        console.error("[useWeb3Auth] Sign-in error:", err);
        if (!silent && !isUserRejectedSignatureError(msg) && !isFlowCancellationError(msg)) {
          showToast(msg, { variant: "error" });
        }
      } finally {
        if (signInAttemptRef.current === attemptId) {
          setIsSigningIn(false);
          signInPromiseRef.current = null;
        }
      }
    })();

    signInPromiseRef.current = signInPromise;
    return signInPromise;
  }, [address, isConnected, chainId, showToast, setIsSigningIn, assertSignInStillValid, signMessageAsync, setAuth, hydrateFavorites]);

  // ─── Auto-login after CDP wallet connects ──────────────────────────────────
  // Retries once on failure (wallet may not be fully initialized on first connect).
  useEffect(() => {
    if (!runEffects) return;
    if (!authRestoreComplete || restoreInFlightRef.current) return;
    if (!isConnected || !address || isAuthenticated || isSigningIn) return;
    if (autoLoginAddressRef.current && walletAddressMatches(autoLoginAddressRef.current, address)) return;

    const delay = autoLoginRetry === 0 ? 800 : 2500;
    const timer = setTimeout(() => {
      if (isAuthenticated || !isConnected || !address || isSigningIn) return;
      if (autoLoginAddressRef.current && walletAddressMatches(autoLoginAddressRef.current, address)) return;
      autoLoginRef.current = true;
      autoLoginAddressRef.current = address;
      void signIn({ silent: true }).finally(() => {
        if (!useAppStore.getState().isAuthenticated && autoLoginRetry < 1) {
          autoLoginAddressRef.current = null;
          setAutoLoginRetry((c) => c + 1);
        }
      });
    }, delay);

    return () => clearTimeout(timer);
  }, [isConnected, address, isAuthenticated, autoLoginRetry, signIn, showToast, isSigningIn, runEffects, authRestoreComplete]);

  // ─── Manual sign-out ──────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    // The backend revokes every session on logout; tell this browser's other tabs now.
    broadcastSignOut("logout");
    const signOutPromise = signOutBackend();
    disconnect();
    await signOutPromise;
    showToast("Signed out", { variant: "info" });
  }, [signOutBackend, disconnect, showToast]);

  return { signIn, signOut, isSigningIn, isAuthenticated };
}
