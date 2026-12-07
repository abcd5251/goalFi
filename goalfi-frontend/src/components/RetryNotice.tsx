import { AlertCircle, RefreshCw } from "lucide-react";

/**
 * The "this panel could not load, try again" block, shared by every dashboard card that has
 * one (UX-3).
 *
 * Four cards had grown their own copy of this markup — Token Incentive, Tier Position,
 * Dividend Records and Risk Exposure — and all four carried the same two defects, because
 * they were copied from each other rather than from a reviewed original:
 *
 *  - **The retry control was a 24px target.** `p-1` around a `size-4` icon, which is a little
 *    over half the 44px minimum. It is the only interactive element in the block, it appears
 *    precisely when the user is already frustrated, and on the $Goal tab two of them can be
 *    stacked a few pixels apart. The fix is a 44px `::after` overlay rather than a bigger
 *    button: the box's height was design-QA'd at its current size, and growing it to fit the
 *    target would push every card below it down on the one render where that is least welcome.
 *  - **The message was not announced.** A panel silently swapping its numbers for an amber
 *    box tells a sighted user plenty and a screen-reader user nothing, because no live region
 *    covered it.
 *
 * `role="alert"` is right here rather than `aria-live="polite"`: this replaces content the
 * user asked for with an explanation of why it is missing, so it should interrupt. The
 * matching *loading* states stay polite — see the callers.
 *
 * The icon keeps `aria-hidden`; the button carries the only accessible name, and `retryLabel`
 * is what it says, so it must name the panel ("Retry dividend records") rather than repeat
 * the verb. Two of these on one screen would otherwise be indistinguishable in a rotor.
 */
export function RetryNotice({
  message,
  retryLabel,
  onRetry,
  className = "",
}: {
  message: string;
  /** Accessible name for the retry button — names the panel, e.g. "Retry dividend records". */
  retryLabel: string;
  onRetry: () => void;
  /** Spacing the caller owns; the box's own padding and colour are fixed. */
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex items-center gap-2 rounded-lg border border-[rgba(255,149,0,0.35)] bg-[rgba(255,149,0,0.08)] px-2.5 py-2 ${className}`}
    >
      <AlertCircle className="size-4 shrink-0 text-[#FF9500]" aria-hidden="true" />
      <p className="flex-1 font-oxanium text-[10px] leading-[14px] text-[#FFB74D]">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        aria-label={retryLabel}
        className="relative shrink-0 rounded-md p-1 text-[#FFB74D] transition-colors after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFB74D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B151F]"
      >
        <RefreshCw className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export default RetryNotice;
