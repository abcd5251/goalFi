import * as SelectPrimitive from "@radix-ui/react-select";
import { CaretDown } from "@phosphor-icons/react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

interface BetFilterSelectProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly T[];
  className?: string;
}

/**
 * Full-width filter dropdown for the Profile bet list (Figma 2690:3319).
 *
 * A native <select> can't be used here: on Windows, Linux and Android, Chrome
 * draws the option list itself on a white sheet and the options inherit the
 * trigger's near-white text, so everything but the highlighted row disappears
 * (macOS draws a system menu, so the bug never shows on a Mac). Radix Select
 * renders the menu in our own markup, so it looks the same on every platform.
 */
export function BetFilterSelect<T extends string>({ value, onValueChange, options, className }: BetFilterSelectProps<T>) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={(next) => onValueChange(next as T)}>
      <SelectPrimitive.Trigger
        aria-label="Filter bets"
        className={cn(
          "flex w-full items-center justify-between rounded-lg bg-[rgba(241,249,255,0.07)] px-4 py-2.5 font-oxanium text-[14px] font-normal leading-[22px] text-[#F1F9FF] outline-none focus-visible:ring-1 focus-visible:ring-[#00CFFF]",
          className,
        )}
      >
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon asChild>
          <CaretDown className="size-5 shrink-0 text-[#9FBAD4]" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border-[0.5px] border-[rgba(241,249,255,0.2)] bg-[#0b151f] shadow-[0_12px_40px_rgba(0,0,0,0.45)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
        >
          <SelectPrimitive.Viewport>
            {options.map((option, index) => {
              const isSelected = option === value;
              return (
                <SelectPrimitive.Item
                  key={option}
                  value={option}
                  className={cn(
                    "relative flex h-11 cursor-pointer select-none items-center justify-between gap-3 px-4 font-oxanium text-[14px] leading-[22px] outline-none transition-colors",
                    index !== options.length - 1 && "border-b-[0.5px] border-[rgba(241,249,255,0.07)]",
                    isSelected
                      ? "bg-[rgba(0,207,255,0.10)] text-[#00E676]"
                      : "text-[#F1F9FF] data-[highlighted]:bg-[rgba(241,249,255,0.05)]",
                  )}
                >
                  <SelectPrimitive.ItemText>{option}</SelectPrimitive.ItemText>
                  {isSelected && <Check className="size-4 shrink-0 text-[#00E676]" strokeWidth={3} />}
                </SelectPrimitive.Item>
              );
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
