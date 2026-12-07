/**
 * Reserve health tiers and the protection they buy an LP.
 *
 * Source of truth: `CONTEXT/GoalFi LP Setup Document (V1.7).txt` §IV, "Reserve cap
 * percentage tier table". Water-level health is Retained Reserve / Active TVL — which V1.7
 * defines as Equity Total, LP Equity Value + Retained Reserve, so the two readings agree. The
 * cap percentage it unlocks applies to Active TVL, not to the LP's own equity:
 *
 *   | Water-level health | Reserve cap | Protection level    |
 *   | > 20%              | 3%          | Maximum Protection  |
 *   | 10% – 20%          | 1.5%        | Standard Baseline   |
 *   | 5% – 10%           | 0.5%        | Reduced Protection  |
 *   | < 5%               | 0%          | Fully Shared        |
 *
 * V1.4 redesigned this so healthier reserves genuinely mean stronger protection — the
 * cap *rises* with health (3% → 1.5% → 0.5% → 0%). At the "Fully Shared" floor the
 * reserve contributes nothing and every shortfall past the LP's fixed absorption falls
 * back on the LP; that is the tier the live testnet vault actually sits in (0.51%), so
 * it is a real shipping state, not a hypothetical.
 *
 * The LP's own mandatory absorption is a separate 3% — of Snapshot LP Equity Value, not
 * Active TVL. §IV flags explicitly that the two 3% figures must not be conflated.
 */

export type ProtectionTier = "maximum" | "standard" | "reduced" | "shared";

export interface ProtectionTierMeta {
  tier: ProtectionTier;
  /** Chip / label copy, exactly as the Figma states spell it. */
  label: string;
  /** Reserve cap as a share of Active TVL, formatted for display. */
  capLabel: string;
  /** Same cap as a number, for callers that need to compute rather than render. */
  capPercent: number;
  /** Foreground colour for the chip text and the tier caption. */
  color: string;
  /** Chip background. */
  chipBg: string;
  /** Chip border. */
  chipBorder: string;
  /** The "what happens to me on a loss" line under the risk-exposure figures. */
  absorptionNote: string;
  /**
   * The "so what do I do about it" line (UX-1). `null` at Maximum Protection, where there is
   * nothing to act on and a note would only manufacture alarm.
   *
   * Every one of these states a *mechanism*, never a recommendation: which lever exists, and
   * what pulling it costs. An LP deciding to stay or leave is making a financial decision the
   * product has no business making for them — but leaving them to guess at the mechanics is
   * what UX-1 was actually about.
   */
  actionNote: string | null;
}

const TIERS: Record<ProtectionTier, ProtectionTierMeta> = {
  maximum: {
    tier: "maximum",
    label: "Maximum Protection",
    capLabel: "3%",
    capPercent: 3,
    color: "#00E676",
    chipBg: "rgba(0,230,118,0.1)",
    chipBorder: "rgba(0,230,118,0.5)",
    absorptionNote:
      "I absorb my fixed cap first. Excess is covered by the reserve up to 3% of Active TVL.",
    actionNote: null,
  },
  standard: {
    tier: "standard",
    label: "Standard Baseline",
    capLabel: "1.5%",
    capPercent: 1.5,
    color: "#00CFFF",
    chipBg: "rgba(0,207,255,0.1)",
    chipBorder: "rgba(0,207,255,0.5)",
    absorptionNote:
      "I absorb my fixed cap first. Excess is covered by the reserve up to 1.5% of Active TVL.",
    actionNote: "Your fixed cap has not changed — what shrank is the cover the reserve adds on top of it. If health keeps falling, that cover reaches zero.",
  },
  reduced: {
    tier: "reduced",
    label: "Reduced Protection",
    capLabel: "0.5%",
    capPercent: 0.5,
    color: "#FF9500",
    chipBg: "rgba(255,149,0,0.1)",
    chipBorder: "rgba(255,149,0,0.5)",
    absorptionNote:
      "I absorb my fixed cap first. Excess is covered by the reserve up to 0.5% of Active TVL.",
    actionNote: "Cover is one tier above zero. Below 5% health the reserve contributes nothing and your fixed cap becomes your whole protection.",
  },
  shared: {
    tier: "shared",
    label: "Fully Shared",
    capLabel: "0.0%",
    capPercent: 0,
    color: "#EA1955",
    chipBg: "rgba(234,25,85,0.1)",
    chipBorder: "#EA1955",
    absorptionNote:
      "I absorb my fixed cap first. Any remaining shortfall is also absorbed by me, the reserve contributes nothing at this tier.",
    actionNote: "There is no cover to wait for at this tier. Holding keeps your full exposure; withdrawing ends it — instantly for the utilisation fee, or free through the queued channel. Either exit burns your Multiplier Points.",
  },
};

/** The engine's `protectionLabel` strings, mapped onto the tier they name. */
const BY_LABEL: Record<string, ProtectionTier> = {
  "Maximum Protection": "maximum",
  "Standard Baseline": "standard",
  "Reduced Protection": "reduced",
  "Fully Shared": "shared",
};

/**
 * Presentation metadata for the tier `/vault/health` reports — **the way tiers should be
 * resolved.**
 *
 * The engine mirrors the contract's own `_reserveCapBps`, so its label and cap are the only
 * ones guaranteed to match what the vault will actually pay out on a loss. This function adds
 * nothing but colour and copy; it never second-guesses the tier it was handed.
 *
 * A label we do not recognise falls back to `protectionTierFor`, and with no percentage either
 * it lands on "Fully Shared" — the tier that promises least. Over-stating protection is the one
 * error an LP cannot recover from, so an unreadable tier is never rounded up.
 */
export function protectionTierForLabel(
  protectionLabel: string | null | undefined,
  reserveHealthPercent?: number | null,
): ProtectionTierMeta {
  const tier = protectionLabel ? BY_LABEL[protectionLabel.trim()] : undefined;
  return tier ? TIERS[tier] : protectionTierFor(reserveHealthPercent);
}

/**
 * Maps a reserve health percentage (0–100) onto its protection tier.
 *
 * **Fallback only** — prefer `protectionTierForLabel` with `/vault/health`'s own label. This
 * duplicate of the contract's tier table exists for the window where the health endpoint is
 * unreachable and a stale percentage is all we have; a re-derive that drifts from the contract
 * is exactly the bug that once rendered a 28% reserve as "1.5% Standard".
 *
 * Bounds follow §IV literally: "> 20%" is Maximum, so exactly 20% is Standard Baseline.
 * A health figure we could not read is NOT optimistically rounded up — an unknown
 * reserve is treated as the tier that promises the least.
 */
export function protectionTierFor(reserveHealthPercent: number | null | undefined): ProtectionTierMeta {
  if (typeof reserveHealthPercent !== "number" || !Number.isFinite(reserveHealthPercent)) {
    return TIERS.shared;
  }
  if (reserveHealthPercent > 20) return TIERS.maximum;
  if (reserveHealthPercent >= 10) return TIERS.standard;
  if (reserveHealthPercent >= 5) return TIERS.reduced;
  return TIERS.shared;
}

export function protectionTierMeta(tier: ProtectionTier): ProtectionTierMeta {
  return TIERS[tier];
}

/** The LP's unconditional first-loss share: Snapshot LP Equity Value × 3% (§IV). */
export const LP_MANDATORY_ABSORPTION_BPS = 300;
