import { useScrollLock } from "@/hooks/useScrollLock";
import { usePollUsdcBalance } from "@/hooks/useVaultReads";
import { X, Copy, AlertTriangle } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

interface DepositUsdcSheetProps {
  onClose: () => void;
  depositAddress: string;
  onCopy?: () => void;
}

export const DepositUsdcSheet = ({
  onClose,
  depositAddress,
  onCopy,
}: DepositUsdcSheetProps) => {
  // Mounted only while the sheet should be visible, so the lock is unconditional.
  useScrollLock(true);
  // Funds sent to this address land outside the app; watch for them while the sheet is up so the
  // balance is already correct when it closes and the player goes to stake.
  usePollUsdcBalance(depositAddress as `0x${string}`, true);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(depositAddress);
      onCopy?.();
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-[430px] rounded-t-[14px] border-t-2 border-[#00E676] bg-[#071019] animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div className="flex flex-col gap-[2px]">
              <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
                Deposit USDC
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
              {/* Deposit Address */}
              <div className="flex w-full flex-col gap-1.5">
                <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                  Your Deposit Address
                </p>
                <div className="flex items-center justify-between rounded-[10px] bg-[rgba(0,207,255,0.1)] p-3">
                  <p className="mr-3 break-all font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
                    {depositAddress}
                  </p>
                  <button
                    onClick={handleCopy}
                    className="flex size-8 shrink-0 items-center justify-center"
                  >
                    <Copy className="size-5 text-[#00CFFF]" />
                  </button>
                </div>
              </div>

              {/* QR Code */}
              <div className="flex items-center justify-center">
                <div className="rounded-[14px] bg-white p-3.5 shadow-[0_0_12px_rgba(57,255,20,0.15)]">
                  <QRCodeSVG
                    value={depositAddress}
                    size={160}
                    bgColor="#FFFFFF"
                    fgColor="#000000"
                    level="M"
                  />
                </div>
              </div>
            </div>

            {/* Warning */}
            <div className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#FF9500] bg-[#0B151F] px-3.5 py-3">
              <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#FF9500]">
                Only send USDC on the Base network. Sending any other token or
                using another network will result in permanent loss of funds.
              </p>
            </div>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="w-full rounded-[10px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] py-[15px] font-oxanium text-[16px] font-bold leading-6 text-[#00E676]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
