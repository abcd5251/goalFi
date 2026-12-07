import { useState, type ReactNode } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import paperPlaneIcon from "@/assets/quest-rewards/paper-plane.svg";

export interface ComingSoonSheetProps {
  /** 56px glyph, exported from the design (gift, plugs, …). */
  icon: ReactNode;
  /** Lime headline, e.g. "Quest Rewards" or "Buzz". */
  title: string;
  /** Two-line lime callout under the headline. */
  phaseCallout: ReactNode;
  /** White body copy. */
  description: string;
  /** Dismiss the sheet (backdrop tap, "Maybe Later", Escape). */
  onClose: () => void;
  /** Invoked with the entered email when the user submits. */
  onNotify?: (email: string) => void;
}

/**
 * Radial gradient reproduced from the Figma nodes (1410:1641, 2221:6623). Both
 * sheets use the identical fill: an SVG radialGradient anchored bottom-center
 * that reads as a near-vertical gradient — darkest at the bottom (#071019),
 * lightening toward the top (#13283F).
 */
const SHEET_BACKGROUND =
  "radial-gradient(300% 92% at 50% 100%, rgba(7,16,25,1) 0%, rgba(7,16,25,1) 60.1%, rgba(13,28,44,1) 80%, rgba(19,40,63,1) 100%)";

/**
 * The "Coming Soon" bottom sheet, shared by every Phase 2 announcement.
 *
 * Quest Rewards (1410:1641) and Buzz (2221:6623) are the same sheet down to the
 * gradient, radius, drag handle, type scale and the deliberately-disabled-looking
 * Notify Me button — only the glyph and copy differ, so they are props.
 */
export const ComingSoonSheet = ({
  icon,
  title,
  phaseCallout,
  description,
  onClose,
  onNotify,
}: ComingSoonSheetProps) => {
  const [email, setEmail] = useState("");
  // Mounted only while the sheet should be visible, so the lock is unconditional.
  useScrollLock(true);

  const titleId = `coming-soon-${title.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-[430px] rounded-t-[22px] border-[0.502px] border-[rgba(0,240,255,0.13)] animate-slide-up"
        style={{ background: SHEET_BACKGROUND }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="flex flex-col items-center px-5 pb-[calc(2.25rem+env(safe-area-inset-bottom,0px))] pt-6">
          {/* Drag handle */}
          <div className="h-1 w-9 rounded-[2px] bg-[rgba(241,249,255,0.2)]" />

          <div className="mt-7 size-14">{icon}</div>

          {/* Title + subtitle */}
          <div className="mt-2 flex flex-col items-center text-center">
            <p
              id={titleId}
              className="font-oxanium text-[28px] font-bold leading-9 text-[#D4FF00]"
            >
              {title}
            </p>
            <p className="font-oxanium text-[20px] font-normal leading-9 text-white">
              Coming Soon
            </p>
          </div>

          {/* Phase callout */}
          <p className="mt-4 text-center font-oxanium text-[14px] font-semibold leading-[22px] text-[#D4FF00]">
            {phaseCallout}
          </p>

          {/* Description */}
          <p className="mt-4 max-w-[342px] text-center font-oxanium text-[14px] font-normal leading-[22px] text-white">
            {description}
          </p>

          {/* Email capture + Notify Me */}
          <form
            className="mt-[34px] w-full"
            onSubmit={(e) => {
              e.preventDefault();
              onNotify?.(email.trim());
            }}
          >
            <div className="flex h-12 items-center justify-between rounded-[8px] border-[0.502px] border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] px-3.5">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email for early access"
                className="h-full w-full bg-transparent font-oxanium text-[16px] font-normal leading-[22px] text-white placeholder:text-[#9FBAD4] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Submit email for early access"
                className="relative ml-2 flex size-6 shrink-0 items-center justify-center before:absolute before:-inset-y-3 before:-left-2 before:-right-3.5 before:content-['']"
              >
                <img src={paperPlaneIcon} alt="" aria-hidden="true" className="block size-6" />
              </button>
            </div>

            {/* Notify Me — rendered in the design's disabled/grey state */}
            <div className="mt-12 w-full px-[9px]">
              <button
                type="submit"
                className="h-[54px] w-full rounded-[10px] bg-[#4F545F] font-oxanium text-[16px] font-bold leading-6 text-[#0B151F] transition hover:brightness-110 active:scale-[0.99]"
              >
                Notify Me
              </button>
            </div>
          </form>

          {/* Maybe Later */}
          <button
            type="button"
            onClick={onClose}
            className="mt-6 font-oxanium text-[16px] font-normal leading-6 text-[#9FBAD4] underline decoration-solid underline-offset-[3px]"
          >
            Maybe Later
          </button>
        </div>
      </div>
    </div>
  );
};

export default ComingSoonSheet;
