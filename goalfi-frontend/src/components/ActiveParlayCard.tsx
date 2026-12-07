import { CaretRight, Check } from "@phosphor-icons/react";
import { formatScaledOdds, type ScaledOdds } from "@/lib/odds";

// One open parlay ticket on the Trade tab — Figma 3279:5082 / 3279:5104.

export interface ActiveParlayCardProps {
  legCount: number;
  /** Legs already settled as won; drives the filled knobs. */
  legsWon: number;
  combinedOdds: ScaledOdds;
  /** True once any of the ticket's matches has kicked off. */
  inPlay: boolean;
  onOpen?: () => void;
}

const KNOB = 16;
/** Groove length between knobs: the Figma track is 108px for 3 legs and 168px for 5. */
const grooveWidth = (legCount: number) => (legCount <= 3 ? 30 : 22);

const ActiveParlayCard = ({ legCount, legsWon, combinedOdds, inPlay, onOpen }: ActiveParlayCardProps) => {
  const title = (
    <span className="flex items-center gap-[6px]">
      <span className="font-oxanium text-[14px] font-normal uppercase leading-[22px] text-[#D4FF00] underline decoration-solid [text-underline-position:from-font]">
        {legCount}-leg parlay
      </span>
      <CaretRight size={15} className="shrink-0 text-[#00E676]" aria-hidden />
    </span>
  );

  return (
    <div className="flex min-h-[72px] w-full flex-col justify-center gap-2 rounded-[8px] bg-[rgba(0,207,255,0.1)] px-3 py-[6px]">
      <div className="flex w-full items-center justify-between">
        {onOpen ? (
          <button type="button" onClick={onOpen} className="text-left">
            {title}
          </button>
        ) : (
          title
        )}
        <span
          className={`flex h-5 items-center rounded-[4px] px-2 py-px font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] ${
            inPlay
              ? "bg-[rgba(212,255,0,0.1)] text-[#D4FF00]"
              : "bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
          }`}
        >
          {inPlay ? "In play" : "Not started yet"}
        </span>
      </div>

      <div className="flex w-full items-center justify-between">
        <div className="flex items-center" role="img" aria-label={`${legsWon} of ${legCount} legs won`}>
          {Array.from({ length: legCount }, (_, i) => {
            const won = i < legsWon;
            return (
              <div key={i} className="flex items-center">
                <span
                  className={`flex shrink-0 items-center justify-center rounded-full border-2 ${
                    won
                      ? "border-[#00E676] bg-[rgba(0,230,118,0.1)] text-[#00E676]"
                      : "border-[#D4FF00] bg-[rgba(212,255,0,0.1)]"
                  }`}
                  style={{ width: KNOB, height: KNOB }}
                >
                  {won && <Check size={9} weight="bold" aria-hidden />}
                </span>
                {i < legCount - 1 && (
                  <span
                    className={`h-[2px] rounded-[10px] ${
                      i < legsWon - 1 ? "bg-[#00E676]" : "bg-[rgba(212,255,0,0.5)]"
                    }`}
                    style={{ width: grooveWidth(legCount) }}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">Combined Odds</span>
          <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#00E676]">
            {formatScaledOdds(combinedOdds)}x
          </span>
        </div>
      </div>
    </div>
  );
};

export default ActiveParlayCard;
