import { useCallback, useEffect, useRef, useState } from "react";
import { getVaultHealth, type VaultHealthResponse } from "@/services/riskEngine";
import { protectionTierForLabel, type ProtectionTierMeta } from "@/lib/reserveTiers";

/**
 * The vault's capital layers and its reserve tier — everything the health card renders.
 *
 * LP Setup V1.7 §V draws a hard line between two kinds of TVL, and the dashboard has to draw it
 * too: **Global TVL is for display only**, while **Active TVL is the sole legitimate risk
 * denominator**. V2.5 Correction 1 is explicit that Total Effective TVL must never be used for
 * risk, because a player can deposit without betting and inflate the gCash chip pool at will —
 * which would hand players control of the platform's own order-acceptance ceiling.
 *
 * Both the figures and the tier come from `GET /vault/health`, and deliberately from nowhere
 * else:
 *
 *  - **Active TVL** is the contract's `getVaultSnapshot()[1]` since risk-engine #106
 *    (2026-09-30) — the figure the vault and the risk limits enforce. It used to be the V1.7
 *    ledger sum (LP Equity + Retained Reserve), which read *above* Global TVL ($103.7k vs
 *    $83.6k) because LP equity is overstated while settlement P&L is unbooked (ADR-003). The
 *    ledger sum is still served as `ledgerActiveTvlUsd` so that gap stays visible; do not
 *    display it as Active TVL, and do not hard-code the difference.
 *  - **The tier** is the contract's own, mirrored by the engine. The frontend must not
 *    re-derive it: a local table that drifts from `_reserveCapBps` is what once rendered a 28%
 *    reserve as "1.5% Standard" instead of "3% Maximum".
 *
 * The numbers are global, so a signed-out visitor sees them too — no wallet required.
 */

export type VaultCapital = {
  /** Sole legitimate risk denominator (V1.7 §V). */
  activeTvlUsd: number | null;
  /** LP-owned equity: principal + 60% of profitable events − absorbed losses − withdrawals. */
  lpEquityUsd: number | null;
  /** The backstop layer. Reserve health uses only this, never the three-layer total. */
  reserveUsd: number | null;
  /** Display-only total, including player gCash. Never a risk denominator. */
  globalTvlUsd: number | null;
  /** Retained Reserve ÷ Active TVL, as a percentage. `null` when unreadable. */
  reserveHealthPercent: number | null;
  /** The engine's tier, decorated with the chip colours and copy. */
  tier: ProtectionTierMeta;
  /** The LP fixed first-loss rate, single-sourced with `/vault/risk-exposure`. */
  lpMandatoryAbsorptionBps: number | null;
  /** Whether Line ②'s ≥20% dividend gate is open. `null` when unreadable. */
  dividendGateOpen: boolean | null;
  loading: boolean;
  unavailableReason: string | null;
  refresh: () => void;
};

const UNAVAILABLE = "Vault capital figures are unavailable right now.";

const numberOrNull = (value: unknown): number | null =>
  Number.isFinite(value as number) ? (value as number) : null;

/**
 * Solvency figures. An unreachable engine yields blanks and the least-protective tier — never a
 * reassuring zero and never an optimistic label, the same rule `reserveRatioPercent` follows for
 * the meter.
 */
const BLANK: Omit<VaultCapital, "refresh" | "loading" | "unavailableReason"> = {
  activeTvlUsd: null,
  lpEquityUsd: null,
  reserveUsd: null,
  globalTvlUsd: null,
  reserveHealthPercent: null,
  tier: protectionTierForLabel(null, null),
  lpMandatoryAbsorptionBps: null,
  dividendGateOpen: null,
};

export function useVaultCapital(): VaultCapital {
  const [state, setState] = useState<Omit<VaultCapital, "refresh">>({
    ...BLANK,
    loading: true,
    unavailableReason: null,
  });
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true }));

    getVaultHealth()
      .then((health: VaultHealthResponse) => {
        if (cancelled) return;
        setState({
          activeTvlUsd: numberOrNull(health.activeTvlUsd),
          lpEquityUsd: numberOrNull(health.lpEquityUsd),
          reserveUsd: numberOrNull(health.retainedReserveUsd),
          globalTvlUsd: numberOrNull(health.globalTvlUsd),
          reserveHealthPercent: numberOrNull(health.healthPercent),
          tier: protectionTierForLabel(health.protectionLabel, health.healthPercent),
          lpMandatoryAbsorptionBps: numberOrNull(health.lpMandatoryAbsorptionBps),
          dividendGateOpen:
            typeof health.dividendGateOpen === "boolean" ? health.dividendGateOpen : null,
          loading: false,
          unavailableReason: null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setState({ ...BLANK, loading: false, unavailableReason: UNAVAILABLE });
      });

    return () => {
      cancelled = true;
    };
  }, [nonce]);

  return { ...state, refresh };
}

/** How often `/vault/health` is re-read while the LP view is open and visible. */
export const VAULT_HEALTH_POLL_MS = 60_000;

/**
 * Keeps the LP view's reserve tier, risk exposure and share price current while it is open.
 *
 * `/vault/health` used to be read once on mount, so a reserve tier that changed while the tab
 * stayed open (Fully Shared → a protected tier, or back) kept its old label and figures, and
 * the Add / Withdraw sheets previewed against them. Three triggers:
 *
 *  - **poll**: `pollHealth` every `VAULT_HEALTH_POLL_MS` while `active` and the page is visible;
 *  - **visible again**: `refreshAll` when the page comes back from the background;
 *  - **sheet opens**: `refreshAll` each time `sheetOpen` turns true, so the confirm preview is
 *    built on the current tier and share price rather than the page-load figures.
 *
 * Callbacks are read through refs, so callers can pass inline functions.
 */
export function useVaultLiveRefresh({
  active,
  sheetOpen,
  pollHealth,
  refreshAll,
}: {
  active: boolean;
  sheetOpen: boolean;
  pollHealth: () => void;
  refreshAll: () => void;
}) {
  const pollRef = useRef(pollHealth);
  const refreshRef = useRef(refreshAll);
  pollRef.current = pollHealth;
  refreshRef.current = refreshAll;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") pollRef.current();
    }, VAULT_HEALTH_POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);

  useEffect(() => {
    if (sheetOpen) refreshRef.current();
  }, [sheetOpen]);
}
