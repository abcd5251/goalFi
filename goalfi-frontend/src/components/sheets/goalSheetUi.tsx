import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { GOAL_GRADIENT } from "@/components/goal/goalUi";
import { normalizeDecimalInput } from "@/lib/tokenAmount";

/**
 * Shared chrome for the $Goal tab's action sheets (Lock, Manage Lock, Claim, Swap, Trade).
 *
 * The design draws all five identically: a bottom sheet on `background/base` with a 2px
 * green top edge, a green 20px title, a 28px round close button, a hairline rule, then
 * content and a stacked confirm/cancel pair. Sheet buttons are taller and rounder than
 * the card buttons (54px / radius 10 vs 36px / radius 8), so they live here rather than
 * being coaxed out of `goalUi`.
 */

export const SHEET_LABEL =
  "font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#9FBAD4]";

const SHEET_BUTTON =
  "flex h-[54px] w-full items-center justify-center rounded-[10px] font-oxanium text-[16px] font-bold leading-[24px] transition-all active:scale-[0.99] disabled:active:scale-100 disabled:cursor-not-allowed";

export const GoalSheet = ({
  title,
  onClose,
  accent = "green",
  children,
}: {
  title: string;
  onClose: () => void;
  /**
   * The colour of the 2px top edge. Sell $Goal (Figma 2375:10290) is the only sheet drawn
   * with the red edge — and only the edge: its title stays brand green like every other.
   */
  accent?: "green" | "red";
  children: ReactNode;
}) => {
  // Mounted only while visible, so the lock is unconditional — same as the vault sheets.
  useScrollLock(true);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className={`animate-slide-up relative max-h-[92dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[14px] border-t-2 bg-[#071019] ${
          accent === "red" ? "border-[#EA1955]" : "border-[#00E676]"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          <div className="flex items-start justify-between">
            <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="relative flex size-[28px] shrink-0 items-center justify-center rounded-[14px] bg-[rgba(241,249,255,0.07)] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[rgba(241,249,255,0.14)]"
            >
              <X className="size-[14px] text-[#9FBAD4]" />
            </button>
          </div>

          <div className="mb-6 mt-[13px] h-px w-full bg-[rgba(241,249,255,0.07)]" />

          {children}
        </div>
      </div>
    </div>
  );
};

/** Gradient-filled confirm. Collapses to flat grey when disabled, as the design shows. */
export const SheetConfirmButton = ({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${SHEET_BUTTON} ${
      disabled ? "bg-[#4F545F] text-[#071019]" : "text-[#071019] hover:brightness-105"
    }`}
    style={disabled ? undefined : { backgroundImage: GOAL_GRADIENT }}
  >
    {children}
  </button>
);

/** Solid-green confirm, for the sheets the design fills flat rather than gradient. */
export const SheetPrimaryButton = ({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${SHEET_BUTTON} ${
      disabled
        ? "bg-[#4F545F] text-[#071019]"
        : "bg-[#00E676] text-[#071019] drop-shadow-[0_0_2px_rgba(0,230,118,0.6)] hover:brightness-110"
    }`}
  >
    {children}
  </button>
);

export const SheetCancelButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className={`${SHEET_BUTTON} border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676] hover:bg-[rgba(0,230,118,0.18)]`}
  >
    Cancel
  </button>
);

/**
 * The amount field: label + "Available:" readout, then a 60px input with a unit and Max.
 *
 * `readOnly` covers the early-unlock case, where the contract's `earlyUnlock()` takes no
 * arguments and always releases the whole position — the field still shows the amount the
 * user is about to release, but offering an editable partial would be a lie.
 */
export const AmountField = ({
  label = "Amount",
  value,
  onChange,
  unit,
  availableLabel,
  onMax,
  readOnly,
  autoFocus,
}: {
  label?: string;
  value: string;
  onChange?: (next: string) => void;
  unit: string;
  availableLabel: string;
  onMax?: () => void;
  readOnly?: boolean;
  autoFocus?: boolean;
}) => (
  <div className="flex w-full flex-col gap-[6px]">
    <div className="flex items-center justify-between gap-3">
      <p className={SHEET_LABEL}>{label}</p>
      <div className="flex items-center gap-[6px]">
        <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
          Available:
        </p>
        <p className="text-right font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
          {availableLabel}
        </p>
      </div>
    </div>

    <div className="flex h-[60px] w-full items-center gap-[6px] rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px] shadow-[0_0_12px_0_rgba(57,255,20,0.05)]">
      <input
        inputMode="decimal"
        value={value}
        readOnly={readOnly}
        autoFocus={autoFocus}
        onChange={(e) => onChange?.(normalizeDecimalInput(e.target.value))}
        placeholder="0.00"
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent font-oxanium text-[24px] font-bold leading-[36px] text-[#F1F9FF] outline-none placeholder:text-[#4F545F] read-only:text-[#9FBAD4]"
      />
      <p className="shrink-0 font-oxanium text-[12px] font-semibold leading-[16px] text-[#9FBAD4]">
        {unit}
      </p>
      {onMax && (
        <button
          type="button"
          onClick={onMax}
          className="relative flex h-[26px] shrink-0 items-center justify-center rounded-[4px] border-[0.502px] border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-[10px] font-oxanium text-[12px] font-semibold leading-[16px] text-[#00E676] transition before:absolute before:-inset-2 before:content-[''] hover:bg-[rgba(0,230,118,0.2)]"
        >
          Max
        </button>
      )}
    </div>
  </div>
);

/**
 * The summary panel under a sheet's inputs.
 *
 * Gains the brand gradient wash once there is something real to show, and stays flat
 * while every row is still a placeholder — the design's empty and populated variants.
 */
export const SheetSummary = ({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) => (
  <div
    className="flex w-full flex-col rounded-[8px] px-[12px] py-[8px]"
    style={
      active
        ? { backgroundImage: "linear-gradient(90deg, rgba(0,230,118,0.12) 0%, rgba(212,255,0,0.07) 100%)" }
        : { backgroundColor: "rgba(241,249,255,0.07)" }
    }
  >
    {children}
  </div>
);

/** One row of a `SheetSummary`. */
export const SheetSummaryRow = ({
  label,
  value,
  unit,
  tone = "lime",
  emphasis = false,
}: {
  label: string;
  value: string;
  unit?: string;
  tone?: "lime" | "green" | "red" | "muted";
  /** Claim sheets use the Figma component's larger 20px value treatment. */
  emphasis?: boolean;
}) => {
  const valueColor = {
    lime: "text-[#D4FF00]",
    green: "text-[#00E676]",
    red: "text-[#EA1955]",
    muted: "text-[#9FBAD4]",
  }[tone];

  return (
    <div className="flex h-[24px] items-center justify-between gap-3">
      <p
        className={`font-oxanium text-[12px] ${
          emphasis
            ? "font-semibold leading-[16px] text-[#F1F9FF]"
            : "font-normal leading-[18px] text-[#9FBAD4]"
        }`}
      >
        {label}
      </p>
      <div className="flex items-center gap-[8px]">
        <p
          className={`text-right font-oxanium ${
            emphasis ? "text-[20px] font-bold leading-[36px]" : "text-[14px] font-semibold leading-[22px]"
          } ${valueColor}`}
        >
          {value}
        </p>
        {unit && (
          <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">{unit}</p>
        )}
      </div>
    </div>
  );
};

/** The 2px rule the sheets place between their summary and their actions. */
export const SheetDivider = () => (
  <div className="my-6 h-[2px] w-full rounded-[2px] bg-[rgba(241,249,255,0.07)]" />
);

/**
 * The 1Y/2Y/3Y/4Y selector.
 *
 * Percentages come from `VeGoalLock.ratioForYears`, not a hardcoded table — they happen
 * to match the design's 35/60/80/100% because that is what the contract returns, and
 * reading them keeps the sheet honest if the contract's table is ever retuned.
 */
export const LockPeriodPicker = ({
  label,
  years,
  ratios,
  selected,
  onSelect,
}: {
  label: string;
  years: readonly number[];
  ratios: Record<number, number | undefined>;
  selected: number;
  onSelect: (years: number) => void;
}) => (
  <div className="flex w-full flex-col gap-[8px]">
    <p className={SHEET_LABEL}>{label}</p>
    <div className="flex items-center gap-[10px]">
      {years.map((y) => {
        const active = y === selected;
        const ratio = ratios[y];
        return (
          <button
            key={y}
            type="button"
            onClick={() => onSelect(y)}
            aria-pressed={active}
            className={`flex h-[48px] flex-1 flex-col items-center justify-center rounded-[8px] transition-all active:scale-[0.98] ${
              active
                ? "bg-[#00E676] text-[#071019]"
                : "bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] hover:bg-[rgba(241,249,255,0.12)]"
            }`}
          >
            <span className="font-oxanium text-[16px] font-semibold leading-[24px]">{y}Y</span>
            <span className="font-oxanium text-[12px] font-normal leading-[18px]">
              {ratio !== undefined ? `${Math.round(ratio / 100)}%` : "—"}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);
