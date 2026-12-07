import { useAppStore } from "@/store/useAppStore";
import { useScrollLock } from "@/hooks/useScrollLock";
import { WifiOff, RefreshCw } from "lucide-react";

interface NetworkOfflineOverlayProps {
  onDismiss: () => void;
  phase: "signing" | "confirm";
}

const NetworkOfflineOverlay = ({
  onDismiss,
  phase,
}: NetworkOfflineOverlayProps) => {
  const { showToast } = useAppStore();
  // Mounted only while the overlay should be visible, so the lock is unconditional.
  useScrollLock(true);

  const handleRetry = () => {
    if (typeof navigator !== "undefined" && navigator.onLine) {
      showToast("Connection restored. You can now place your bet.", {
        variant: "confirm",
      });
      onDismiss();
    } else {
      showToast("Still offline. Please check your connection.", {
        variant: "warning",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-end overscroll-contain touch-none"
      style={{ background: "rgba(0,0,0,0.7)" }}
    >
      <div
        className="w-full max-w-[430px] rounded-t-[20px] overflow-hidden"
        style={{
          background:
            "linear-gradient(180deg, rgba(13,21,37,0.98) 0%, rgba(8,12,24,0.99) 100%)",
        }}
      >
        {/* Warning stripe */}
        <div
          className="h-[3px] w-full"
          style={{
            background: "linear-gradient(90deg, #FFA500, #EA1955)",
          }}
        />

        <div className="flex flex-col px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] items-center text-center">
          {/* Icon */}
          <div
            className="w-14 h-14 rounded-[14px] flex items-center justify-center mb-4"
            style={{
              background: "rgba(234,25,85,0.12)",
              border: "0.5px solid rgba(234,25,85,0.4)",
            }}
          >
            <WifiOff className="w-7 h-7 text-[#EA1955]" />
          </div>

          {/* Title */}
          <h2 className="font-oxanium font-bold text-[18px] text-[#F1F9FF] mb-2">
            Connection Lost
          </h2>

          {/* Subtitle */}
          <p className="font-oxanium font-normal text-[13px] text-[#9FBAD4] mb-6 leading-[20px] max-w-[320px]">
            {phase === "signing"
              ? "Your bet signing was interrupted. No transaction was sent to the blockchain. Please reconnect and try again."
              : "You appear to be offline. Please reconnect to continue placing bets."}
          </p>

          {/* Buttons */}
          <div className="flex flex-col gap-3 w-full">
            <button
              onClick={handleRetry}
              className="w-full h-[48px] rounded-[10px] font-oxanium font-bold text-[14px] text-[#0A0F1A] flex items-center justify-center gap-2"
              style={{
                background: "#00E676",
                boxShadow: "0 0 16px rgba(0,230,118,0.3)",
              }}
            >
              <RefreshCw className="w-4 h-4" />
              Check Connection
            </button>
            <button
              onClick={onDismiss}
              className="w-full h-[48px] rounded-[10px] font-oxanium font-semibold text-[14px] text-[#9FBAD4]"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "0.5px solid rgba(255,255,255,0.1)",
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NetworkOfflineOverlay;
