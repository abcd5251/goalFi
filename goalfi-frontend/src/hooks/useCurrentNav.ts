import { useCallback, useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { VAULT_ADDRESS } from "@/config/constants";
import { GOALFI_VAULT_ABI } from "@/config/vault";

/**
 * The NAV a deposit will actually execute at, read from the vault itself.
 *
 * `convertToAssets(1 share)` is not an approximation of the mint price — it *is* the mint
 * price, the same function `deposit()` prices against. Nothing can drift from it.
 *
 * This exists because `/vault/entry-nav` and `/vault/deposit-info` both compute `currentNav`
 * as `totalAssets / totalSupply`, and this vault does not price shares that way. On
 * 2026-09-13 the raw ratio read **1.0341** while `convertToAssets` read **1.013663** — a 2%
 * gap, because `totalAssets` counts money that is not LP equity: $456.90 of player gCash and
 * $22,173 of unclaimed player winnings (ADR-002). The vault overrides the ERC4626 conversions
 * to price off `lpNav()` instead, so the raw ratio is nobody's NAV.
 *
 * The engine's own `profile/wallet` handler carries a comment saying exactly this — "canonical
 * NAV is the LP-Equity share price, NOT the raw totalAssets/totalSupply ratio (which counts
 * player gCash)" — it is only the two `currentNav` fields that were never brought in line. That
 * is `RE-9`; until it lands, the deposit sheet must not print a price the vault contradicts.
 *
 * There is deliberately no fallback to the engine's figure. A dash costs the LP one unknown; a
 * confidently wrong entry price costs them the decision.
 */
export interface CurrentNav {
  /** USDC per gUSDC share, or `null` when the chain read failed. */
  nav: number | null;
  loading: boolean;
  refresh: () => void;
}

export function useCurrentNav(): CurrentNav {
  const publicClient = usePublicClient();
  const [nav, setNav] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!publicClient) return;

    let cancelled = false;
    setLoading(true);

    (async () => {
      const decimals = Number(
        await publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: GOALFI_VAULT_ABI,
          functionName: "decimals",
        }),
      );
      // One whole share in, assets out — priced exactly as a deposit would be.
      const oneShare = 10n ** BigInt(decimals);
      const assets = (await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "convertToAssets",
        args: [oneShare],
      })) as bigint;

      // The vault's asset is 6-decimal USDC regardless of the share decimals.
      return Number(assets) / 1e6;
    })()
      .then((value) => {
        if (cancelled) return;
        setNav(Number.isFinite(value) && value > 0 ? value : null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setNav(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [publicClient, nonce]);

  return { nav, loading, refresh };
}
