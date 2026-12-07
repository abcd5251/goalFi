import { useAppStore } from "@/store/useAppStore";
import { useScrollLock } from "@/hooks/useScrollLock";
import { X } from "lucide-react";
import { Gavel } from "lucide-react";
import { useParlayConfig } from "@/hooks/useParlayConfig";

const RulesModal = () => {
  const { rulesModalOpen, setRulesModalOpen } = useAppStore();
  useScrollLock(rulesModalOpen);
  const { postponeVoidAfterHours } = useParlayConfig();

  if (!rulesModalOpen) return null;

  const rules = [
    {
      title: "Match Settlement",
      description: "Bets are settled based on the official result at the end of regular time (including injury time, but excluding extra time/penalties unless specified)."
    },
    {
      title: "Odds Changes",
      description: "Odds are dynamic and may change up until the moment the bet is placed. If odds change during processing, you will be prompted to accept the new odds."
    },
    {
      // ADR-006 (risk-engine), decided by Kami 2026-09-25. The void-leg rule has to be
      // visible before a player places a parlay — see the note in ParlayStakeDrawer.
      title: "Parlays",
      description: `A parlay settles as lost as soon as any leg loses, even if its other matches have not been played yet. If a leg's match is cancelled, that leg is removed at once. If a match is postponed, suspended, interrupted or abandoned, we wait up to ${postponeVoidAfterHours} hours after its original kickoff for it to be completed: if it is, the leg counts as normal; if not, it is removed like a cancelled one. A removed leg is dropped and the parlay is paid on the remaining legs at the odds you got, so the payout can be lower than the one on your slip. This holds even if only one or two legs remain: the ticket is not voided or refunded early, it waits for the remaining matches and pays on whatever completes. If every leg is cancelled, your stake is refunded. A parlay's maximum payout is capped by a platform limit tied to the vault's size; it is fixed when your bet is accepted and does not change if a leg is dropped.`
    },
    {
      title: "Cancellations",
      description: `GoalFi reserves the right to cancel bets in case of obvious errors, match postponements longer than ${postponeVoidAfterHours} hours, or suspected fraudulent activity.`
    },
    {
      title: "Responsible Betting",
      description: "Wager only what you can afford to lose. If you feel you have a gambling problem, please seek professional help."
    }
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4 overscroll-contain touch-none" onClick={() => setRulesModalOpen(false)}>
      <div className="absolute inset-0 bg-[#060A14]/80 backdrop-blur-sm" />
      
      <div 
        className="relative w-full max-w-[380px] rounded-[24px] overflow-hidden animate-in fade-in zoom-in duration-200"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "linear-gradient(180deg, #101B29 0%, #060A14 100%)",
          border: "1px solid rgba(241, 249, 255, 0.1)",
          boxShadow: "0 20px 50px rgba(0,0,0,0.5)"
        }}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 flex items-center justify-between border-b border-white/5">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[rgba(0,230,118,0.1)] text-[#00E676]">
              <Gavel className="size-5" />
            </div>
            <h2 className="font-oxanium text-[20px] font-bold text-[#F1F9FF]">Betting Rules</h2>
          </div>
          <button 
            onClick={() => setRulesModalOpen(false)}
            className="relative flex size-8 items-center justify-center rounded-full bg-white/5 text-[#9FBAD4] hover:bg-white/10 transition-colors before:absolute before:-inset-1.5 before:content-['']"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-6 max-h-[60dvh] overflow-y-auto touch-auto overscroll-contain custom-scrollbar">
          <div className="space-y-6">
            {rules.map((rule, idx) => (
              <div key={idx} className="space-y-2">
                <h3 className="font-oxanium text-[14px] font-bold text-[#00E676] uppercase tracking-wider">
                  {rule.title}
                </h3>
                <p className="font-oxanium text-[13px] leading-[20px] text-[#9FBAD4]">
                  {rule.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="p-6">
          <button
            onClick={() => setRulesModalOpen(false)}
            className="w-full h-[54px] rounded-[14px] font-oxanium font-bold text-[16px] text-[#071019] transition-all active:scale-[0.98]"
            style={{
              background: "#00E676",
              boxShadow: "0 0 20px rgba(0, 230, 118, 0.3)"
            }}
          >
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
};

export default RulesModal;
