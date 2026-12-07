import { useState, useEffect, useRef } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { X, AlertTriangle, ArrowRight, Loader2, CheckCircle2 } from "lucide-react";
import { useVaultLPDeposit } from "@/hooks/useVaultWrites";
import { describeContractError } from "@/lib/contractErrors";
import { TierRewardNote } from "@/components/TierRewardNote";
import { floorToCents, formatNav } from "@/lib/lpNav";

interface AddLiquiditySheetProps {
  onClose: () => void;
  /** Whose Sub-Ledger A tier position to read for the reward note. */
  wallet?: `0x${string}`;
  available: number;
  /** Live share price. `null`/undefined when the vault API is unreachable. */
  nav?: number | null;
  /** The LP's weighted average entry NAV across their deposits. */
  entryNav?: number | null;
  /**
   * The NAV this deposit will actually mint at — the vault's own `convertToAssets`, never the
   * engine's `totalAssets / totalSupply`. See `useCurrentNav`.
   */
  currentNav?: number | null;
  pricingUnavailableReason?: string | null;
  onConfirm?: (amount: number) => void;
}

// Truncated, not rounded: 10.006 must give 10.00, because 10.01 is more than the wallet holds
// and the deposit then fails with "Insufficient USDC". USDC has 6 decimals, so the fixed-6
// string is exact and the cut is a plain slice.
const truncateToCents = (value: number): string => {
  const [whole, fraction = ""] = Math.max(value, 0).toFixed(6).split(".");
  return `${whole}.${fraction.slice(0, 2)}`;
};

export const AddLiquiditySheet = ({
  onClose,
  wallet,
  available,
  nav,
  entryNav,
  currentNav,
  pricingUnavailableReason,
  onConfirm,
}: AddLiquiditySheetProps) => {
  // Mounted only while the sheet should be visible, so the lock is unconditional.
  useScrollLock(true);

  const [amount, setAmount] = useState("");
  const [txError, setTxError] = useState<string | null>(null);
  const numAmount = parseFloat(amount) || 0;
  // No invented NAV: this used to default to 1.25, which quoted a mint amount the vault
  // would never honour. Without a live share price the preview shows "—".
  const hasNav = typeof nav === "number" && Number.isFinite(nav) && nav > 0;
  const mintedShares = hasNav && numAmount > 0 ? numAmount / nav : null;
  // Blocked up front, with the reason on screen — not left to fail after the tap. Below one cent
  // the summary rounds to "0.00" and the mint is dust, so there is nothing worth signing.
  const overBalance = numAmount > floorToCents(available) + 1e-9;
  const belowMinimum = numAmount > 0 && numAmount < 0.01;
  const inputError = available <= 0
    ? "Your USDC balance is $0.00. Add USDC to your wallet to deposit."
    : overBalance
      ? "Amount exceeds your available USDC balance."
      : belowMinimum
        ? "Too small to mint gUSDC. The minimum deposit is 0.01 USDC."
        : null;

  // Figma 690:2988 (empty) vs 690:3040 (filled): the summary captions are secondary
  // until there is an amount to summarise.
  const captionTone = numAmount > 0 ? "text-[#F1F9FF]" : "text-[#9FBAD4]";

  const { deposit, isPending, error, receipt, reset } = useVaultLPDeposit();

  // Synchronous double-tap guard: the handler awaits RPC reads before the wallet hook reports
  // `isPending`, so without this a second tap inside that window sends a second transaction.
  // Released only on failure, so the user can retry; success hands over to the receipt.
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const releaseSubmit = () => {
    submittingRef.current = false;
    setSubmitting(false);
  };
  useEffect(() => {
    if (error || receipt.isError) releaseSubmit();
  }, [error, receipt.isError]);
  const busy = isPending || receipt.isLoading || submitting;

  // On tx success, notify parent exactly once. Keyed on the receipt alone: a new `onConfirm`
  // identity from a parent re-render must not notify again, and the amount is frozen while busy.
  useEffect(() => {
    if (receipt.isSuccess) {
      onConfirm?.(numAmount);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.isSuccess]);

  const updateAmount = (next: string) => {
    if (busy || next === amount) return;
    setAmount(next);
    setTxError(null);
    if (error || receipt.isError) reset();
  };

  const handleConfirm = async () => {
    if (numAmount <= 0 || inputError || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setTxError(null);
    try {
      await deposit(amount);
    } catch (err: unknown) {
      releaseSubmit();
      setTxError(describeContractError(err, "Transaction failed"));
    }
  };

  const displayError =
    inputError || txError || (error ? describeContractError(error) : null) || (receipt.isError ? "Transaction reverted" : null);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-[430px] rounded-t-[14px] border-t-2 border-[#D4FF00] bg-[#071019] animate-slide-up overflow-y-auto touch-auto overscroll-contain"
        style={{ maxHeight: "90dvh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          {/* Header */}
          <div className="flex items-start justify-between">
            <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#D4FF00]">
              Add Liquidity
            </h2>
            <button
              onClick={onClose}
              className="relative flex size-7 items-center justify-center rounded-[14px] bg-[rgba(241,249,255,0.07)] before:absolute before:-inset-2 before:content-['']"
            >
              <X className="size-3.5 text-[#9FBAD4]" />
            </button>
          </div>

          {/* Divider */}
          <div className="mt-3 mb-4 h-px bg-[rgba(241,249,255,0.07)]" />

          {/* Content */}
          <div className="flex flex-col items-center gap-8">
            <div className="flex w-full flex-col items-center gap-4">
              {/* Amount Input */}
              <div className="flex w-full flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                    Amount (USDC)
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                      Available:
                    </span>
                    <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF]">
                      ${floorToCents(available).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC
                    </span>
                  </div>
                </div>
                <div className="flex h-[60px] items-center rounded-lg border border-[rgba(0,230,118,0.5)] bg-[rgba(241,249,255,0.07)] px-3 shadow-[0_0_12px_rgba(57,255,20,0.05)]">
                  <span className="font-oxanium text-[20px] font-normal leading-9 text-[#9FBAD4]">
                    $
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => updateAmount(e.target.value)}
                    disabled={busy}
                    aria-invalid={!!inputError}
                    placeholder="0.00"
                    className="amount-input ml-1 min-w-0 flex-1 bg-transparent font-oxanium text-[24px] font-bold leading-9 text-[#F1F9FF] outline-none placeholder:text-[#9FBAD4]"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#9FBAD4]">
                      USDC
                    </span>
                    <button
                      onClick={() => updateAmount(truncateToCents(available))}
                      disabled={busy}
                      className="rounded bg-[rgba(0,230,118,0.1)] border border-[rgba(0,230,118,0.5)] px-2 py-1 font-oxanium text-[12px] font-semibold text-[#00E676]"
                    >
                      Max
                    </button>
                  </div>
                </div>
              </div>

              {/* Deposit Summary */}
              <div className="flex w-full items-center justify-between rounded-lg bg-[rgba(241,249,255,0.07)] px-3 py-2">
                {/* You Deposit */}
                <div className="flex flex-col items-center justify-center px-1 text-center">
                  {/* Two elements, not a "\n" inside one: HTML collapses the newline, so the
                      caption ran on a single line and the tile lost the design's two-row
                      cap height. Same for the minted-shares caption below. */}
                  <p className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${captionTone}`}>
                    YOU
                  </p>
                  <p className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${captionTone}`}>
                    DEPOSIT
                  </p>
                  <p className="font-oxanium text-[20px] font-bold leading-9 text-[#00E676]">
                    {numAmount > 0 ? numAmount.toFixed(2) : "—"}
                  </p>
                  <p className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${captionTone}`}>
                    USDC
                  </p>
                </div>

                {/* Arrow + NAV */}
                <div className="flex flex-col items-center">
                  <ArrowRight className="size-6 text-[#D4FF00]" />
                  <div className="mt-0.5 w-[74px] rounded bg-[rgba(212,255,0,0.1)] px-1.5 py-[3px]">
                    <p className="text-center font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#D4FF00]">
                      NAV {hasNav ? formatNav(nav) : "—"}
                    </p>
                    <p className="text-center font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#D4FF00]">
                      USDC/gUSDC
                    </p>
                  </div>
                </div>

                {/* Expected Minted Shares */}
                <div className="flex flex-col items-center justify-center px-1 text-center">
                  <p className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${captionTone}`}>
                    EXPECTED
                  </p>
                  <p className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${captionTone}`}>
                    MINTED SHARES
                  </p>
                  <p className="font-oxanium text-[20px] font-bold leading-9 text-[#D4FF00]">
                    {mintedShares !== null && mintedShares > 0 ? mintedShares.toFixed(2) : "—"}
                  </p>
                  <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#D4FF00]">
                    gUSDC
                  </p>
                </div>
              </div>

              {/* Figma 2876:4162 — the pair sits on the same 78px card as the deposit summary
                  above, so the two NAVs read at the same weight as the numbers they qualify. */}
              <div className="grid w-full grid-cols-2 gap-4">
                <div className="flex h-[78px] flex-col items-center justify-center rounded-lg bg-[rgba(241,249,255,0.07)] px-3 py-2 text-center text-[#9FBAD4]">
                  <p className="font-oxanium text-[10px] font-normal uppercase leading-3 tracking-[0.2px]">Your weighted entry NAV</p>
                  <p className="font-oxanium text-[20px] font-bold leading-9">
                    {typeof entryNav === "number" && Number.isFinite(entryNav) ? `$${entryNav.toFixed(4)}` : "—"}
                  </p>
                </div>
                {/* Was "DAO management fee". There is no such fee: Kami confirmed on 2026-09-05
                    that it is not being built, and no endpoint ever backed it — the tile could
                    only ever have rendered "—" or an invented number. The mint price belongs
                    beside the weighted entry NAV: together they say whether this deposit mints
                    above or below where the LP already sits.

                    It is read from the vault's own `convertToAssets`, NOT from
                    `/vault/entry-nav.currentNav`. That field is `totalAssets / totalSupply`,
                    which counts player gCash and unclaimed winnings and read 2% above the
                    price the vault actually mints at — enough to flip this tile's whole claim,
                    since an LP at 1.02 would be told they are minting above when they are
                    minting below. See `useCurrentNav`. */}
                <div className="flex h-[78px] flex-col items-center justify-center rounded-lg bg-[rgba(241,249,255,0.07)] px-3 py-2 text-center text-[#9FBAD4]">
                  <p className="font-oxanium text-[10px] font-normal uppercase leading-3 tracking-[0.2px]">Current NAV</p>
                  <p className="font-oxanium text-[20px] font-bold leading-9">
                    {typeof currentNav === "number" && Number.isFinite(currentNav)
                      ? `$${currentNav.toFixed(4)}`
                      : "—"}
                  </p>
                </div>
              </div>

              {pricingUnavailableReason && (
                <p className="w-full font-oxanium text-[10px] leading-[14px] text-[#FFB74D]">
                  {pricingUnavailableReason}
                </p>
              )}
            </div>

            {/* Anti-free-rider notice (Figma 690:3031). The premium this describes is the
                same one the entry-NAV tile above puts a number on: shares mint at the live
                NAV, so a late depositor cannot buy in cheap ahead of an accrued gain. */}
            <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(255,149,0,0.1)] px-3.5 py-3">
              <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#FF9500]">
                New LPs pay a premium based on real-time NAV to prevent free-riding. Yield
                activates immediately.
              </p>
            </div>

            {/* Line ③'s first-deposit reward (§9.1.2). Renders nothing unless the programme is
                actually producing and the tier still has pool room — see TierRewardNote. */}
            <TierRewardNote wallet={wallet} tier="tier1" />

            {/* Error */}
            {displayError && (
              <div role="alert" className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
                <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">
                  {displayError}
                </p>
              </div>
            )}

            {/* Success */}
            {receipt.isSuccess && (
              <div className="flex w-full items-center gap-2.5 rounded-[10px] border border-[#00E676] bg-[rgba(0,230,118,0.08)] px-3.5 py-3">
                <CheckCircle2 className="size-[15px] shrink-0 text-[#00E676]" />
                <p className="font-oxanium text-[12px] font-semibold leading-[18px] text-[#00E676]">
                  Deposit confirmed — gUSDC minted!
                </p>
              </div>
            )}

            {/* Buttons */}
            <div className="flex w-full flex-col gap-3">
              <button
                onClick={handleConfirm}
                disabled={numAmount <= 0 || !!inputError || busy}
                className={`h-[54px] w-full rounded-[10px] font-oxanium text-[16px] font-bold leading-6 transition flex items-center justify-center gap-2 ${
                  numAmount > 0 && !inputError && !busy
                    ? "bg-[#00E676] text-[#071019]"
                    : "bg-[#4F545F] text-[#0B151F] cursor-not-allowed"
                }`}
              >
                {busy ? (
                  <>
                    <Loader2 className="size-5 animate-spin" />
                    {receipt.isLoading ? "Confirming…" : "Submitting…"}
                  </>
                ) : (
                  "Confirm & Mint gUSDC"
                )}
              </button>
              <button
                onClick={onClose}
                disabled={busy}
                className="w-full rounded-[10px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] py-[15px] font-oxanium text-[16px] font-bold leading-6 text-[#00E676] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
