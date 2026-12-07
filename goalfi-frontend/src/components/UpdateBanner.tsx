import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useNewVersionAvailable } from "@/hooks/useNewVersionAvailable";

/**
 * Offers a refresh when a newer build is live. Hidden while a bet is being placed, so a
 * reload is never one mis-tap away from interrupting a signed order.
 */
export default function UpdateBanner() {
  const newVersion = useNewVersionAvailable();
  const betFlowOpen = useAppStore((s) => s.betFlowOpen);
  const stakeOpen = useAppStore((s) => s.parlayStakeDrawerOpen);
  const [dismissed, setDismissed] = useState(false);

  if (!newVersion || dismissed || betFlowOpen || stakeOpen) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] mx-auto flex max-w-[430px] items-center gap-3 border-b border-[rgba(212,255,0,0.35)] bg-[#0B1520] px-4 py-2"
    >
      <p className="min-w-0 flex-1 font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
        A new version of GoalFi is available.
      </p>
      <button
        onClick={() => window.location.reload()}
        className="shrink-0 rounded-md bg-[#6DE88A] px-3 py-1 font-oxanium text-[12px] font-bold text-[#0B1520]"
      >
        Refresh
      </button>
      <button
        aria-label="Dismiss"
        onClick={() => setDismissed(true)}
        className="shrink-0 px-1 font-oxanium text-[16px] leading-none text-[#9FBAD4]"
      >
        ×
      </button>
    </div>
  );
}
