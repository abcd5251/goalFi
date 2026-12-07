import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";

interface WithdrawalQueueCardProps {
  amount: string;
  releaseAt: string | null;
  status?: "PENDING" | "RELEASING";
  cancelling?: boolean;
  onCancel?: () => void;
  onInfo?: () => void;
}

function formatQueueCountdown(msRemaining: number): string {
  const totalMinutes = Math.floor(msRemaining / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  const seconds = Math.floor((msRemaining % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

const HandWithdrawIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" className="size-5 shrink-0">
    <path
      d="M18.125 15.5195V18.75C18.125 18.9158 18.0592 19.0747 17.9419 19.1919C17.8247 19.3092 17.6658 19.375 17.5 19.375C17.3342 19.375 17.1753 19.3092 17.0581 19.1919C16.9408 19.0747 16.875 18.9158 16.875 18.75V15.5195C16.8721 14.7173 16.7041 13.9243 16.3816 13.1898C16.059 12.4552 15.5887 11.795 15 11.25V15.8086C14.9999 15.9431 14.9564 16.074 14.876 16.1818C14.7955 16.2896 14.6825 16.3686 14.5536 16.407C14.4247 16.4454 14.2868 16.4413 14.1605 16.3951C14.0342 16.3489 13.9261 16.2633 13.8523 16.1508L13.018 14.8766C13.0117 14.8672 13.0055 14.857 13 14.8469C12.8774 14.6305 12.6739 14.4716 12.4342 14.4052C12.1945 14.3388 11.9383 14.3704 11.7219 14.493C11.5055 14.6155 11.3466 14.819 11.2802 15.0587C11.2138 15.2984 11.2454 15.5547 11.368 15.7711L13.0969 18.4109C13.1876 18.5497 13.2196 18.7187 13.1856 18.881C13.1517 19.0433 13.0547 19.1854 12.916 19.2762C12.7773 19.3669 12.6082 19.3989 12.4459 19.3649C12.2837 19.331 12.1415 19.234 12.0508 19.0953L10.3117 16.4391L10.293 16.4094C10.0238 15.948 9.93266 15.4041 10.0368 14.8803C10.141 14.3564 10.4332 13.8887 10.8585 13.5655C11.2837 13.2422 11.8125 13.0857 12.3451 13.1254C12.8778 13.1652 13.3775 13.3985 13.75 13.7812V5H12.5C12.3342 5 12.1753 4.93415 12.0581 4.81694C11.9408 4.69973 11.875 4.54076 11.875 4.375C11.875 4.20924 11.9408 4.05027 12.0581 3.93306C12.1753 3.81585 12.3342 3.75 12.5 3.75H13.75C14.0815 3.75 14.3995 3.8817 14.6339 4.11612C14.8683 4.35054 15 4.66848 15 5V9.65781C15.9593 10.3061 16.7455 11.179 17.2902 12.2007C17.8349 13.2224 18.1215 14.3617 18.125 15.5195ZM6.875 4.375C6.875 4.20924 6.80915 4.05027 6.69194 3.93306C6.57473 3.81585 6.41576 3.75 6.25 3.75H5C4.66848 3.75 4.35054 3.8817 4.11612 4.11612C3.8817 4.35054 3.75 4.66848 3.75 5V15.625C3.75 15.7908 3.81585 15.9497 3.93306 16.0669C4.05027 16.1842 4.20924 16.25 4.375 16.25C4.54076 16.25 4.69973 16.1842 4.81694 16.0669C4.93415 15.9497 5 15.7908 5 15.625V5H6.25C6.41576 5 6.57473 4.93415 6.69194 4.81694C6.80915 4.69973 6.875 4.54076 6.875 4.375ZM12.3172 7.68281C12.2591 7.6247 12.1902 7.5786 12.1143 7.54715C12.0385 7.5157 11.9571 7.49951 11.875 7.49951C11.7929 7.49951 11.7115 7.5157 11.6357 7.54715C11.5598 7.5786 11.4909 7.6247 11.4328 7.68281L10 9.11641V1.25C10 1.08424 9.93415 0.925268 9.81694 0.808058C9.69973 0.690848 9.54076 0.625 9.375 0.625C9.20924 0.625 9.05027 0.690848 8.93306 0.808058C8.81585 0.925268 8.75 1.08424 8.75 1.25V9.11641L7.31719 7.68281C7.19991 7.56554 7.04085 7.49965 6.875 7.49965C6.70915 7.49965 6.55009 7.56554 6.43281 7.68281C6.31554 7.80009 6.24965 7.95915 6.24965 8.125C6.24965 8.29085 6.31554 8.44991 6.43281 8.56719L8.93281 11.0672C8.99086 11.1253 9.05979 11.1714 9.13566 11.2028C9.21154 11.2343 9.29287 11.2505 9.375 11.2505C9.45713 11.2505 9.53846 11.2343 9.61434 11.2028C9.69021 11.1714 9.75914 11.1253 9.81719 11.0672L12.3172 8.56719C12.3753 8.50914 12.4214 8.44021 12.4529 8.36434C12.4843 8.28846 12.5005 8.20713 12.5005 8.125C12.5005 8.04286 12.4843 7.96154 12.4529 7.88566C12.4214 7.80979 12.3753 7.74086 12.3172 7.68281Z"
      fill="#00E676"
    />
  </svg>
);

const InfoIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" className="size-4">
    <path
      d="M8.875 11C8.875 11.0995 8.83549 11.1948 8.76517 11.2652C8.69484 11.3355 8.59946 11.375 8.5 11.375C8.26794 11.375 8.04538 11.2828 7.88128 11.1187C7.71719 10.9546 7.625 10.7321 7.625 10.5V8C7.625 7.96685 7.61183 7.93505 7.58839 7.91161C7.56495 7.88817 7.53315 7.875 7.5 7.875C7.40054 7.875 7.30516 7.83549 7.23484 7.76516C7.16451 7.69484 7.125 7.59946 7.125 7.5C7.125 7.40054 7.16451 7.30516 7.23484 7.23484C7.30516 7.16451 7.40054 7.125 7.5 7.125C7.73206 7.125 7.95462 7.21719 8.11872 7.38128C8.28281 7.54538 8.375 7.76794 8.375 8V10.5C8.375 10.5332 8.38817 10.5649 8.41161 10.5884C8.43505 10.6118 8.46685 10.625 8.5 10.625C8.59946 10.625 8.69484 10.6645 8.76517 10.7348C8.83549 10.8052 8.875 10.9005 8.875 11ZM7.75 5.875C7.87361 5.875 7.99445 5.83834 8.09723 5.76967C8.20001 5.70099 8.28012 5.60338 8.32743 5.48918C8.37473 5.37497 8.38711 5.24931 8.36299 5.12807C8.33887 5.00683 8.27935 4.89547 8.19194 4.80806C8.10453 4.72065 7.99317 4.66112 7.87193 4.63701C7.75069 4.61289 7.62503 4.62527 7.51082 4.67258C7.39662 4.71988 7.29901 4.79999 7.23033 4.90277C7.16166 5.00555 7.125 5.12639 7.125 5.25C7.125 5.41576 7.19085 5.57473 7.30806 5.69194C7.42527 5.80915 7.58424 5.875 7.75 5.875ZM14.375 8C14.375 9.26086 14.0011 10.4934 13.3006 11.5418C12.6001 12.5901 11.6045 13.4072 10.4396 13.8897C9.27473 14.3722 7.99293 14.4985 6.7563 14.2525C5.51967 14.0065 4.38375 13.3994 3.49219 12.5078C2.60063 11.6162 1.99347 10.4803 1.74749 9.2437C1.50151 8.00707 1.62776 6.72527 2.11027 5.56039C2.59278 4.39551 3.40988 3.39988 4.45824 2.69938C5.5066 1.99889 6.73914 1.625 8 1.625C9.69015 1.62698 11.3105 2.29927 12.5056 3.49439C13.7007 4.6895 14.373 6.30985 14.375 8ZM13.625 8C13.625 6.88748 13.2951 5.79994 12.677 4.87492C12.0589 3.94989 11.1804 3.22892 10.1526 2.80318C9.12476 2.37743 7.99376 2.26604 6.90262 2.48308C5.81147 2.70012 4.80919 3.23585 4.02252 4.02252C3.23585 4.80919 2.70012 5.81147 2.48308 6.90262C2.26604 7.99376 2.37743 9.12476 2.80318 10.1526C3.22892 11.1804 3.94989 12.0589 4.87492 12.677C5.79994 13.2951 6.88748 13.625 8 13.625C9.49134 13.6233 10.9211 13.0302 11.9756 11.9756C13.0302 10.9211 13.6233 9.49134 13.625 8Z"
      fill="#00E676"
    />
  </svg>
);

export const WithdrawalQueueCard = ({
  amount,
  releaseAt,
  status = "PENDING",
  cancelling = false,
  onCancel,
  onInfo,
}: WithdrawalQueueCardProps) => {
  const [msRemaining, setMsRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!releaseAt) {
      setMsRemaining(null);
      return;
    }
    const releaseAtMs = new Date(releaseAt).getTime();
    if (!Number.isFinite(releaseAtMs)) {
      setMsRemaining(null);
      return;
    }
    const tick = () => setMsRemaining(Math.max(0, releaseAtMs - Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [releaseAt]);

  const isReleasing = status === "RELEASING" || msRemaining === 0;

  return (
    <div className="bg-[rgba(0,230,118,0.1)] rounded-[8px] px-3 py-1.5 flex flex-col gap-1 w-full">
      <div className="flex items-start justify-between w-full">
        <div className="flex gap-1.5 items-center">
          <HandWithdrawIcon />
          <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            Withdrawal in queue
          </p>
        </div>
        <button
          type="button"
          onClick={onInfo}
          aria-label="About zero-fee withdrawals"
          className="mt-0.5 hover:opacity-70 transition-opacity"
        >
          <InfoIcon />
        </button>
      </div>
      <div className="flex items-end justify-between px-0.5 w-full">
        <div className="flex flex-col">
          <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] leading-[16px] text-[#D4FF00]">
            {isReleasing ? "Zero Fee · Releasing" : "Zero Fee · Pending"}
          </p>
          <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            {isReleasing ? (
              "Releasing to your wallet…"
            ) : (
              <>
                Automatic release in{" "}
                <span className="text-[#F1F9FF]">
                  {msRemaining !== null ? formatQueueCountdown(msRemaining) : "--"}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex gap-1.5 items-center">
          <p className="font-oxanium text-[16px] font-semibold leading-[24px] text-[#D4FF00]">
            {amount}
          </p>
          <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#D4FF00]">
            gUSDC
          </p>
          {onCancel && !isReleasing && (
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              aria-label="Cancel queued withdrawal"
              className="relative before:absolute before:-inset-x-[9px] before:-top-[18px] before:bottom-0 before:content-[''] size-[26px] rounded-[4px] border-[0.5px] border-[#EA1955] bg-[rgba(234,25,85,0.1)] flex items-center justify-center hover:bg-[rgba(234,25,85,0.2)] active:scale-[0.95] transition-all shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {cancelling ? (
                <Loader2 className="size-[13px] text-[#EA1955] animate-spin" />
              ) : (
                <Trash2 className="size-[13px] text-[#EA1955]" />
              )}
            </button>
          )}
        </div>
      </div>
      <p className="px-0.5 font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
        {isReleasing
          ? "Your withdrawal is being processed automatically. Funds will appear in your wallet once complete."
          : "Funds are sent to your wallet automatically after 24 hours. No claim needed."}
      </p>
    </div>
  );
};
