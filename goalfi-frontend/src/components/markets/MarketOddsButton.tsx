import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";

export const MarketOddsButton = ({
  label,
  odds,
  onClick,
  disabled,
  selected,
  compact,
}: {
  label: string;
  /** Quoted price, scaled x1000 (2780 = 2.78) — never a decimal. */
  odds: ScaledOdds;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
  /** Match detail Market tab uses slightly tighter padding */
  compact?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`group flex flex-1 flex-col items-center justify-center rounded-[8px] border-[0.5px] transition hover:brightness-110 disabled:opacity-40 ${
      // The pressed state reads green, like the selected one (Figma 3562:3703).
      selected ? "" : "active:bg-[#00E676] active:shadow-[0_0_12px_rgba(0,230,118,0.8),0_0_20px_rgba(0,230,118,0.6)]"
    } ${
      compact ? "gap-[3px] py-[10px]" : "h-16 pt-[10px] text-center"
    } ${
      selected
        ? "border-[rgba(0,230,118,0.5)] bg-[#00E676] shadow-[0_0_12px_rgba(0,230,118,0.8),0_0_20px_rgba(0,230,118,0.6)]"
        : "border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.13)]"
    }`}
  >
    <span
      className={`max-w-full truncate font-oxanium text-[12px] font-semibold leading-4 ${
        selected ? "text-[#071019]" : "text-[#F1F9FF] group-active:text-[#071019]"
      }`}
    >
      {label}
    </span>
    <span
      className={`font-oxanium font-bold ${compact ? "text-[20px] leading-none" : "text-[20px] leading-9"} ${
        selected ? "text-[#071019]" : "text-[#00E676] group-active:text-[#071019]"
      } ${compact ? "" : "mt-[3px]"}`}
    >
      {formatScaledOdds(odds)}
    </span>
  </button>
);
