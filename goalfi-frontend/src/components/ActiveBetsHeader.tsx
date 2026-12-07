import { CaretRightIcon } from "@phosphor-icons/react";

// "ACTIVE BETS": the strip a match card wears once the player holds positions on it — Figma
// 3374:3181 / 3376:3845 / 3376:3863 (one chip per kind held) and the same header sitting on
// the Match list card (3374:3121) and the Trade card (3374:3204). Tapping it opens that
// match's Market tab at My Positions.

export interface ActiveBetsHeaderProps {
  singles: number;
  parlays: number;
  onOpen: () => void;
  className?: string;
}

const Chip = ({ label, count, tone }: { label: string; count: number; tone: "green" | "lime" }) => (
  <span
    className={`flex h-5 items-center gap-1 rounded-[4px] px-[6px] py-[2px] font-oxanium text-[12px] leading-[18px] ${
      tone === "green"
        ? "bg-[rgba(0,230,118,0.1)] text-[#00E676]"
        : "bg-[rgba(212,255,0,0.1)] text-[#D4FF00]"
    }`}
  >
    <span className="font-normal">{label}</span>
    <span className="font-semibold">{count}</span>
  </span>
);

const ActiveBetsHeader = ({ singles, parlays, onOpen, className = "" }: ActiveBetsHeaderProps) => {
  if (singles + parlays === 0) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        // The header sits inside tappable cards; its own tap must not also fire the card's.
        e.stopPropagation();
        onOpen();
      }}
      aria-label={`Active bets: ${singles} single, ${parlays} parlay. Open my positions`}
      className={`flex h-9 w-full items-center justify-between border-b border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-3 text-left ${className}`}
    >
      <span className="flex items-center gap-1">
        <span aria-hidden className="text-[16px] leading-[22px]">
          ⚡
        </span>
        <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
          Active Bets
        </span>
      </span>
      <span className="flex items-center gap-[6px]">
        {singles > 0 && <Chip label="Singles" count={singles} tone="green" />}
        {parlays > 0 && <Chip label="Parlay" count={parlays} tone="lime" />}
        <CaretRightIcon size={16} className="ml-1 shrink-0 text-[#00E676]" aria-hidden />
      </span>
    </button>
  );
};

export default ActiveBetsHeader;
