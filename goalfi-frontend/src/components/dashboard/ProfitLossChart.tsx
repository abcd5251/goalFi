import { useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import {
  PNL_WINDOWS,
  PNL_WINDOW_LABELS,
  pnlSeries,
  settledCaption,
  type PnlWindow,
} from "@/lib/pnlHistory";
import type { UsePnlHistory } from "@/hooks/usePnlHistory";
import { PnlAreaChart } from "./PnlAreaChart";

/**
 * Profit / Loss over time — Dashboard v9, backed by the engine's `/profile/pnl-history` (B7).
 *
 * It used to derive its own series from the bet-history list, which is why every window but
 * "All" was disabled: the list carries no settlement timestamps. The engine now returns a real
 * windowed series, so the selector works.
 *
 * The basis is the thing to keep honest. `basis: "realized"` means settled bets only — an open
 * position that is currently up contributes nothing — so the caption says so rather than
 * letting the headline read as the user's whole betting position.
 *
 * Figma 2876:4288 draws it collapsed, as a labelled row that opens on tap, so that is
 * the default state here; the open state is Figma 2876:4174.
 */

/** The design's green. A loss flips the headline, the line and the area to the loss tone. */
const GAIN = "#00E676";
const LOSS = "#EA1955";
const NEUTRAL = "#F1F9FF";
/** Figma strokes the plot in the lime accent, not in the headline's green. */
const GAIN_LINE = "#D4FF00";

export function ProfitLossChart({
  history,
  selectedWindow,
  onSelectWindow,
  masked = false,
}: {
  history: UsePnlHistory;
  selectedWindow: PnlWindow;
  onSelectWindow: (window: PnlWindow) => void;
  masked?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const data = history.data;
  const series = data ? pnlSeries(data) : [];
  const total = data?.realizedPnl ?? 0;
  // Zero is neutral, as everywhere else: flat is not a gain.
  const tone = !data || total === 0 ? NEUTRAL : total < 0 ? LOSS : GAIN;
  const lineTone = tone === GAIN ? GAIN_LINE : tone;

  const headline = masked
    ? "$••••"
    : !data
      ? "—"
      // Figma 2876:4190 prints a gain unsigned — the green already says which way it went —
      // and only a loss carries a sign.
      : `${total < 0 ? "−" : ""}$${Math.abs(total).toFixed(2)}`;

  return (
    <section
      className="flex flex-col rounded-[10px] bg-[rgba(0,207,255,0.1)]"
      aria-label="Profit and loss chart"
    >
      <div className="flex w-full flex-col gap-[10px] p-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex h-5 w-full items-center justify-between"
        >
          <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
            Profit / Loss
          </span>
          <CaretDown
            className={`size-5 text-[#9FBAD4] transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        {open && (
          <>
            {/* Figma 2876:4178 — 36×24 pills, 6px apart, right-aligned. They are shorter than
                the 44px tap minimum by design, so each carries an invisible expanded hit area
                rather than being grown past the drawing. */}
            <div className="flex h-6 items-start justify-end gap-1.5">
              {PNL_WINDOWS.map((window) => {
                const active = window === selectedWindow;
                return (
                  <button
                    type="button"
                    key={window}
                    onClick={() => onSelectWindow(window)}
                    aria-pressed={active}
                    className={`relative flex h-6 w-9 items-center justify-center rounded-[4px] border-[0.502px] border-[rgba(0,230,118,0.5)] transition-colors before:absolute before:inset-x-0 before:-inset-y-[10px] before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B151F] ${
                      active ? "bg-[#00E676]" : "bg-[rgba(0,230,118,0.1)]"
                    }`}
                  >
                    <span
                      /* The selected label is drawn at 50% in Figma 2876:4182. It is faithful
                         to the design but lands near 3:1 against the green — worth revisiting
                         if the selected pill starts reading as disabled. */
                      className={`font-oxanium text-[12px] font-semibold leading-4 ${
                        active ? "text-[#071019] opacity-50" : "text-[#00E676]"
                      }`}
                    >
                      {PNL_WINDOW_LABELS[window]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Figma 2876:4189 — the amount and its currency on one baseline. */}
            <div className="flex items-center gap-4">
              <p className="whitespace-nowrap font-oxanium text-[28px] font-bold leading-9" style={{ color: tone }}>
                {headline}
              </p>
              <p className="font-oxanium text-[16px] font-semibold leading-6 text-[#9FBAD4]">USDC</p>
            </div>

            {history.unavailableReason ? (
              <p role="alert" className="font-oxanium text-[10px] leading-[14px] text-[#FFB74D]">
                {history.unavailableReason}
              </p>
            ) : data?.empty ? (
              /* An empty window is a real answer, not a zero result. "$0.00 realized" would state
                 an outcome the user never had — they simply had no bets settle in this period. */
              <div className="flex h-[120px] items-center justify-center rounded-lg bg-[rgba(241,249,255,0.05)] px-4 text-center font-oxanium text-[10px] text-[#9FBAD4]">
                No bets settled in this window.
              </div>
            ) : series.length > 1 ? (
              <PnlAreaChart
                values={series}
                lineColor={lineTone}
                areaColor={tone === NEUTRAL ? GAIN : tone}
                label="Cumulative settled-bet profit and loss"
                showValueBadges={!masked}
                /* series[0] is the synthetic "flat" point `pnlSeries` prepends, not a
                   settlement — badging it would label a value the user never recorded. */
                badgeFromIndex={1}
                formatValue={(value) => `$${Math.abs(value).toFixed(2)}`}
              />
            ) : (
              <div className="flex h-[120px] items-center justify-center rounded-lg bg-[rgba(241,249,255,0.05)] px-4 text-center font-oxanium text-[10px] text-[#9FBAD4]">
                Waiting for at least two historical points.
              </div>
            )}

            <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
              {history.loading && !data
                ? "Loading…"
                : data
                  ? `${PNL_WINDOW_LABELS[selectedWindow]} · ${settledCaption(data)}`
                  : ""}
            </p>

            {data && !data.empty && (
              /* The basis has to travel with the number: realized-only is not the same
                 statement as "your P&L". */
              <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
                Realized only — settled bets. Open positions are not counted until they settle.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
