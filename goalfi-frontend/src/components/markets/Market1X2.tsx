import type { Match } from "@/types/domain";
import type { ScaledOdds } from "@/lib/odds";
import { MarketOddsButton } from "@/components/markets/MarketOddsButton";
import type { ParlayPickState } from "@/lib/parlayPickState";

export const Market1X2 = ({
  match,
  disabled,
  onPick,
  variant = "trade",
  selectedKey,
  pickState,
}: {
  match: Match;
  disabled?: boolean;
  onPick: (label: string, odds: ScaledOdds) => void;
  variant?: "trade" | "detail";
  selectedKey?: "home" | "draw" | "away";
  /**
   * Parlay-shelf state per option (spec §3/§8), from `parlayPickState`. Omitted on
   * surfaces that also place singles — greying a match out there would block its single.
   */
  pickState?: (label: string) => ParlayPickState;
}) => {
  if (!match.odds) {
    return (
      <p className="w-full py-3 text-center font-oxanium text-xs text-[#9FBAD4]">
        Odds unavailable
      </p>
    );
  }

  const options = [
    { label: "Home Win", odds: match.odds.home, key: "home" as const },
    { label: "Draw", odds: match.odds.draw, key: "draw" as const },
    { label: "Away Win", odds: match.odds.away, key: "away" as const },
  ];

  return (
    <div className={`flex ${variant === "detail" ? "gap-[6px]" : "gap-2"}`}>
      {options.map((option) => (
        <MarketOddsButton
          key={option.key}
          label={option.label}
          odds={option.odds}
          disabled={disabled || pickState?.(option.label) === "disabled"}
          selected={(variant === "detail" && selectedKey === option.key) || pickState?.(option.label) === "selected"}
          compact={variant === "detail"}
          onClick={() => onPick(option.label, option.odds)}
        />
      ))}
    </div>
  );
};
