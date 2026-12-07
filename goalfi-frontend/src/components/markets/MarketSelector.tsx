import type { MarketFilter } from "@/components/markets/marketTypes";

export const VISIBLE_MARKET_FILTERS: MarketFilter[] = ["1X2", "Handicap", "Over/Under"];

export const MarketSelector = ({
  value,
  onChange,
  variant = "trade",
}: {
  value: MarketFilter;
  onChange: (value: MarketFilter) => void;
  /** trade = Trade Hall pills; match = full-width row in match detail if needed */
  variant?: "trade" | "match";
}) => (
  <div
    className={
      variant === "trade"
        ? "flex h-[52px] w-full items-start justify-center gap-[6px] py-[9px]"
        : "flex gap-[6px] py-[9px]"
    }
  >
    {VISIBLE_MARKET_FILTERS.map((item) => {
      const isActive = value === item;
      return (
        <button
          key={item}
          type="button"
          onClick={() => onChange(item)}
          className={`relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] h-9 flex-1 rounded-[8px] border-[0.5px] px-2 font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] transition-colors ${
            isActive
              ? "border-[#D4FF00] bg-[rgba(212,255,0,0.10)] text-[#D4FF00]"
              : "border-[rgba(241,249,255,0.20)] bg-[rgba(241,249,255,0.07)] text-[#F1F9FF]"
          }`}
        >
          {item}
        </button>
      );
    })}
  </div>
);
