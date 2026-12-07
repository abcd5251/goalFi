import { useRef } from "react";
import type { Match } from "@/types/domain";
import { useNowDerived } from "@/hooks/useNowTick";
import { formatCountdownVerbose } from "@/lib/timeUtils";

export const PrematchBettingClosesStrip = ({ match }: { match: Match }) => {
  const closeMs = match.bettingClosesAt ? Date.parse(match.bettingClosesAt) : NaN;
  const enabled = !match.bettingClosed && Number.isFinite(closeMs);
  const closeMsRef = useRef(closeMs);
  closeMsRef.current = closeMs;
  useNowDerived((now) => Math.max(0, Math.floor((closeMsRef.current - now) / 1000)), enabled);
  const msRemaining = closeMs - Date.now();
  const countdownLabel = formatCountdownVerbose(msRemaining);
  const warning = msRemaining <= 60_000;
  if (!enabled || !countdownLabel) return null;

  return (
    <div
      className="flex items-center justify-center gap-[3px] rounded-[4px] px-2 py-[3px]"
      style={{ background: "rgba(241,249,255,0.07)" }}
    >
      <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
        Betting Closes in:
      </span>
      <span
        className={`font-oxanium text-[14px] font-semibold leading-[22px] ${
          warning ? "text-goalfi-warning-red animate-countdown-urgent" : "text-[#00E676]"
        }`}
      >
        {countdownLabel}
      </span>
    </div>
  );
};

