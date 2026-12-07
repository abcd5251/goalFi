import { useKickoffCountdown } from "@/hooks/useKickoffCountdown";
import type { KickoffSource } from "@/lib/matchTiming";

/** Inline HH:MM:SS countdown to betting close; red pulse in T-120 warning window. */
export const MatchKickoffCountdown = ({
  source,
  isLive = false,
  className = "",
}: {
  source: KickoffSource;
  isLive?: boolean;
  className?: string;
}) => {
  const { countdownClock, warning, showCountdown, locked } = useKickoffCountdown(source, isLive);

  if (isLive) {
    return <span className={className}>LIVE</span>;
  }

  if (!showCountdown || locked) {
    return <span className={className}>00:00:00</span>;
  }

  return (
    <span
      className={`font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] ${
        warning ? "text-goalfi-warning-red animate-countdown-urgent" : className
      }`}
    >
      {countdownClock}
    </span>
  );
};
