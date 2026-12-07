import { useAppStore } from "@/store/useAppStore";
import { useScrollLock } from "@/hooks/useScrollLock";
import { X } from "lucide-react";

const ComingSoonModal = () => {
  const { modalOpen, modalEmoji, modalTitle, modalSubtitle, closeModal, showToast } = useAppStore();
  useScrollLock(modalOpen);

  if (!modalOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center overscroll-contain touch-none" onClick={closeModal}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" />
      <div
        className="relative w-full max-w-[430px] overflow-hidden rounded-t-[24px] border-t border-white/10 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{ 
          background: "linear-gradient(180deg, #0A121D 0%, #060A14 100%)",
          boxShadow: "0 -10px 40px rgba(0,0,0,0.5)"
        }}
      >
        {/* Handle bar */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="h-1.5 w-12 rounded-full bg-white/20" />
        </div>

        <button
          onClick={closeModal}
          className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 hover:bg-white/10 transition-colors z-10 before:absolute before:-inset-1.5 before:content-['']"
        >
          <X className="w-4 h-4 text-muted-foreground" />
        </button>

        <div className="px-8 pt-10 pb-10 flex flex-col items-center text-center">
          <div className="relative mb-6">
            <div className="absolute inset-0 bg-[#00E676]/20 blur-2xl rounded-full" />
            <span className="relative text-7xl drop-shadow-lg">{modalEmoji}</span>
          </div>
          
          <h2 className="text-[24px] font-black text-[#F1F9FF] mb-3 font-oxanium tracking-tight">{modalTitle}</h2>
          <p className="text-[15px] text-[#9FBAD4] mb-10 leading-relaxed max-w-[320px]">
            {modalSubtitle}
          </p>
          
          <div className="w-full space-y-3">
            <button
              onClick={() => {
                showToast("🔔 You'll be notified when this launches!");
                closeModal();
              }}
              className="w-full rounded-xl bg-[#00E676] py-4 text-base font-bold text-[#071019] shadow-[0_0_20px_rgba(0,230,118,0.3)] hover:brightness-110 active:scale-[0.98] transition-all"
            >
              🔔 Notify Me
            </button>
            
            <button
              onClick={closeModal}
              className="w-full rounded-xl bg-white/5 py-4 text-base font-bold text-[#F1F9FF] border border-white/5 hover:bg-white/10 transition-all"
            >
              Back to Trade
            </button>
          </div>
          
          <p className="mt-8 text-[11px] font-medium uppercase tracking-[2px] text-[#9FBAD4]/40">
            GoalFi Early Access Program
          </p>
        </div>
      </div>
    </div>
  );
};

export default ComingSoonModal;
