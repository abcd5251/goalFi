import { useEffect } from "react";
import { useReadContract } from "wagmi";
import { VAULT_ADDRESS, USDC_ADDRESS } from "@/config/constants";
import { GOALFI_VAULT_ABI, ERC4626_ABI, ERC20_BALANCE_ABI } from "@/config/vault";

// GoalFiVault_V5_Atomic read hooks
// V5 exposes: riskEngineSigner, totalAssets, asset, lockedAssets, freeAssets,
// claimableWinnings, usedTickets, MAX_UTILIZATION_BPS, PARLAY_NFT, etc.

/** Read a user's claimable winnings from the vault */
export function useVaultBalance(user: `0x${string}` | undefined) {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "claimableWinnings",
    args: user ? [user] : undefined,
    query: { enabled: !!user },
  });
}

/** Read total assets held in the vault */
export function useVaultTotalAssets() {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "totalAssets",
  });
}

/** Read the asset (USDC) address stored in the vault */
export function useConvertToShares(_assets?: bigint) {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "asset",
  });
}

/** Alias — returns asset address */
export function useConvertToAssets(_shares?: bigint) {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "asset",
  });
}

/** Read the risk engine signer address */
export function useVaultRiskEngine() {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "riskEngineSigner",
  });
}

/** Read locked assets (active bets) */
export function useVaultLockedAssets() {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "lockedAssets",
  });
}

/** Read free assets (available for withdrawals) */
export function useVaultFreeAssets() {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "freeAssets",
  });
}

/** USDC decimals (6) */
export function useVaultDecimals() {
  return useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_BALANCE_ABI,
    functionName: "decimals",
  });
}

/** USDC symbol */
export function useVaultSymbol() {
  return useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_BALANCE_ABI,
    functionName: "symbol",
  });
}

/**
 * Active NAV, straight from the vault (1e6-scaled, same as USDC).
 * Backs the Active NAV tile when the risk-engine profile is unavailable.
 */
export function useVaultLpNav() {
  return useReadContract({
    address: VAULT_ADDRESS,
    abi: ERC4626_ABI,
    functionName: "lpNav",
  });
}

/** Read real on-chain USDC balance for a wallet */
export function useUsdcBalance(user: `0x${string}` | undefined) {
  return useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_BALANCE_ABI,
    functionName: "balanceOf",
    args: user ? [user] : undefined,
    // This is the figure every stake sheet gates on, so it cannot ride the app-wide 30s
    // `staleTime`. Coming back from a wallet or exchange app after sending funds is a focus
    // event, and the global default turns focus refetching off.
    query: { enabled: !!user, staleTime: 5_000, refetchOnWindowFocus: "always" },
  });
}

/**
 * Re-reads the USDC balance every few seconds while `active`, and once straight away.
 *
 * For the moments a player is waiting on money to arrive — the Deposit sheet, or a stake
 * sheet opened with too little in the wallet. An outside transfer is not a transaction this
 * app sent, so nothing else would notice it before the 15s portfolio poll.
 */
export function usePollUsdcBalance(user: `0x${string}` | undefined, active: boolean, intervalMs = 4_000) {
  const balance = useUsdcBalance(user);
  const { refetch } = balance;
  useEffect(() => {
    if (!active || !user) return;
    void refetch();
    const id = setInterval(() => void refetch(), intervalMs);
    return () => clearInterval(id);
  }, [active, user, intervalMs, refetch]);
  return balance;
}
