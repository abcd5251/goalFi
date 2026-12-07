import { useState, useEffect, useCallback } from "react";
import { ChatCircle, Users, Clock, ChartLineUp, ChatDots } from "@phosphor-icons/react";
import { useAppStore } from "@/store/useAppStore";
import { getBuzzTopics } from "@/lib/api";
import { isEndpointUnavailable } from "@/lib/apiHttpError";
import type { BuzzTopic } from "@/types/domain";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PageHeader, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import { BuzzComingSoonSheet } from "@/components/sheets/BuzzComingSoonSheet";

const BuzzHeader = () => (
  <PageHeader
    icon={<ChatCircle size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />}
    title="Buzz"
    titleAdornment={
      <span
        className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold leading-none"
        style={{
          background: "rgba(0, 230, 118, 0.15)",
          color: "#00E676",
          border: "0.5px solid rgba(0, 230, 118, 0.3)",
        }}
      >
        BETA
      </span>
    }
  />
);

const BUZZ_FILTERS = ["Trending", "New", "Ending Soon"] as const;

const BuzzFilterTabs = ({ active, onChange }: { active: string; onChange: (f: string) => void }) => {
  const filters = BUZZ_FILTERS;
  return (
    <div className="flex border-b border-white/5">
      {filters.map((f) => {
        const isActive = active === f;
        return (
          <button
            key={f}
            onClick={() => onChange(f)}
            className="relative before:absolute before:inset-x-0 before:-inset-y-px before:content-[''] flex-1 py-3 flex items-center justify-center"
          >
            <span
              className={`font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] transition-colors ${
                isActive ? "text-[#00E676]" : "text-[#9FBAD4]"
              }`}
            >
              {f}
            </span>
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#00E676] rounded-t-full shadow-[0_0_8px_rgba(0,230,118,0.4)]" />
            )}
          </button>
        );
      })}
    </div>
  );
};

const BuzzTopicCard = ({ topic }: { topic: BuzzTopic }) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  
  return (
    <div 
      className="rounded-[16px] border border-white/10 overflow-hidden transition-all active:scale-[0.99] relative group"
      style={{ 
        background: "linear-gradient(180deg, rgba(13, 22, 35, 0.9) 0%, rgba(6, 10, 20, 1) 100%)",
        boxShadow: "0 4px 24px rgba(0, 0, 0, 0.4)"
      }}
    >
      {/* Subtle purple glow for 'Social' feel */}
      <div className="absolute -top-12 -right-12 w-32 h-32 bg-[#8B5CF6]/5 blur-[50px] rounded-full pointer-events-none group-hover:bg-[#8B5CF6]/10 transition-colors" />

      {/* KOL Header */}
      <div className="px-4 pt-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#1A2B3C] border border-white/10 flex items-center justify-center overflow-hidden">
            {topic.kolAvatar.length === 1 ? (
               <span className="font-oxanium font-bold text-[#F1F9FF] text-lg">{topic.kolAvatar}</span>
            ) : (
              <img
                src={topic.kolAvatar}
                alt={topic.kolName}
                width={40}
                height={40}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-oxanium font-bold text-[14px] text-[#F1F9FF] truncate">{topic.kolName}</span>
              <span className="w-1 h-1 rounded-full bg-[#9FBAD4]/30" />
              <span className="font-oxanium text-[11px] text-[#9FBAD4] truncate opacity-70">
                {topic.kolRole ?? "Analyst"}
              </span>
            </div>
            <div className="flex items-center gap-1">
               <ChartLineUp size={12} className="text-[#00E676]" />
               <span className="font-oxanium text-[10px] text-[#00E676] font-bold uppercase tracking-[0.5px]">
                 {topic.volLabel ?? "High Volume"}
               </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end">
           <span className="font-oxanium text-[10px] text-[#9FBAD4] uppercase tracking-[1px] opacity-60">Pool</span>
           <span className="font-oxanium text-[13px] font-black text-[#F1F9FF]">${topic.pool.toLocaleString()}</span>
        </div>
      </div>

      {/* Question */}
      <div className="px-4 py-4">
        <h3 className="font-sans text-[19px] font-bold leading-[26px] text-[#F1F9FF] tracking-tight">
          {topic.question}
        </h3>
      </div>

      {/* Prediction Buttons */}
      <div className="px-4 flex gap-3 mb-4">
        <button
          onClick={() => openDrawer("Buzz Market", `YES: ${topic.question}`, topic.yesPrice, topic.id)}
          className="flex-1 h-[54px] rounded-[14px] border border-[#00E676]/30 bg-[#00E676]/5 flex flex-col items-center justify-center transition-all hover:bg-[#00E676]/10 active:scale-[0.96]"
        >
          <span className="font-oxanium font-bold text-[11px] text-[#00E676] uppercase tracking-[1.5px] opacity-80">Yes</span>
          <span className="font-oxanium font-black text-[18px] text-[#F1F9FF] leading-none mt-1">${topic.yesPrice.toFixed(2)}</span>
        </button>
        <button
          onClick={() => openDrawer("Buzz Market", `NO: ${topic.question}`, topic.noPrice, topic.id)}
          className="flex-1 h-[54px] rounded-[14px] border border-[#FF4444]/30 bg-[#FF4444]/5 flex flex-col items-center justify-center transition-all hover:bg-[#FF4444]/10 active:scale-[0.96]"
        >
          <span className="font-oxanium font-bold text-[11px] text-[#FF4444] uppercase tracking-[1.5px] opacity-80">No</span>
          <span className="font-oxanium font-black text-[18px] text-[#F1F9FF] leading-none mt-1">${topic.noPrice.toFixed(2)}</span>
        </button>
      </div>

      {/* Stats Footer */}
      <div className="px-4 py-3 bg-white/5 border-t border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Users size={15} weight="fill" className="text-[#9FBAD4] opacity-50" />
            <span className="font-oxanium text-[11px] font-bold text-[#F1F9FF]">
              {topic.participants.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ChatDots size={15} weight="fill" className="text-[#9FBAD4] opacity-50" />
            <span className="font-oxanium text-[11px] font-bold text-[#F1F9FF]">
              {topic.commentCount}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock size={15} weight="bold" className="text-[#9FBAD4]" />
          <span className="font-oxanium text-[11px] font-bold text-[#9FBAD4] uppercase tracking-[0.5px]">
            Ends in {topic.endsIn}
          </span>
        </div>
      </div>
    </div>
  );
};

const Buzz = () => {
  const [activeFilter, setActiveFilter] = useState<string>("Trending");
  const [topics, setTopics] = useState<BuzzTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  /**
   * `/buzz/topics` 404s: the feature is unbuilt, not broken. Offering "Try again" on a route
   * that does not exist is a button that can only ever fail.
   */
  const [absent, setAbsent] = useState(false);
  // Buzz is a Phase 2 surface, so entering the section opens the announcement
  // sheet (Figma 2221:6593) — same cadence as Trade's Outrights sheet, which
  // opens every time that segment is entered rather than once per install.
  const [comingSoonOpen, setComingSoonOpen] = useState(true);
  const showToast = useAppStore((s) => s.showToast);

  const loadTopics = useCallback(() => {
    setLoading(true);
    setFailed(false);
    setAbsent(false);
    getBuzzTopics()
      .then((res) => setTopics(res.topics))
      .catch((error) => {
        if (isEndpointUnavailable(error)) {
          console.info("[Buzz] topics endpoint not available on this backend.");
          setAbsent(true);
          return;
        }
        console.error(error);
        setFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadTopics();
  }, [loadTopics]);

  const swipe = useHorizontalSwipe<string>({
    items: BUZZ_FILTERS,
    active: activeFilter,
    onChange: setActiveFilter,
  });

  return (
    <div className="min-h-screen relative pb-28">
      <div className="sticky top-0 z-20 bg-[#0b151f]">
        <BuzzHeader />
        <BuzzFilterTabs active={activeFilter} onChange={setActiveFilter} />
      </div>

      <div className="px-4 pt-4 relative z-0" {...swipe}>
        <ErrorBoundary
          resetKeys={[activeFilter]}
          fallbackTitle="Buzz topics unavailable"
          fallbackHint="The backend returned unexpected data for the buzz feed. Try again or check back later."
        >
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-[220px] rounded-[16px] animate-shimmer" style={{ background: "rgba(26,34,51,0.65)" }} />
              ))}
            </div>
          ) : absent ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="font-oxanium text-[12px] text-[#9FBAD4]">
                Buzz topics are not available yet.
              </p>
            </div>
          ) : failed ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="font-oxanium text-[12px] text-[#9FBAD4]">Unable to load buzz topics.</p>
              <button
                type="button"
                onClick={loadTopics}
                className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
              >
                Try again
              </button>
            </div>
          ) : topics.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center opacity-50">
              <ChatCircle size={48} className="text-[#9FBAD4] mb-4" />
              <p className="font-oxanium text-[16px] text-[#9FBAD4]">No active buzz topics found</p>
            </div>
          ) : (
            <div className="space-y-4">
              {topics.map((topic) => (
                <BuzzTopicCard key={topic.id} topic={topic} />
              ))}
            </div>
          )}
        </ErrorBoundary>

        {/* Early Access Highlight */}
        {!loading && topics.length > 0 && (
          <div className="mt-8 mb-4">
            <div className="rounded-[16px] bg-[#00E676]/5 border border-[#00E676]/20 p-5 relative overflow-hidden backdrop-blur-sm">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#00E676]/10 blur-[40px] rounded-full -mr-16 -mt-16" />
              <p className="text-[#00E676] text-[11px] font-black uppercase tracking-[2px] mb-2">Early Access Program</p>
              <p className="text-[#F1F9FF] text-[15px] font-bold leading-tight">
                Predict correctly to earn exclusive <span className="text-[#D4FF00]">$BUZZ</span> airdrops during Phase 1 deployment.
              </p>
              <div className="mt-4 flex items-center gap-2">
                 <span className="flex h-1.5 w-1.5 rounded-full bg-[#00E676] shadow-[0_0_8px_#00E676] animate-pulse" />
                 <span className="text-[10px] font-bold text-[#9FBAD4] uppercase tracking-wider">Deployment in progress</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {comingSoonOpen && (
        <BuzzComingSoonSheet
          onClose={() => setComingSoonOpen(false)}
          onNotify={(email) => {
            if (email.includes("@")) {
              showToast("You're on the early access list — we'll be in touch", { variant: "confirm" });
              setComingSoonOpen(false);
            } else {
              showToast("Enter your email to get notified", { variant: "info" });
            }
          }}
        />
      )}
    </div>
  );
};

export default Buzz;
