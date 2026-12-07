import { RetryNotice } from "@/components/RetryNotice";
import type { RiskExposureResponse } from "@/services/riskEngine";
import type { ProtectionTierMeta } from "@/lib/reserveTiers";

/**
 * "My Risk Exposure" — Figma 2739:5016 / 2739:5052 / 2739:5034 / 2780:5440.
 *
 * One card, four tier states. The headline figure is the LP's *fixed* first-loss share
 * (position × 3%), which never changes with tier; what the tier changes is the sentence
 * underneath — how much of the excess the reserve is willing to cover. At the "Fully
 * Shared" floor it covers nothing, so the LP's real exposure is unbounded above the
 * fixed cap even though the big number on the card is unchanged. That asymmetry is the
 * whole point of the four states, so the note is never truncated or softened.
 */
export function RiskExposureCard({
  data,
  loading,
  unavailableReason,
  masked,
  tier,
  onRetry,
}: {
  data: RiskExposureResponse | null;
  loading: boolean;
  unavailableReason: string | null;
  masked: boolean;
  /** The engine's reserve tier, from `/vault/health`. Drives the chip and the note. */
  tier: ProtectionTierMeta;
  onRetry: () => void;
}) {
  const exposure = data?.residualRiskUsd;
  const absorptionPercent = data ? data.mandatoryAbsorptionBps / 100 : 3;

  const exposureLabel = masked
    ? "$••••"
    : // A background re-read keeps the last figure up rather than blinking to "…".
      loading && exposure === undefined
      ? "…"
      : exposure === undefined
        ? "—"
        : `$${exposure.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <section
      className="flex flex-col justify-center gap-1.5 rounded-lg border border-[rgba(212,255,0,0.5)] bg-[#0B151F] px-3 py-2"
      aria-label="My risk exposure"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
          My Risk Exposure
        </p>
        <span
          className="flex h-[21px] shrink-0 items-center justify-center rounded border-[0.5px] px-2 font-oxanium text-[12px] font-semibold uppercase leading-3 tracking-[0.6px]"
          style={{ color: tier.color, backgroundColor: tier.chipBg, borderColor: tier.chipBorder }}
        >
          {tier.label}
        </span>
      </div>

      <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
        My fixed cap when a single match results in a loss
      </p>

      <div className="flex items-center justify-between gap-2 px-6">
        <div className="flex items-baseline gap-2">
          <span className="font-oxanium text-[20px] font-bold leading-9 text-[#D4FF00]">
            {exposureLabel}
          </span>
          <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
            USDC
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
            My Position
          </span>
          <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#D4FF00]">
            × {absorptionPercent}%
          </span>
        </div>
      </div>

      <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
        {tier.absorptionNote}
      </p>

      {/* UX-1's layout half: the card above says what the reserve will *not* cover, which left
          an LP at the Fully Shared floor with a number and no next step. This names the levers
          — and only the levers. It is deliberately below the absorption note and in the tier's
          own colour, so it reads as a consequence of the tier rather than as a separate alarm. */}
      {tier.actionNote && (
        <p
          className="border-t pt-1.5 font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px]"
          style={{ color: tier.color, borderColor: tier.chipBorder }}
        >
          {tier.actionNote}
        </p>
      )}

      {unavailableReason && (
        <RetryNotice
          message={unavailableReason}
          retryLabel="Retry risk exposure"
          onRetry={onRetry}
          className="mt-1"
        />
      )}
    </section>
  );
}
