import { useId, type ReactNode } from "react";
import { AlertTriangle, X } from "lucide-react";
import { formatBaseUnitsTruncated } from "@/lib/odds";
import { normalizeDecimalInput } from "@/lib/tokenAmount";

// The "Set Stake" sheet's shared pieces — Figma 3281:5394. The single-bet drawer and the
// parlay drawer differ only in what sits between the header and the stake field.

/** Typed so each preset narrows to a drawer's `setQuick` instead of widening to `string | number`. */
const QUICK_STAKES: Array<number | "max"> = [10, 50, 100, "max"];

export const StakeDivider = () => <div className="h-px w-full bg-[rgba(241,249,255,0.07)]" />;

export const StakeSheetFrame = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className="fixed inset-0 z-[60] flex items-end justify-center overscroll-contain touch-none" onClick={onClose}>
    <div className="absolute inset-0 bg-black/60" />
    <div
      className="relative max-h-[92dvh] w-full max-w-[430px] overflow-y-auto overscroll-contain rounded-t-[14px] border-t-2 border-[#00E676] bg-[#071019] touch-auto animate-slide-up"
      style={{ boxShadow: "0 -8px 40px rgba(57, 255, 20, 0.10)" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">{children}</div>
    </div>
  </div>
);

export const StakeSheetHeader = ({ onClose }: { onClose: () => void }) => (
  <div className="flex items-start justify-between">
    <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">Set Stake</p>
    <button
      onClick={onClose}
      aria-label="Close"
      className="relative flex h-7 items-center rounded-[14px] bg-[rgba(241,249,255,0.07)] px-[7px] before:absolute before:-inset-2 before:content-['']"
    >
      <X className="size-[14px] text-[#F1F9FF]" />
    </button>
  </div>
);

export const StakeAmountField = ({
  amount,
  onAmountChange,
  onMax,
  signedOut,
  balanceBaseUnits,
  insufficientBalance,
  balanceLoading = false,
  balanceReadFailed = false,
}: {
  amount: string;
  onAmountChange: (next: string) => void;
  onMax: () => void;
  signedOut: boolean;
  balanceBaseUnits: bigint;
  insufficientBalance: boolean;
  /** Signed in, but the on-chain balance has not answered yet: show a dash, not a number. */
  balanceLoading?: boolean;
  balanceReadFailed?: boolean;
}) => {
  const messageId = useId();
  const message = insufficientBalance
    ? balanceBaseUnits === 0n
      ? "Your USDC balance is $0.00. Deposit USDC to place a bet."
      : "Stake exceeds your available USDC balance. Enter a smaller amount or deposit USDC."
    : balanceLoading
      ? balanceReadFailed ? "Couldn’t check your USDC balance. Retrying…" : "Checking USDC balance…"
      : null;
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between">
        <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#9FBAD4]">
          Stake (USDC)
        </p>
        <p className="flex items-center gap-[6px] whitespace-nowrap">
          <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">Available:</span>
          <span className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
            {signedOut || balanceLoading ? "—" : `$${formatBaseUnitsTruncated(balanceBaseUnits)} USDC`}
          </span>
        </p>
      </div>

      <div
        className="mt-[6px] flex h-[60px] items-center rounded-[8px] px-3"
        style={{
          background: insufficientBalance ? "rgba(234,25,85,0.1)" : "rgba(0,230,118,0.1)",
          border: `0.5px solid ${insufficientBalance ? "#EA1955" : "rgba(0,230,118,0.5)"}`,
          boxShadow: insufficientBalance ? "none" : "0 0 12px rgba(57, 255, 20, 0.05)",
        }}
      >
        <span className="mr-1 font-oxanium text-[20px] font-normal leading-[36px] text-[#9FBAD4]">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(e) =>
            onAmountChange(
              normalizeDecimalInput(e.target.value).replace(/^(\d*\.?\d{0,2}).*$/, "$1"),
            )
          }
          aria-label="Stake (USDC)"
          aria-invalid={insufficientBalance || undefined}
          aria-describedby={message ? messageId : undefined}
          placeholder="50"
          className="w-0 min-w-0 flex-1 bg-transparent font-oxanium text-[24px] font-bold leading-[36px] text-[#F1F9FF] outline-none placeholder:text-[#F2F4F850]"
        />
        <div className="ml-2 flex shrink-0 items-center gap-[6px]">
          <span className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#9FBAD4]">
            USDC
          </span>
          <button
            onClick={onMax}
            className="relative flex h-[25px] items-center justify-center rounded-[4px] border-[0.5px] border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-3 font-oxanium text-[12px] font-semibold leading-[16px] text-[#00E676] before:absolute before:-inset-1 before:content-['']"
          >
            Max
          </button>
        </div>
      </div>
      {/* Same alert box as the LP Withdraw sheet, so a balance error looks and behaves the
          same wherever money leaves the wallet (design note, Nov 23). */}
      <div id={messageId} aria-live="polite">
        {message &&
          (insufficientBalance ? (
            <div role="alert" className="mt-[6px] flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
              <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">{message}</p>
            </div>
          ) : (
            <p className="mt-[6px] font-oxanium text-[12px] text-[#9FBAD4]">{message}</p>
          ))}
      </div>
    </div>
  );
};

export const QuickStakes = ({
  isActive,
  onPick,
}: {
  isActive: (value: number | "max") => boolean;
  onPick: (value: number | "max") => void;
}) => (
  <div className="grid grid-cols-4 gap-2">
    {QUICK_STAKES.map((v) => (
      <button
        key={v}
        onClick={() => onPick(v)}
        className={`h-9 rounded-[8px] border-[0.5px] font-oxanium text-[14px] font-semibold leading-[22px] transition ${
          isActive(v)
            ? "border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676]"
            : "border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
        }`}
      >
        {v === "max" ? "Max" : v}
      </button>
    ))}
  </div>
);

/** `null` renders an em dash — no stake yet, or a parlay not priced yet. */
export const PayoutProfitCard = ({ payout, profit }: { payout: bigint | null; profit: bigint | null }) => {
  const tone = (value: bigint | null) => (value !== null ? "text-[#00E676]" : "text-[#9FBAD4]");
  return (
    <div className="flex h-[73px] items-start justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-4 pt-3">
      <div className="flex flex-col gap-[2px]">
        <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">Potential Payout</p>
        <p className={`font-oxanium text-[20px] font-bold leading-[36px] ${tone(payout)}`}>
          {payout !== null ? `$${formatBaseUnitsTruncated(payout)}` : "—"}
        </p>
      </div>
      <div className="flex flex-col items-end gap-[2px]">
        <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">Est. net profit</p>
        <p className={`font-oxanium text-[20px] font-bold leading-[36px] ${tone(profit)}`}>
          {profit !== null ? `${profit < 0n ? "-" : ""}$${formatBaseUnitsTruncated(profit < 0n ? -profit : profit)}` : "—"}
        </p>
      </div>
    </div>
  );
};
