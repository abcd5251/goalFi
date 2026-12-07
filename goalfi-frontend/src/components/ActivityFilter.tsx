import { useEffect, useRef, useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import checkboxChecked from "@/assets/activity/checkbox-checked.svg";
import checkboxUnchecked from "@/assets/activity/checkbox-unchecked.svg";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_CATEGORY_LABELS,
  activityFilterLabel,
  activityTypes,
  toggleActivityCategory,
  type ActivityCategory,
} from "@/lib/activityFilter";

/**
 * The Global Activity filter — collapsed row in Figma 2033:7432 (3060:2912), open panel in
 * 3060:2861.
 *
 * Closed it is a 358px-wide field at 7% white with a 20% white hairline; open it becomes a
 * blurred 90% surface with the green stroke, a "Select Activity" caption and five checkbox
 * rows separated by 1px rules — "All" plus the four categories. The panel overlays the list
 * rather than pushing it down, which is how the design draws it.
 */
export function ActivityFilter({
  selected,
  onChange,
}: {
  selected: readonly ActivityCategory[];
  onChange: (next: ActivityCategory[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const allSelected = activityTypes(selected) === undefined;

  // A tap anywhere else closes it — a dropdown that can only be dismissed by its own caret
  // strands anyone who opened it by accident.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const row = (
    label: string,
    checked: boolean,
    onSelect: () => void,
    withRule: boolean,
  ) => (
    <div key={label} className={`flex w-full flex-col items-center justify-center ${withRule ? "gap-2" : ""} py-1`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={onSelect}
        className="flex w-full items-center gap-6 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E676]"
      >
        <span className="flex-1 text-left font-oxanium text-[16px] font-normal leading-6 text-white">
          {label}
        </span>
        <span className="flex size-5 shrink-0 items-center justify-center">
          <img
            src={checked ? checkboxChecked : checkboxUnchecked}
            alt=""
            width={16}
            height={16}
            className="size-4"
          />
        </span>
      </button>
      {withRule && <div className="h-px w-full bg-[rgba(241,249,255,0.07)]" />}
    </div>
  );

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex w-full items-center gap-6 rounded-[8px] border border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] px-4 py-2.5"
      >
        <span className="flex-1 text-left font-oxanium text-[14px] font-normal leading-[22px] text-[#F1F9FF]">
          {activityFilterLabel(selected)}
        </span>
        <CaretDown className="size-5 shrink-0 text-[#00E676]" aria-hidden="true" />
        <span className="sr-only">Filter activity</span>
      </button>

      {open && (
        <div className="absolute inset-x-0 top-0 z-20 flex flex-col items-center gap-6 rounded-[8px] border border-[rgba(0,230,118,0.5)] bg-[rgba(11,21,31,0.9)] px-4 py-2.5 backdrop-blur-[6px]">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-expanded
            className="flex w-full items-center justify-between"
          >
            <span className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
              Select Activity
            </span>
            <CaretDown className="size-5 rotate-180 text-[#00E676]" aria-hidden="true" />
          </button>

          <div className="flex w-full flex-col items-start">
            {row("All", allSelected, () => onChange([]), true)}
            {ACTIVITY_CATEGORIES.map((category, index) =>
              row(
                ACTIVITY_CATEGORY_LABELS[category],
                !allSelected && selected.includes(category),
                () => onChange(toggleActivityCategory(selected, category)),
                index < ACTIVITY_CATEGORIES.length - 1,
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
