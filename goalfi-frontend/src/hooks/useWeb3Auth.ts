import { useCallback, useEffect } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useSolanaWallet, disconnectWallet, restoreSession } from "@/solana/wallet";
import { useConnectModal } from "@/components/auth/SolanaConnectModal";

let restored = false;

/**
 * Solana sign-in: the connected wallet IS the session. A Wallet Standard wallet (Phantom,
 * Solflare, ...) or the in-app Demo Wallet maps onto the store's existing auth fields, so every
 * screen that gated on `isAuthenticated` keeps working. Bets, LP and payouts are all signed
 * on-chain, so there is no server session to keep alive.
 */
export function useWeb3Auth({ runEffects = true } = {}) {
  const address = useSolanaWallet((s) => s.address);
  const status = useSolanaWallet((s) => s.status);
  const walletName = useSolanaWallet((s) => s.walletName);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const openConnect = useConnectModal((s) => s.open);

  useEffect(() => {
    if (!runEffects || restored) return;
    restored = true;
    restoreSession();
  }, [runEffects]);

  useEffect(() => {
    if (!runEffects) return;
    const store = useAppStore.getState();
    if (address) {
      if (store.authUser?.walletAddress !== address) {
        store.setAuth({ _id: address, walletAddress: address, displayName: walletName }, "", "");
      }
    } else if (status === "disconnected" && store.isAuthenticated) {
      store.clearAuth();
    }
  }, [runEffects, address, status, walletName]);

  const signIn = useCallback(async () => {
    openConnect();
  }, [openConnect]);

  const signOut = useCallback(async () => {
    await disconnectWallet();
    useAppStore.getState().clearAuth();
  }, []);

  return { signIn, signOut, isSigningIn: status === "connecting", isAuthenticated };
}
