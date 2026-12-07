import { InfoIcon } from "@phosphor-icons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const SETTLEMENT_RULE_TEXT =
  "This market only settles based on the result at 90 minutes plus stoppage time. Extra time and penalties are not included.";

const iconBoxClass =
  "flex size-[18px] items-center justify-center rounded-full text-[#00E676]";

/**
 * Opens on a tap or click and stays until it is dismissed (outside tap, Escape, or the icon
 * again). It used to be a hover tooltip: on a phone a tap fires hover and leave together, so
 * the text flashed for a second, and on desktop it opened without any click.
 */
export const SettlementRuleTooltip = () => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        className={`${iconBoxClass} bg-[rgba(0,230,118,0.08)] transition-colors hover:bg-[rgba(0,230,118,0.16)]`}
        aria-label="90 minutes settlement rule"
      >
        <InfoIcon size={16} weight="bold" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      side="bottom"
      align="end"
      sideOffset={8}
      collisionPadding={12}
      className="w-auto max-w-[252px] rounded-[8px] border-[0.5px] border-[rgba(241,249,255,0.2)] bg-[#0B151F] px-3 py-2 shadow-none"
    >
      <div className="flex items-start gap-2">
        <InfoIcon size={16} weight="bold" className="mt-[1px] flex-shrink-0 text-[#00E676]" />
        <p className="font-oxanium text-[10px] font-normal leading-[14px] text-[#9FBAD4]">
          {SETTLEMENT_RULE_TEXT}
        </p>
      </div>
    </PopoverContent>
  </Popover>
);

export const SettlementRuleLabel = () => (
  <div className="flex items-center gap-1.5">
    <span className="font-oxanium text-[10px] font-semibold uppercase leading-[12px] tracking-[0.2px] text-[#4F545F]">
      Reg Time
    </span>
    <SettlementRuleTooltip />
  </div>
);

/** The note on the confirm screens — Figma 3378:4187 "ToolTip": a surface bar, icon + two lines. */
export const SettlementRuleDisclaimer = ({
  className = "",
}: {
  className?: string;
}) => (
  <div className={`flex items-start gap-[10px] rounded-[10px] bg-[#0B151F] py-3 pl-[14px] pr-3 ${className}`}>
    <InfoIcon size={24} className="shrink-0 text-[#00E676]" aria-hidden />
    <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
      {SETTLEMENT_RULE_TEXT}
    </p>
  </div>
);
