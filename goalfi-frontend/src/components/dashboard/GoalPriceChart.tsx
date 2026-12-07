import { useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { useGoalPriceHistory } from "@/hooks/useDashboardRequirements";
import type { GoalPriceWindow } from "@/services/riskEngine";
import { percentChange } from "@/lib/seriesChange";
import { FinancialLineChart } from "./FinancialLineChart";

const WINDOWS: GoalPriceWindow[] = ["24H", "7D", "30D", "1Y", "All"];

/** Figma writes the widest window as "ALL"; the engine's own enum spells it "All". */
const WINDOW_LABEL: Record<GoalPriceWindow, string> = {
  "24H": "24H",
  "7D": "7D",
  "30D": "30D",
  "1Y": "1Y",
  All: "ALL",
};

/**
 * $GOAL PRICE — Figma 2861:3738.
 *
 * Unlike every other card on this screen, the design gives this one a solid
 * `background/surface` fill and a green hairline border rather than the token gradient: it is
 * a chart frame, and a gradient behind a gradient-stroked series is unreadable.
 *
 * The window buttons carry three states. A window the feed has no points for renders in the
 * design's `feedback/disabled` grey and is genuinely not clickable — a 1Y tab that switches
 * to an empty chart is worse than one that says there is no year of history yet.
 */
export function GoalPriceChart({ currentPrice }: { currentPrice: number | null }) {
  const [window, setWindow] = useState<GoalPriceWindow>("24H");
  const history = useGoalPriceHistory(window);
  const values = useMemo(
    () => (history.data?.points ?? []).map((point) => Number(point.priceUsd)).filter(Number.isFinite),
    [history.data?.points],
  );
  const last = values.at(-1) ?? currentPrice;
  const change = percentChange(values);
  const chartColor = change !== null && change < 0 ? "#EA1955" : "#D4FF00";

  return (
    <section
      className="flex w-full flex-col gap-[10px] rounded-[10px] border-[0.502px] border-[#00E676] bg-[#0B151F] p-[12px]"
      aria-label="$GOAL price chart"
    >
      {/* Wraps as a whole on a phone too narrow for title + five 36px pills. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
          $Goal price
        </p>
        <div className="flex gap-[6px]">
          {WINDOWS.map((item) => {
            const active = window === item;
            return (
              <button
                type="button"
                key={item}
                onClick={() => setWindow(item)}
                aria-pressed={active}
                className={`flex h-[24px] w-[36px] items-center justify-center rounded-[4px] font-oxanium text-[12px] font-semibold leading-[16px] transition ${
                  active
                    ? "border-[0.502px] border-[rgba(0,230,118,0.5)] bg-[#00E676] text-[#0B151F]"
                    : "border-[0.502px] border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676] hover:bg-[rgba(0,230,118,0.2)]"
                }`}
              >
                {WINDOW_LABEL[item]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex h-[29px] items-center justify-between gap-3 px-[8px]">
        <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
          {last === null || last === undefined ? "—" : `$${last.toFixed(4)}`}
        </p>
        <p
          className={`text-right font-oxanium text-[12px] font-normal leading-[18px] ${
            change === null ? "text-[#9FBAD4]" : change < 0 ? "text-[#EA1955]" : "text-[#9FBAD4]"
          }`}
        >
          {change === null
            ? `${WINDOW_LABEL[window]} change unavailable`
            : `${change >= 0 ? "+" : ""}${change.toFixed(1)}% (${WINDOW_LABEL[window]})`}
        </p>
      </div>

      {history.loading ? (
        <div className="h-[76px] animate-pulse rounded-[8px] bg-white/[0.05]" />
      ) : (
        <FinancialLineChart values={values} color={chartColor} label={`$GOAL ${window} price history`} />
      )}

      {history.unavailableReason && (
        <div className="flex items-center gap-2 text-[#FFB74D]">
          <AlertCircle className="size-3.5 shrink-0" />
          <p className="font-oxanium text-[10px] leading-[14px]">{history.unavailableReason}</p>
        </div>
      )}
    </section>
  );
}
