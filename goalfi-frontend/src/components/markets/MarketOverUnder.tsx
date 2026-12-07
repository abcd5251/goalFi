import { useState } from "react";
import type { Match } from "@/types/domain";
import { SettlementRuleLabel } from "@/components/SettlementRuleNotice";
import { MarketLinePill } from "@/components/markets/MarketLinePill";
import { MarketOddsButton } from "@/components/markets/MarketOddsButton";
import type { ParlayPickState } from "@/lib/parlayPickState";
import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";

export const MarketOverUnder = ({
  match,
  disabled,
  onPick,
  variant = "trade",
  pickState,
}: {
  match: Match;
  disabled?: boolean;
  onPick: (label: string, odds: ScaledOdds) => void;
  variant?: "trade" | "detail";
  /**
   * Parlay-shelf state per option (spec §3/§8), from `parlayPickState`. Omitted on
   * surfaces that also place singles — greying a match out there would block its single.
   */
  pickState?: (label: string) => ParlayPickState;
}) => {
  const overUnderLines = match.overUnderOdds;
  const [activeLine, setActiveLine] = useState(() => {
    return overUnderLines.find(({ line }) => line === "2.5")?.line ?? overUnderLines[0]?.line;
  });

  if (overUnderLines.length === 0) {
    // Match detail shows every market in its own card, so an empty one reads like the others.
    if (variant === "detail") {
      return (
        <div className="bg-[#0b151f] rounded-[10px] p-3" style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
          <p className="mb-3 font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
            Over / Under
          </p>
          <p className="w-full py-3 text-center font-oxanium text-xs text-[#9FBAD4]">Over/Under unavailable</p>
        </div>
      );
    }
    return (
      <p className="w-full py-3 text-center font-oxanium text-xs text-[#9FBAD4]">
        Over/Under unavailable
      </p>
    );
  }

  const selected = overUnderLines.find(({ line }) => line === activeLine)
    ?? overUnderLines.find(({ line }) => line === "2.5")
    ?? overUnderLines[0];
  const line = selected.line;

  if (variant === "detail") {
    const parsedBase = parseFloat(line);
    const base = Number.isFinite(parsedBase) ? parsedBase : 0;
    const totalGoals = (match.homeScore ?? 0) + (match.awayScore ?? 0);

    return (
      <div className="bg-[#0b151f] rounded-[10px] p-3" style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
            Over / Under
          </p>
          <SettlementRuleLabel />
        </div>
        <div className="flex gap-3 mb-3">
          {overUnderLines.map(({ line: availableLine }) => (
            <MarketLinePill key={availableLine} label={availableLine} active={selected.line === availableLine} onClick={() => setActiveLine(availableLine)} />
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(`Over ${line}`, selected.over)}
            className="flex-1 rounded-[8px] pt-[10px] pb-[0.5px] px-[6.5px] disabled:opacity-40"
            style={{ background: "rgba(0,230,118,0.1)", border: "0.5px solid rgba(0,230,118,0.5)" }}
          >
            <p className="font-oxanium font-semibold text-[12px] text-[#F1F9FF] text-center">Over {line}</p>
            <p className="font-oxanium font-bold text-[20px] text-[#00E676] text-center leading-[36px]">
              {formatScaledOdds(selected.over)}
            </p>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(`Under ${line}`, selected.under)}
            className="flex-1 rounded-[8px] pt-[10px] pb-[0.5px] px-[6.5px] disabled:opacity-40"
            style={{ background: "rgba(0,230,118,0.1)", border: "0.5px solid rgba(0,230,118,0.5)" }}
          >
            <p className="font-oxanium font-semibold text-[12px] text-[#F1F9FF] text-center">Under {line}</p>
            <p className="font-oxanium font-bold text-[20px] text-[#00E676] text-center leading-[36px]">
              {formatScaledOdds(selected.under)}
            </p>
          </button>
        </div>
        <p className="font-oxanium font-normal text-[10px] text-[#9FBAD4] tracking-[0.2px] mt-2">
          Current match: {totalGoals} goals scored.
          {totalGoals > base
            ? ` Over ${base} is already winning.`
            : ` ${base - totalGoals} more needed for Over.`}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="flex h-[30px] gap-3">
        {overUnderLines.map(({ line: availableLine }) => (
          <MarketLinePill key={availableLine} label={availableLine} active={selected.line === availableLine} onClick={() => setActiveLine(availableLine)} />
        ))}
      </div>
      <div className="flex gap-2">
        <MarketOddsButton
          label={`Over ${line}`}
          odds={selected.over}
          disabled={disabled || pickState?.(`Over ${line}`) === "disabled"}
          selected={pickState?.(`Over ${line}`) === "selected"}
          onClick={() => onPick(`Over ${line}`, selected.over)}
        />
        <MarketOddsButton
          label={`Under ${line}`}
          odds={selected.under}
          disabled={disabled || pickState?.(`Under ${line}`) === "disabled"}
          selected={pickState?.(`Under ${line}`) === "selected"}
          onClick={() => onPick(`Under ${line}`, selected.under)}
        />
      </div>
    </>
  );
};
