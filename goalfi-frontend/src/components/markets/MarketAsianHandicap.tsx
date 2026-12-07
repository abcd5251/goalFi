import { useState } from "react";
import type { Match } from "@/types/domain";
import { SettlementRuleLabel } from "@/components/SettlementRuleNotice";
import { MarketLinePill } from "@/components/markets/MarketLinePill";
import { MarketOddsButton } from "@/components/markets/MarketOddsButton";
import type { ParlayPickState } from "@/lib/parlayPickState";
import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";

const oppositeLine = (line: string) => {
  const value = Number(line);
  if (!Number.isFinite(value) || value === 0) return line;
  return `${value > 0 ? "-" : "+"}${Math.abs(value)}`;
};

export const MarketAsianHandicap = ({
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
  const handicapLines = match.handicapOdds;
  const [activeLine, setActiveLine] = useState(() => handicapLines[0]?.line);

  if (handicapLines.length === 0) {
    // Match detail shows every market in its own card, so an empty one reads like the others.
    if (variant === "detail") {
      return (
        <div className="bg-[#0b151f] rounded-[10px] p-3" style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
          <p className="mb-3 font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
            Asian Handicap
          </p>
          <p className="w-full py-3 text-center font-oxanium text-xs text-[#9FBAD4]">Handicap unavailable</p>
        </div>
      );
    }
    return (
      <p className="w-full py-3 text-center font-oxanium text-xs text-[#9FBAD4]">
        Handicap unavailable
      </p>
    );
  }

  const selected = handicapLines.find(({ line }) => line === activeLine) ?? handicapLines[0];
  const line = selected.line;
  const awayLine = oppositeLine(line);

  if (variant === "detail") {
    return (
      <div className="bg-[#0b151f] rounded-[10px] p-3" style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
            Asian Handicap
          </p>
          <SettlementRuleLabel />
        </div>
        <div className="flex gap-3 mb-3">
          {handicapLines.map(({ line: availableLine }) => (
            <MarketLinePill key={availableLine} label={availableLine} active={selected.line === availableLine} onClick={() => setActiveLine(availableLine)} />
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(`AH ${match.homeTeam} ${line}`, selected.home)}
            className="flex-1 rounded-[8px] pt-[10px] pb-[0.5px] px-[6.5px] disabled:opacity-40"
            style={{ background: "rgba(0,230,118,0.1)", border: "0.5px solid rgba(0,230,118,0.5)" }}
          >
            <p className="font-oxanium font-semibold text-[12px] text-[#F1F9FF] text-center">
              {match.homeTeam} {line}
            </p>
            <p className="font-oxanium font-bold text-[20px] text-[#00E676] text-center leading-[36px]">
              {formatScaledOdds(selected.home)}
            </p>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(`AH ${match.awayTeam} ${awayLine}`, selected.away)}
            className="flex-1 rounded-[8px] pt-[10px] pb-[0.5px] px-[6.5px] disabled:opacity-40"
            style={{ background: "rgba(0,230,118,0.1)", border: "0.5px solid rgba(0,230,118,0.5)" }}
          >
            <p className="font-oxanium font-semibold text-[12px] text-[#F1F9FF] text-center">
              {match.awayTeam} {awayLine}
            </p>
            <p className="font-oxanium font-bold text-[20px] text-[#00E676] text-center leading-[36px]">
              {formatScaledOdds(selected.away)}
            </p>
          </button>
        </div>
        <p className="font-oxanium font-normal text-[10px] text-[#9FBAD4] tracking-[0.2px] mt-2">
          {parseFloat(line) < 0
            ? `${match.homeTeam} must win by more than ${Math.abs(parseFloat(line))} goal(s) for home to cover.`
            : `${match.awayTeam} must win by more than ${Math.abs(parseFloat(line))} goal(s) for away to cover.`}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="flex h-[30px] gap-3">
        {handicapLines.map(({ line: availableLine }) => (
          <MarketLinePill key={availableLine} label={availableLine} active={selected.line === availableLine} onClick={() => setActiveLine(availableLine)} />
        ))}
      </div>
      <div className="flex gap-2">
        <MarketOddsButton
          label={`${match.homeTeam} ${line}`}
          odds={selected.home}
          disabled={disabled || pickState?.(`${match.homeTeam} ${line}`) === "disabled"}
          selected={pickState?.(`${match.homeTeam} ${line}`) === "selected"}
          onClick={() => onPick(`${match.homeTeam} ${line}`, selected.home)}
        />
        <MarketOddsButton
          label={`${match.awayTeam} ${awayLine}`}
          odds={selected.away}
          disabled={disabled || pickState?.(`${match.awayTeam} ${awayLine}`) === "disabled"}
          selected={pickState?.(`${match.awayTeam} ${awayLine}`) === "selected"}
          onClick={() => onPick(`${match.awayTeam} ${awayLine}`, selected.away)}
        />
      </div>
    </>
  );
};
