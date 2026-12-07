import type { ProtectionTierMeta } from "@/lib/reserveTiers";
import { formatReserveRatio } from "@/lib/vaultHealth";

/**
 * "Reserve health" — Figma 2778:5410 (Standard Baseline), 2778:5420 (Reduced
 * Protection), 2778:5430 (Fully Shared), plus the Maximum Protection state the
 * populated LP tab shows at 28% / Cap 3%.
 *
 * Reads Retained Reserve alone (LP Setup V1.7 §V), never the Platform Reserve's
 * three-layer total — the Pending Dividend Pool and the buyback carve-out are already
 * spoken for and absorb nothing, so counting them would overstate the backstop.
 *
 * The headline percentage is the water level; "Cap" is what that level entitles the
 * reserve to contribute per event, as a share of Active TVL. Both are shown because
 * either one alone is misleading: a high water level with a 0% cap would still leave
 * the LP fully exposed.
 *
 * Both arrive from `/vault/health`, which mirrors the contract's own tier table. The tile
 * renders them and derives nothing, so the cap it advertises is the cap the vault will pay.
 */
export function ReserveHealthTile({
  reserveHealthPercent,
  tier,
  masked,
}: {
  /** Retained Reserve / Active TVL, as a percentage. `null` when unreadable. */
  reserveHealthPercent: number | null;
  /** The engine's tier. Never re-derived from the percentage above. */
  tier: ProtectionTierMeta;
  masked: boolean;
}) {
  const value = masked
    ? "••%"
    : reserveHealthPercent === null
      ? "—"
      : formatReserveRatio(reserveHealthPercent);

  return (
    /* Surface and figures take the tier's colour. Painted in one fixed lime, a 0.51% water
       level with a 0% cap looked exactly like a healthy 28% at Cap 3% — the red tier label
       underneath was the only thing saying otherwise, below two larger numbers saying the
       opposite. The cap is the half that matters: a high water level with a 0% cap still
       leaves the LP fully exposed. */
    <div
      className="flex flex-col gap-1.5 rounded-lg px-2 pb-[9px] pt-2"
      style={{ backgroundColor: tier.chipBg }}
      aria-label="Reserve health"
    >
      <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
        Reserve health
      </p>

      <div className="flex items-center justify-center gap-2 px-2">
        <span className="font-oxanium text-[24px] font-bold leading-9" style={{ color: tier.color }}>
          {value}
        </span>
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">Cap</span>
        <span className="font-oxanium text-[16px] font-semibold leading-6" style={{ color: tier.color }}>
          {tier.capLabel}
        </span>
      </div>

      <p
        className="text-center font-oxanium text-[12px] font-semibold uppercase leading-3 tracking-[0.6px]"
        style={{ color: tier.color }}
      >
        {tier.label}
      </p>

      {/* UX-1. The tile states the fact; "My Risk Exposure" directly below it carries the
          levers (`tier.actionNote`). Deliberately not the same sentence in both places — two
          action lines a card apart read as two different instructions. */}
      {tier.tier === "shared" && (
        <p className="border-t border-[rgba(234,25,85,0.2)] pt-2 text-center font-oxanium text-[10px] leading-[14px] text-[#F1F9FF]">
          At this level the reserve covers nothing beyond your own fixed cap.
        </p>
      )}
    </div>
  );
}
