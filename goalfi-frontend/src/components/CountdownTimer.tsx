import { useKickoffCountdown } from "@/hooks/useKickoffCountdown";
import type { KickoffSource } from "@/lib/matchTiming";

interface Props {
  /** Match kickoff source — uses earliestKickoff when provided. */
  kickoffUtc: number;
  earliestKickoff?: number;
  label?: string;
  className?: string;
  /** Large display for Market tab banner */
  displayVariant?: "inline" | "banner";
}

export default function CountdownTimer({
  kickoffUtc,
  earliestKickoff,
  label = "Betting closes in:",
  className = "",
  displayVariant = "inline",
}: Props) {
  const source: KickoffSource = { kickoffUtc, earliestKickoff };
  const { countdownLabel, warning, showCountdown, locked } = useKickoffCountdown(source, false);

  if (!showCountdown || locked || !countdownLabel) return null;

  const isBanner = displayVariant === "banner";

  return (
    <span
      className={`flex items-center gap-1 font-bold ${
        warning
          ? "text-goalfi-warning-red animate-countdown-urgent"
          : isBanner
            ? "text-[#F1F9FF]"
            : "text-goalfi-neon-green"
      } ${className}`}
    >
      {warning && (
        <span className="w-1.5 h-1.5 rounded-full bg-goalfi-warning-red inline-block shrink-0" />
      )}
      {!isBanner && <span className="text-muted-foreground font-normal">{label}</span>}
      <span className={isBanner ? "font-oxanium text-[24px] leading-none" : ""}>{countdownLabel}</span>
    </span>
  );
}
