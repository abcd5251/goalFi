import { CaretRight, Coins, Lock } from "@phosphor-icons/react";

/**
 * The $GOAL row on the Liquidity Provider tab, in its three designed states —
 * Figma 2494:11034 (locked), 2494:11043 (teaser) and 2494:11015 (balance card).
 *
 * All three are a **link to the $Goal tab**, never a buy CTA. The tab is where locking,
 * staking and trading actually happen; this row's whole job is to get the LP there and to
 * say what they would find. Nothing here quotes a price, opens a trade sheet or invites a
 * purchase, and the copy is deliberately "Manage Token & Staking" rather than "Buy".
 *
 * Which state renders is decided by holdings, because that is what changes the useful
 * thing to say:
 *
 *   • `balance === null` — no wallet, or the `balanceOf` read has not resolved. Neither
 *     "you hold none" nor "you hold some" is known, so the design's `feedback/disabled`
 *     treatment renders and the row is genuinely inert. A teaser here would be a guess,
 *     and the earlier version of this row made exactly that guess: it painted the full
 *     gradient invitation at signed-out, where tapping it led to a tab that could not
 *     answer anything about the visitor.
 *   • `heldTotal === 0` — connected and verifiably holding nothing. The gradient teaser
 *     is the right invitation, and 2.5x is the TOP of the multiplier scale
 *     (`boostMultiplier.ts` presents it as 1.0x → 2.5x), of which locking contributes up
 *     to 1.5x on top of Line ①.
 *   • `heldTotal > 0` — already a holder, so the invitation is spent. The card states the
 *     balance and the boost it is currently earning instead.
 *
 * `heldTotal` counts locked $GOAL as well as loose, so a wallet that has locked its whole
 * position still reads as a holder rather than being asked to start staking. The headline
 * figure stays the wallet balance, which is what "$GOAL Balance" means; the locked share
 * shows up in the boost beside it.
 */

const SHELL = "flex w-full items-center rounded-[8px] p-2 text-left";

/**
 * The token gradient at 10% — green to lime, the same fill as the $Goal tab's cards
 * (`TOKEN_GRADIENT_10`). It used to start from cyan, which is the AI-predictions gradient.
 */
const GRADIENT_BG = "bg-gradient-to-r from-[rgba(0,230,118,0.1)] to-[rgba(212,255,0,0.1)]";

const CaretChip = () => (
  <span className="flex h-7 shrink-0 items-center rounded-[4px] bg-[rgba(241,249,255,0.07)] px-1.5 py-1">
    <CaretRight className="size-4 text-[#9FBAD4]" />
  </span>
);

export function GoalBoostBanner({
  balance,
  lockedBalance,
  boost,
  boostUnavailableReason,
  masked,
  onOpenTokenTab,
}: {
  /** Loose $GOAL in the wallet, or null while unknown (signed out, or read in flight). */
  balance: number | null;
  /** $GOAL inside the veGOAL lock. Counted for the state, not for the headline figure. */
  lockedBalance?: number | null;
  /** The live multiplier, e.g. "1.80x", or null when the engine cannot price it. */
  boost?: string | null;
  /** Why the boost is blank — printed rather than swallowed, per the tab's convention. */
  boostUnavailableReason?: string | null;
  masked: boolean;
  onOpenTokenTab: () => void;
}) {
  const heldTotal = balance === null ? null : balance + (lockedBalance ?? 0);

  // ── 2494:11034 — nothing is known yet, so the row says nothing and does nothing.
  if (heldTotal === null) {
    return (
      <div
        className={`${SHELL} justify-between bg-[rgba(241,249,255,0.07)]`}
        aria-disabled="true"
        data-state="locked"
      >
        <span className="flex items-center gap-2">
          <Lock className="size-6 shrink-0 text-[#4F545F]" />
          <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#4F545F]">
            Stake $GOAL for 2.5x Yield Boost!
          </span>
        </span>
        <CaretChip />
      </div>
    );
  }

  // ── 2494:11043 — connected, holding none. The invitation, in full gradient.
  if (heldTotal === 0) {
    return (
      <button
        type="button"
        onClick={onOpenTokenTab}
        aria-label="Open the $Goal token tab to stake $GOAL"
        className={`${SHELL} justify-between ${GRADIENT_BG}`}
        data-state="teaser"
      >
        <span className="flex items-center gap-2">
          <Coins className="size-6 shrink-0 text-[#D4FF00]" />
          <span className="bg-gradient-to-r from-[#00E676] to-[#D4FF00] bg-clip-text font-oxanium text-[14px] font-semibold leading-[22px] text-transparent">
            Stake $GOAL for 2.5x Yield Boost!
          </span>
        </span>
        <CaretChip />
      </button>
    );
  }

  // ── 2494:11015 — already a holder. State the position, then link to where it is managed.
  return (
    <section
      className={`flex w-full flex-col justify-center gap-1.5 rounded-[8px] p-2 ${GRADIENT_BG}`}
      aria-label="$GOAL balance"
      data-state="balance"
    >
      <div className="flex items-center gap-1.5">
        <Coins className="size-6 shrink-0 text-[#D4FF00]" />
        <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
          $GOAL Balance
        </p>
      </div>

      <div className="flex items-center justify-between gap-4 pl-1.5">
        <span className="flex items-baseline gap-2">
          <span className="font-oxanium text-[24px] font-bold leading-9 text-[#F1F9FF]">
            {masked
              ? "••••"
              : (balance as number).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
          </span>
          <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
            $Goal
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
            Current Boost
          </span>
          {/* An unpriced boost is an em dash, not a 1.0x — see useBoostedYield. */}
          <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#00E676]">
            {boost ?? "—"}
          </span>
        </span>
      </div>

      <button
        type="button"
        onClick={onOpenTokenTab}
        className="flex h-7 w-full items-center justify-center gap-1.5 rounded-[4px] bg-[rgba(241,249,255,0.07)] px-1.5 py-1"
      >
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-white">
          Manage Token &amp; Staking
        </span>
        <CaretRight className="size-4 text-[#9FBAD4]" />
      </button>

      {boost === null && boostUnavailableReason && (
        <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
          {boostUnavailableReason}
        </p>
      )}
    </section>
  );
}

export default GoalBoostBanner;
