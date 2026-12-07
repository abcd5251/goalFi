import { useState, useEffect, useRef } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { isAddress } from "viem";
import { X, AlertTriangle, Loader2, CheckCircle2 } from "lucide-react";
import { useWithdrawUsdc } from "@/hooks/useVaultWrites";
import { floorToCents } from "@/lib/lpNav";

interface WithdrawUsdcSheetProps {
  onClose: () => void;
  available: number;
  onConfirm?: (amount: number, address: string) => void;
}

export const WithdrawUsdcSheet = ({
  onClose,
  available,
  onConfirm,
}: WithdrawUsdcSheetProps) => {
  // Mounted only while the sheet should be visible, so the lock is unconditional.
  useScrollLock(true);

  const [amount, setAmount] = useState("");
  const [destAddress, setDestAddress] = useState("");
  const [txError, setTxError] = useState<string | null>(null);
  const numAmount = parseFloat(amount) || 0;
  const isValidAddress = isAddress(destAddress);
  const canSubmit = numAmount > 0 && isValidAddress;

  const { withdraw, isPending, error, receipt } = useWithdrawUsdc();

  // Synchronous double-tap guard: the handler awaits RPC reads before the wallet hook reports
  // `isPending`, so without this a second tap inside that window sends a second transaction.
  // Released only on failure, so the user can retry; success hands over to the receipt.
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  // What was actually sent: the fields could otherwise be edited while the receipt is pending.
  const submittedRef = useRef<{ amount: number; address: string } | null>(null);
  const releaseSubmit = () => {
    submittingRef.current = false;
    setSubmitting(false);
  };
  useEffect(() => {
    if (error || receipt.isError) releaseSubmit();
  }, [error, receipt.isError]);
  const busy = isPending || receipt.isLoading || submitting;

  // On tx success, notify parent exactly once, with the values that were sent. Keyed on the
  // receipt alone: a new `onConfirm` identity from a parent re-render must not notify again.
  useEffect(() => {
    if (receipt.isSuccess) {
      const sent = submittedRef.current ?? { amount: numAmount, address: destAddress };
      onConfirm?.(sent.amount, sent.address);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt.isSuccess]);

  const handleConfirm = async () => {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setTxError(null);
    submittedRef.current = { amount: numAmount, address: destAddress };
    try {
      await withdraw(amount, destAddress);
    } catch (err) {
      releaseSubmit();
      setTxError(err instanceof Error ? err.message : "Transaction failed");
    }
  };

  const displayError =
    txError || error?.message || (receipt.isError ? "Transaction reverted" : null);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-[430px] rounded-t-[14px] border-t-2 border-[#00E676] bg-[#071019] animate-slide-up overflow-y-auto touch-auto overscroll-contain"
        style={{ maxHeight: "90dvh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div className="flex flex-col gap-[2px]">
              <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
                Withdraw USDC
              </h2>
              <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
                USDC on Base Chain only
              </p>
            </div>
            <button
              onClick={onClose}
              className="relative flex size-7 items-center justify-center rounded-[14px] bg-[rgba(241,249,255,0.07)] before:absolute before:-inset-2 before:content-['']"
            >
              <X className="size-3.5 text-[#9FBAD4]" />
            </button>
          </div>

          {/* Divider */}
          <div className="my-4 h-px bg-[rgba(241,249,255,0.07)]" />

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
                    onChange={(e) => setAmount(e.target.value)}
                    disabled={busy}
                    placeholder="0.00"
                    className="amount-input ml-1 min-w-0 flex-1 bg-transparent font-oxanium text-[24px] font-bold leading-9 text-[#F1F9FF] outline-none placeholder:text-[#F1F9FF]/25"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#9FBAD4]">
                      USDC
                    </span>
                    <button
                      onClick={() => setAmount(floorToCents(available).toFixed(2))}
                      disabled={busy}
                      className="rounded bg-[rgba(0,230,118,0.1)] border border-[rgba(0,230,118,0.5)] px-2 py-1 font-oxanium text-[12px] font-semibold text-[#00E676]"
                    >
                      Max
                    </button>
                  </div>
                </div>
              </div>

              {/* Destination Address */}
              <div className="flex w-full flex-col gap-1.5">
                <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#4A5A78]">
                  Destination Address (Base network)
                </p>
                <div className="flex h-12 items-center rounded-lg border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-3 shadow-[0_0_12px_rgba(57,255,20,0.05)]">
                  <input
                    type="text"
                    value={destAddress}
                    onChange={(e) => setDestAddress(e.target.value)}
                    disabled={busy}
                    placeholder="0x..."
                    className="w-full bg-transparent font-oxanium text-[16px] font-normal leading-[22px] text-[#F1F9FF] outline-none placeholder:text-[#F1F9FF]/25"
                  />
                </div>
              </div>
            </div>

            {/* Warning */}
            <div className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#FF9500] bg-[#0B151F] px-3.5 py-3">
              <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
              <p className="font-oxanium text-[11px] font-normal leading-[17.6px]">
                <span className="text-[#FF9500]">
                  Only withdraw to a Base network wallet. Sending to wrong
                  network will result in{" "}
                </span>
                <span className="font-bold text-[#FF9500]">
                  permanent loss of funds.
                </span>
              </p>
            </div>

            {/* Invalid address hint */}
            {destAddress.length > 0 && !isValidAddress && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
                <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">
                  Enter a valid Base network address (0x…).
                </p>
              </div>
            )}

            {/* Error */}
            {displayError && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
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
                  Withdrawal submitted — USDC on its way.
                </p>
              </div>
            )}

            {/* Buttons */}
            <div className="flex w-full flex-col gap-3">
              <button
                onClick={handleConfirm}
                disabled={!canSubmit || busy}
                className={`h-[54px] w-full rounded-[10px] font-oxanium text-[16px] font-bold leading-6 transition flex items-center justify-center gap-2 ${
                  canSubmit && !busy
                    ? "bg-[#00E676] text-[#071019] shadow-[0_0_2px_rgba(0,230,118,0.6),0_0_4px_rgba(0,230,118,0.4)]"
                    : "bg-[#4F545F] text-[#0B151F] cursor-not-allowed"
                }`}
              >
                {busy ? (
                  <>
                    <Loader2 className="size-5 animate-spin" />
                    {receipt.isLoading ? "Confirming…" : "Submitting…"}
                  </>
                ) : (
                  "Confirm Withdrawal"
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
