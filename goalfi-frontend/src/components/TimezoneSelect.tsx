import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export interface TimezoneOption {
  /** Stored value — an IANA timezone id (e.g. "Asia/Tokyo"), "UTC", or "auto". */
  value: string;
  /** Primary label shown in the trigger and each row, e.g. "GMT+1". */
  label: string;
  /** Secondary description shown under the label, e.g. "Central European Time". */
  description: string;
}

interface TimezoneSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: TimezoneOption[];
  className?: string;
}

/**
 * Custom timezone dropdown matching the GoalFi design system
 * (Figma node 726-5448).
 *
 * Built on Radix Select so the menu renders in a portal with collision
 * detection — it can never be clipped by a scroll container or pushed off the
 * edge of the screen. The list scrolls natively and is capped to the available
 * viewport height, so every item stays reachable on short screens.
 */
export function TimezoneSelect({ value, onValueChange, options, className }: TimezoneSelectProps) {
  const selected = options.find((option) => option.value === value);

  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        aria-label="Select timezone"
        className={cn(
          "relative before:absolute before:inset-x-0 before:-inset-y-[11.5px] before:content-[''] flex max-w-[160px] items-center gap-1 bg-transparent font-oxanium text-[14px] font-semibold text-[#00E676] outline-none focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <span className="truncate">{selected?.label ?? "Select timezone"}</span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="size-4 shrink-0 text-[#00E676] transition-transform duration-200" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[357px] max-w-[calc(100vw-24px)] overflow-hidden rounded-lg border-[0.5px] border-[rgba(241,249,255,0.2)] bg-[#0b151f] shadow-[0_12px_40px_rgba(0,0,0,0.45)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          <SelectPrimitive.Viewport
            className="overflow-y-auto overscroll-contain"
            style={{ maxHeight: "min(360px, var(--radix-select-content-available-height, 360px))" }}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  className={cn(
                    "relative flex h-14 cursor-pointer select-none items-center justify-between gap-3 pl-5 pr-4 outline-none transition-colors",
                    index !== options.length - 1 && "border-b-[0.5px] border-[rgba(241,249,255,0.07)]",
                    isSelected
                      ? "bg-[rgba(0,207,255,0.10)]"
                      : "data-[highlighted]:bg-[rgba(241,249,255,0.05)]",
                  )}
                >
                  <span className="flex min-w-0 flex-col gap-px">
                    <SelectPrimitive.ItemText>
                      <span
                        className={cn(
                          "block truncate font-oxanium text-[12px] font-normal leading-[18px]",
                          isSelected ? "text-[#00E676]" : "text-[#F1F9FF]",
                        )}
                      >
                        {option.label}
                      </span>
                    </SelectPrimitive.ItemText>
                    <span
                      className={cn(
                        "block truncate font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px]",
                        isSelected ? "text-[#F1F9FF]" : "text-[#9FBAD4]",
                      )}
                    >
                      {option.description}
                    </span>
                  </span>

                  {isSelected && (
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#00E676]">
                      <Check className="size-3 text-[#00E676]" strokeWidth={3} />
                    </span>
                  )}
                </SelectPrimitive.Item>
              );
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
