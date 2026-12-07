import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SLIPPAGE_PRESETS_BPS, formatSlippage } from "@/lib/slippage";

/**
 * The slippage tolerance picker — Figma 710:4264 (instant exit) and 3052:2852 (Buy/Sell).
 *
 * The presets and the formatter live in `@/lib/slippage`; this file is only their chrome.
 * The two call sites draw the same four buttons in two different shells, so the shell is a
 * prop rather than a second copy of the button row:
 *
 * - `panel` — the instant exit's bordered card on `background/surface`, always open.
 * - `flush` — the trade sheet's `overlay/white-7` block, collapsed to just its header until
 *   the caret is tapped (3052:2781 is the closed state, 3052:2852 the open one).
 */

const SURFACE = {
  panel: "rounded-[10px] border border-[rgba(241,249,255,0.2)] bg-[#0B151F]",
  flush: "rounded-[8px] bg-[rgba(241,249,255,0.07)]",
} as const;

export function SlippageToleranceConfig({
  valueBps,
  onChange,
  surface = "panel",
  collapsible = false,
}: {
  valueBps: number;
  onChange: (bps: number) => void;
  surface?: keyof typeof SURFACE;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  const expanded = !collapsible || open;

  const heading = (
    <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
      Slippage Tolerance
    </p>
  );

  return (
    <div className={`flex w-full flex-col items-start gap-2 p-3 ${SURFACE[surface]}`}>
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((previous) => !previous)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-between"
        >
          {heading}
          <ChevronDown
            aria-hidden
            className={`size-[20px] shrink-0 text-[#F1F9FF] transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      ) : (
        heading
      )}

      {expanded && (
        <div className="flex h-9 w-full items-start gap-2" role="radiogroup" aria-label="Slippage tolerance">
          {SLIPPAGE_PRESETS_BPS.map((bps) => {
            const selected = bps === valueBps;
            return (
              <button
                key={bps}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange(bps)}
                className={`flex h-9 flex-1 items-center justify-center rounded-[8px] border px-3 font-oxanium text-[14px] font-semibold leading-[22px] transition ${
                  selected
                    ? // glow/green/active
                      "border-[rgba(0,230,118,0.5)] bg-[#00E676] text-[#0B151F] shadow-[0_0_6px_rgba(0,230,118,0.8),0_0_10px_rgba(0,230,118,0.6)]"
                    : "border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
                }`}
              >
                {formatSlippage(bps)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default SlippageToleranceConfig;
