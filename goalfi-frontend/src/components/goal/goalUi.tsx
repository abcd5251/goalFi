import type { ReactNode } from "react";
import { Info, WarningOctagon, Warning } from "@phosphor-icons/react";

/**
 * Shared primitives for the Profile → $Goal tab.
 *
 * Values are the Figma design-system tokens as literals, matching how the rest of this
 * codebase styles itself (arbitrary Tailwind values, `font-oxanium`) rather than
 * introducing a parallel CSS-variable layer just for this tab.
 *
 *   overlay/cyan-10    rgba(0,207,255,0.1)     card surface
 *   overlay/white-7    rgba(241,249,255,0.07)  divider, inset surface
 *   stroke/cyan-20     rgba(0,207,255,0.2)     progress track
 *   text/primary       #F1F9FF
 *   text/secondary     #9FBAD4
 *   brand/green        #00E676
 *   brand/lime         #D4FF00
 *   brand/red          #EA1955
 *   feedback/warning   #FF9500
 *   feedback/disabled  #4F545F
 *   background/base    #071019
 */

/**
 * The design's `grdient Token 10%` card fill — the brand gradient at 10% over the page base.
 *
 * Figma paints it as a flattened image on every $Goal card; reproduced here as the live
 * gradient so the cards stay one system with the buttons that use `GOAL_GRADIENT`.
 */
export const TOKEN_GRADIENT_10 =
  "linear-gradient(90deg, rgba(0,230,118,0.10) 0%, rgba(212,255,0,0.10) 100%)";

export const CARD =
  "w-full rounded-[10px] bg-[rgba(0,207,255,0.1)] p-[12px] flex flex-col gap-[12px]";

/**
 * A $Goal-tab card surface: the token gradient at 10%, 12px padding, 10px radius.
 *
 * Every card on this screen (Figma 2861:3613) is this surface. `gap` varies per card, so it
 * is passed rather than baked in.
 */
export const GoalCard = ({
  label,
  sublabel,
  action,
  headerExtra,
  gap = 12,
  ariaLabel,
  children,
}: {
  /** Rendered as the uppercase card heading. Pass a node for a gradient-filled label. */
  label: ReactNode;
  /** The parenthetical under a heading, e.g. "(esGOAL · Sub-Ledger B / Treasury)". */
  sublabel?: string;
  /** Right-aligned affordance on the heading row — an info button or a icon button. */
  action?: ReactNode;
  /**
   * Content that shares the heading row's left column, under the label.
   *
   * My token position (2861:3694) puts its hero here so the 36px ListBullets button sits
   * beside the label *and* the figure rather than only the label — the two are one block in
   * Figma, and rendering the hero as an ordinary child adds a gap the design does not have.
   */
  headerExtra?: ReactNode;
  gap?: 8 | 10 | 12;
  ariaLabel: string;
  children: ReactNode;
}) => (
  <section
    aria-label={ariaLabel}
    className="flex w-full flex-col rounded-[10px] p-[12px]"
    style={{ gap: `${gap}px`, backgroundImage: TOKEN_GRADIENT_10 }}
  >
    <div
      className={`flex w-full justify-between gap-[8px] ${
        headerExtra ? "items-start" : "items-center"
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
        {typeof label === "string" ? <p className={CARD_LABEL}>{label}</p> : label}
        {sublabel && (
          <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            {sublabel}
          </p>
        )}
        {headerExtra && <div className="mt-[8px] w-full">{headerExtra}</div>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

/** Oxanium 12/semibold, 0.6px tracking, uppercase — every card and section heading. */
export const CARD_LABEL =
  "font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]";

/**
 * A card heading painted with the brand gradient — the design uses it on "My token position".
 *
 * Figma exports it as a background-image text fill; `bg-clip-text` is the live equivalent.
 */
export const GradientCardLabel = ({ children }: { children: ReactNode }) => (
  <p
    className={`${CARD_LABEL} bg-clip-text text-transparent`}
    style={{ backgroundImage: GOAL_GRADIENT }}
  >
    {children}
  </p>
);

/** The 36px headline number on the balance cards. */
export const HERO_VALUE =
  "font-oxanium text-[36px] font-bold leading-[36px] text-[#F1F9FF]";

/** The unit that sits beside a hero value ("$Goal", "esGoal"). */
export const HERO_UNIT =
  "font-oxanium text-[16px] font-semibold leading-[24px] text-[#9FBAD4]";

/** The cyan→lime brand gradient, used as a fill and (via bg-clip-text) as a text fill. */
export const GOAL_GRADIENT = "linear-gradient(90deg, #00E676 0%, #D4FF00 100%)";

/** Green glow behind a primary action, from the design's `glow/green/default` effect. */
const GREEN_GLOW = "drop-shadow-[0_0_2px_rgba(0,230,118,0.6)] drop-shadow-[0_0_4px_rgba(0,230,118,0.4)]";

const BUTTON_BASE =
  "relative flex h-[36px] items-center justify-center rounded-[8px] font-oxanium text-[16px] font-bold leading-[24px] transition-all active:scale-[0.98] disabled:active:scale-100 disabled:cursor-not-allowed";

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
  "aria-label"?: string;
};

/** Solid green primary — Buy, Swap, Confirm. */
export const PrimaryButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${BUTTON_BASE} ${
      disabled
        ? "bg-[#4F545F] text-[#071019]"
        : `bg-[#00E676] text-[#071019] ${GREEN_GLOW} hover:brightness-110`
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/** Green-outlined secondary — Sell, Cancel, Vest 365 Days. */
export const OutlineButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${BUTTON_BASE} border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676] ${
      disabled ? "opacity-40" : "hover:bg-[rgba(0,230,118,0.18)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/**
 * Gradient-filled action — Lock $Goal, Re-lock, Confirm Lock.
 *
 * Disabled collapses to the design's flat `feedback/disabled` grey rather than a faded
 * gradient, which is how the Figma "nothing entered yet" states render it.
 */
export const GradientButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${BUTTON_BASE} ${disabled ? "bg-[#4F545F] text-[#071019]" : "text-[#071019] hover:brightness-105"} ${className}`}
    style={disabled ? undefined : { backgroundImage: GOAL_GRADIENT }}
    {...rest}
  >
    {children}
  </button>
);

/**
 * Green-outlined action with gradient *text* — Manage Lock, Withdraw.
 *
 * The design paints the label with the same cyan→lime gradient over a near-transparent
 * gradient wash, so the border stays a flat green while the text carries the gradient.
 */
export const GradientOutlineButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${BUTTON_BASE} border border-[#00E676] ${
      disabled ? "opacity-40" : "hover:bg-[rgba(0,230,118,0.08)]"
    } ${className}`}
    style={{ backgroundImage: "linear-gradient(90deg, rgba(0,230,118,0.10) 0%, rgba(212,255,0,0.10) 100%)" }}
    {...rest}
  >
    <span
      className="bg-clip-text text-transparent"
      style={{ backgroundImage: GOAL_GRADIENT }}
    >
      {children}
    </span>
  </button>
);

/**
 * Amber-outlined action — "Claim now".
 *
 * The design deliberately does not paint this one green: it is the instant cash-out, and
 * taking it burns half the position (§5.6 Option A). It carries the same `feedback/warning`
 * tone as the burn notice directly beneath it, so the button and its warning read as one
 * thing. Disabled collapses to flat grey.
 */
export const WarningButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`${BUTTON_BASE} ${
      disabled
        ? "bg-[#4F545F] text-[#071019]"
        : "border border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)] text-[#FF9500] hover:bg-[rgba(255,149,0,0.2)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/** 2px full-width rule between blocks inside a card. */
export const Divider = ({ className = "" }: { className?: string }) => (
  <div className={`h-[2px] w-full shrink-0 bg-[rgba(241,249,255,0.07)] ${className}`} />
);

/** Small tappable info affordance beside a heading. */
export const InfoButton = ({ label, onClick }: { label: string; onClick?: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className="relative flex size-[24px] shrink-0 items-center justify-center text-[#9FBAD4] transition before:absolute before:-inset-2 before:content-[''] hover:text-[#00CFFF]"
  >
    <Info size={20} />
  </button>
);

/** Amber advisory strip — penalty and vesting warnings. */
export const WarningNote = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full items-start gap-[10px] rounded-[10px] bg-[rgba(255,149,0,0.1)] px-[12px] py-[8px]">
    <Warning size={15} className="mt-[2px] shrink-0 text-[#FF9500]" />
    <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#FF9500]">{children}</p>
  </div>
);

/** Muted advisory strip — a basis or scope note, not a warning about a cost. */
export const MutedNote = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full items-start gap-[10px] rounded-[10px] bg-[rgba(159,186,212,0.1)] px-[12px] py-[8px]">
    <Info size={15} className="mt-[2px] shrink-0 text-[#9FBAD4]" />
    <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">{children}</p>
  </div>
);

/** Red advisory strip — an expired lock, a rejected amount. */
export const ErrorNote = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full items-start gap-[10px] rounded-[10px] bg-[rgba(234,25,85,0.1)] px-[12px] py-[8px]">
    <WarningOctagon size={15} className="mt-[2px] shrink-0 text-[#EA1955]" />
    <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">{children}</p>
  </div>
);

/**
 * The `FULL` / `PRO-RATED` pill beside a yield figure.
 *
 * Whitepaper §5.5 Step 3: an LP receives their full entitlement only when the Boosted
 * Yield pool covers the sum of every locked LP's entitlement; otherwise everyone is
 * pro-rated down. Which of the two applies is a network-wide comparison, so `undefined`
 * (badge hidden) is the correct state until the backend reports it.
 */
export const YieldBadge = ({ prorated }: { prorated: boolean | undefined }) => {
  if (prorated === undefined) return null;
  return (
    <div
      className={`flex h-[20px] shrink-0 items-center justify-center rounded-[4px] border-[0.502px] px-[6px] ${
        prorated
          ? "border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)]"
          : "border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)]"
      }`}
    >
      <p
        className={`font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] ${
          prorated ? "text-[#FF9500]" : "text-[#00E676]"
        }`}
      >
        {prorated ? "PRO-RATED" : "FULL"}
      </p>
    </div>
  );
};

/**
 * A 10px progress bar. `tone` picks the fill: the brand gradient for normal vesting,
 * solid amber for the crisis-rescue track the design renders in `feedback/warning`.
 */
export const ProgressBar = ({
  percent,
  tone = "gradient",
}: {
  percent: number;
  tone?: "gradient" | "warning";
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <div className="h-[10px] w-full overflow-hidden rounded-[5px] bg-[rgba(0,207,255,0.2)]">
      {/* Only the left edge is rounded, as the design draws it. Rounding all four turns a
          low percentage into a floating dot rather than a bar that starts at zero. */}
      <div
        className={`h-full rounded-l-[5px] transition-[width] duration-500 ${
          tone === "warning" ? "bg-[#FF9500]" : ""
        }`}
        style={{
          width: `${clamped}%`,
          ...(tone === "gradient" ? { backgroundImage: GOAL_GRADIENT } : {}),
        }}
      />
    </div>
  );
};

/** The centred `12.3% unlocked · 87.7% remaining` caption under a progress bar. */
export const ProgressCaption = ({
  unlocked,
  remaining,
}: {
  unlocked: string;
  remaining: string;
}) => (
  <p className="w-full text-center font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
    <span className="text-[#00E676]">{unlocked}% unlocked</span>
    {` · ${remaining}% remaining`}
  </p>
);

/**
 * A labelled row inside a sheet's summary block ("You receive", "Projected Boost").
 *
 * `tone` colours the value: lime for a headline figure, green for a positive, red for a
 * penalty, muted for an unknown.
 */
export const SummaryRow = ({
  label,
  value,
  unit,
  tone = "lime",
}: {
  label: string;
  value: string;
  unit?: string;
  tone?: "lime" | "green" | "red" | "muted";
}) => {
  const valueColor = {
    lime: "text-[#D4FF00]",
    green: "text-[#00E676]",
    red: "text-[#EA1955]",
    muted: "text-[#9FBAD4]",
  }[tone];

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">{label}</p>
      <div className="flex items-baseline gap-[8px]">
        <p className={`font-oxanium text-[16px] font-bold leading-[24px] ${valueColor}`}>{value}</p>
        {unit && (
          <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">{unit}</p>
        )}
      </div>
    </div>
  );
};

/**
 * The hero row every $Goal card shares: a big figure with its unit, and the USDC equivalent.
 *
 * Figma draws this identically on My token position, Lock status, esGOAL balance, Token
 * incentive and Crisis rescue subsidy (2861:3694 / 3775, 2892:5824 / 5717, 2925:6019), so it
 * lives here rather than being re-typed five times with five slightly different line-heights.
 *
 * `usd` is the formatted amount alone (`$300.00`); the approximation tilde is added here, so
 * no caller can disagree about it. `null` means no price feed could convert the figure, and
 * the right-hand side then renders an em-dash rather than a zero.
 */
export const HeroRow = ({
  value,
  unit,
  usd,
  tone = "primary",
  action,
}: {
  value: string;
  unit: string;
  usd: string | null;
  tone?: "primary" | "lime" | "green" | "muted";
  /** Replaces the USDC block — used by the boosted-yield card's "82% paid out" pill. */
  action?: ReactNode;
}) => {
  const valueColor = {
    primary: "text-[#F1F9FF]",
    lime: "text-[#D4FF00]",
    green: "text-[#00E676]",
    muted: "text-[#9FBAD4]",
  }[tone];

  return (
    <div className="flex w-full items-center justify-between gap-3 px-[4px]">
      <div className="flex min-w-0 items-center gap-[16px]">
        <p className={`shrink-0 font-oxanium text-[28px] font-bold leading-[36px] ${valueColor}`}>
          {value}
        </p>
        <p className="truncate font-oxanium text-[14px] font-semibold leading-[22px] text-[#9FBAD4]">
          {unit}
        </p>
      </div>
      {action ?? (
        <div className="flex h-[26px] shrink-0 items-center justify-center gap-[6px] whitespace-nowrap">
          <p className="text-right font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            {usd === null ? "—" : `~${usd}`}
          </p>
          <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            USDC
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * One of the three tiles that sit just below a card (Free / Locked / Vesting, Boost / veGOAL /
 * MPs). The row is a sibling of the card, not a child — the design leaves a 4px gutter and
 * gives the tiles their own rounded corners.
 */
export const StatTileRow = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-3 gap-[4px]">{children}</div>
);

export const StatTile = ({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  /** The `≈ $100` third line. Omitted on the lock tiles, which are quantities only. */
  sub?: string;
}) => (
  <div
    className="flex min-w-0 flex-col items-start rounded-[8px] px-[8px] py-[6px]"
    style={{ backgroundImage: TOKEN_GRADIENT_10 }}
  >
    <p
      className="truncate bg-clip-text font-oxanium text-[10px] font-semibold uppercase leading-[15px] tracking-[0.2px] text-transparent"
      style={{ backgroundImage: GOAL_GRADIENT }}
    >
      {label}
    </p>
    <p className="w-full truncate font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
      {value}
    </p>
    {sub !== undefined && (
      <p className="w-full truncate font-oxanium text-[10px] font-normal leading-[16px] tracking-[0.2px] text-[#9FBAD4]">
        {sub}
      </p>
    )}
  </div>
);

/**
 * The inset `label value` chip — "Today's PnL 0.00 (0.0%)", "Annualized reference 9.2%".
 * Shrink-wrapped to its content, as the design draws it.
 */
export const StatPill = ({ label, value }: { label: string; value: string }) => (
  <div className="flex h-[28px] shrink-0 items-center gap-[6px] self-start rounded-[4px] bg-[rgba(241,249,255,0.07)] px-[12px]">
    <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">{label}</p>
    <p className="font-oxanium text-[14px] font-semibold leading-[18px] text-[#9FBAD4]">{value}</p>
  </div>
);

/** The 10px caption under a card — a basis note, a disclaimer, a threshold. */
export const CardFootnote = ({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "primary" | "warning";
}) => (
  <p
    className={`font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] ${
      { muted: "text-[#9FBAD4]", primary: "text-[#F1F9FF]", warning: "text-[#FF9500]" }[tone]
    }`}
  >
    {children}
  </p>
);

/**
 * The `0 Days vested … 365 Left of 365` row above a vesting bar.
 *
 * Both vesting cards draw it identically (2892:5717, 2925:6019); the crisis card only differs
 * in painting its elapsed count in `text/primary` rather than `text/secondary`.
 */
export const VestScheduleRow = ({
  elapsed,
  remaining,
  total,
  unit = "Days vested",
  tone = "muted",
}: {
  elapsed: string;
  remaining: string;
  total: string;
  unit?: string;
  tone?: "muted" | "primary";
}) => (
  <div className="flex w-full items-start justify-between whitespace-nowrap px-[6px] font-oxanium text-[12px] font-normal leading-[18px]">
    <div className="flex items-center gap-[6px]">
      <p className={tone === "primary" ? "text-[#F1F9FF]" : "text-[#9FBAD4]"}>{elapsed}</p>
      <p className="text-[#9FBAD4]">{unit}</p>
    </div>
    <div className="flex items-center gap-[6px]">
      <p className="text-[#F1F9FF]">{remaining}</p>
      <p className="text-[#9FBAD4]">Left of</p>
      <p className="text-[#F1F9FF]">{total}</p>
    </div>
  </div>
);

/** A 36×36 icon button on a card heading row — the design's wallet-history affordance. */
export const IconButton = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className="flex size-[36px] shrink-0 items-center justify-center rounded-[8px] bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] transition-colors hover:bg-[rgba(241,249,255,0.12)]"
  >
    {children}
  </button>
);

/** The `82% Paid out` pill beside the boosted-yield figure. */
export const PaidOutPill = ({ label, tone }: { label: string; tone: "lime" | "warning" }) => (
  <div
    className={`flex shrink-0 items-center justify-center rounded-[4px] border-[0.502px] px-[4px] py-[5px] ${
      tone === "lime"
        ? "border-[rgba(212,255,0,0.5)] bg-[rgba(212,255,0,0.1)]"
        : "border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)]"
    }`}
  >
    <p
      className={`text-center font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] ${
        tone === "lime" ? "text-[#D4FF00]" : "text-[#FF9500]"
      }`}
    >
      {label}
    </p>
  </div>
);

/** The design's disabled/secondary pair used by the vesting card's two actions. */
export const MutedButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex h-[36px] items-center justify-center rounded-[8px] px-[12px] py-[6px] font-oxanium text-[14px] font-semibold leading-[22px] transition-all active:scale-[0.98] disabled:active:scale-100 disabled:cursor-not-allowed ${
      disabled
        ? "bg-[#4F545F] text-[#0B151F]"
        : "border border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)] text-[#FF9500] hover:bg-[rgba(255,149,0,0.2)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/** Green-outlined secondary sized for the vesting card's "Continue vesting". */
export const SecondaryButton = ({ children, onClick, disabled, className = "", ...rest }: ButtonProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex h-[36px] items-center justify-center rounded-[8px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-[12px] py-[6px] font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF] transition-all active:scale-[0.98] disabled:active:scale-100 disabled:cursor-not-allowed ${
      disabled ? "opacity-40" : "hover:bg-[rgba(0,230,118,0.18)]"
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);
