/**
 * A pill row of time windows.
 *
 * Two of these render on the LP tab — one for the Active NAV chart, one for the Platform
 * APR tile — and APR spec §3.2 requires them to be INDEPENDENT controls. Each instance
 * therefore owns nothing: the parent holds separate state per row, so switching the chart
 * to Real-time cannot make the APR number disappear or behave oddly.
 *
 * `disabled` exists for AC6: when the pool has under a year of history the engine reports no
 * 1Y rate, and the pill must grey out rather than offer a figure extrapolated from weeks.
 */

interface WindowSelectorProps<T extends string> {
  windows: readonly T[];
  selected: T;
  onSelect: (window: T) => void;
  /**
   * Rendered label per window — "realtime" becomes "Real-time". Typed against `string` rather
   * than `T` so the shared `windowLabel` helper doesn't collapse `T` back to `string`.
   */
  labelFor: (window: string) => string;
  /** Windows the engine has no data for. */
  isDisabled?: (window: string) => boolean;
  /** Accessible name, e.g. "NAV chart window". Distinguishes the two rows for a11y. */
  ariaLabel: string;
  /**
   * `sm` is the 36×24 pill Figma 2748:5118 draws in the Active NAV header, where the row has
   * to share a line with the card title. It renders 24px tall but keeps a 36px touch target
   * through the `before:` overlay, so the compact look costs nothing in tappability.
   */
  size?: "md" | "sm";
}

export function WindowSelector<T extends string>({
  windows,
  selected,
  onSelect,
  labelFor,
  isDisabled,
  ariaLabel,
  size = "md",
}: WindowSelectorProps<T>) {
  const small = size === "sm";
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex items-center ${small ? "flex-nowrap gap-[6px]" : "flex-wrap gap-[4px]"}`}
    >
      {windows.map((window) => {
        const disabled = isDisabled?.(window) ?? false;
        const active = window === selected && !disabled;
        return (
          <button
            key={window}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onSelect(window)}
            className={[
              "font-oxanium font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B151F]",
              small
                ? "relative flex h-6 w-9 items-center justify-center rounded-[4px] text-[12px] leading-4 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                : "min-h-9 rounded-[6px] px-2 py-1 text-[10px] leading-[14px] tracking-[0.2px]",
              // Figma 2748:5119-5126: the selected pill is a solid lime chip with dark text,
              // the rest are lime-10 washes behind a lime outline, and a window the engine
              // cannot serve is a flat grey slab with no outline at all.
              disabled
                ? "cursor-not-allowed bg-[#4F545F] text-[#9FBAD4]"
                : active
                  ? "bg-[#D4FF00] text-[#0B151F]"
                  : "border-[0.5px] border-[rgba(212,255,0,0.5)] bg-[rgba(212,255,0,0.1)] text-[#D4FF00] hover:bg-[rgba(212,255,0,0.18)]",
            ].join(" ")}
          >
            {labelFor(window)}
          </button>
        );
      })}
    </div>
  );
}

export default WindowSelector;
