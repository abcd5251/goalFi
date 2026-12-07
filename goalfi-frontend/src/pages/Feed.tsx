import AiSmartParlayCard from "@/components/AiSmartParlayCard";
import { fallbackAttr, reportFallback } from "@/lib/fallback";
import { useState, useEffect, useRef, useCallback } from "react";
import { useAppStore } from "@/store/useAppStore";
import {
  Zap,
  Newspaper,
  Medal,
  PlayCircle,
  Share2,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import {
  getFeedData,
  getFeedHighlights,
  getFeedNews,
  getFeedTransfers,
  getSmartOverUnderPicks,
  getSmartPicks,
} from "@/lib/api";
import type { OverUnderPickCard, PickCardMatch, SmartParlayResponse, SmartPickCard } from "@/lib/api";
import type { Conviction } from "@/lib/matchValue";
import type { FeedItem } from "@/types/domain";
import { isSmartParlayLive, smartParlayBundleLegs, recommendationsToFeedItems } from "@/lib/smartParlay";
import { fetchLiveSmartParlay } from "@/lib/liveSmartParlay";
import { formatUtcToLocal, parseUtcTimestamp } from "@/lib/timeUtils";
import VideoPlayerModal from "@/components/VideoPlayerModal";
import { TransferMarketCard } from "@/components/feed/TransferMarketCard";
import { TransferDetailSheet } from "@/components/sheets/TransferDetailSheet";
import { coerceScaledOdds, formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import { PageHeader, PageSearchBar, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { FireIcon } from "@/components/icons/FireIcon";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";

const FeedHeader = ({
  searchOpen,
  onToggleSearch,
}: {
  searchOpen: boolean;
  onToggleSearch: () => void;
}) => (
  <PageHeader
    icon={<FireIcon className={`size-6 ${PAGE_HEADER_ICON_CLASS}`} />}
    title="Feed"
    searchOpen={searchOpen}
    searchLabel="Search the feed"
    onToggleSearch={onToggleSearch}
  />
);

/**
 * Free-text search over whatever the active filter loaded. Every card type
 * carries different fields, so the haystack is assembled per item rather than
 * from one canonical title.
 */
const feedItemMatchesQuery = (item: FeedItem, query: string) => {
  const haystack = [
    item.headline,
    item.caption,
    item.matchLabel,
    item.homeTeam,
    item.awayTeam,
    item.league,
    item.playerName,
    item.fromClub,
    item.toClub,
    item.selectionLabel,
    item.aiMarketLabel,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
};

// ─── FEED CARD TEMPLATES (Figma-aligned) ─────────────────────────────────────

// 1. Flash News
const FlashNewsCard = ({ item, formatTimestamp, priority = false, showTag = true }: { item: FeedItem; formatTimestamp: (ts?: string) => string; priority?: boolean; showTag?: boolean }) => {
  const card = (
    <div className="rounded-[10px] border border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] p-3">
    <div className="flex flex-col gap-2">
      {/* Header */}
      <div className="flex h-6 items-center justify-between">
        {showTag ? (
          <div className="flex h-6 items-center justify-center gap-[6px] rounded-[4px] bg-[rgba(241,249,255,0.07)] px-[6px] py-[2px]">
            <Newspaper className="h-4 w-4 text-goalfi-neon-green" strokeWidth={2} />
            <span className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] leading-[16px] text-[#F1F9FF]">
              Flash news
            </span>
          </div>
        ) : (
          <span />
        )}
        <span className="font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#9FBAD4]">
          {formatTimestamp(item.timestamp)}
        </span>
      </div>
      {/* Content */}
      <div className="flex items-start justify-between">
        <div className="flex flex-1 flex-col gap-2 pr-3">
          <h3 className="font-oxanium text-[16px] font-semibold leading-[24px] text-[#F1F9FF]">
            {item.headline}
          </h3>
          {item.matchLabel && (
            <p className="font-oxanium text-[12px] font-normal leading-[18px] text-goalfi-neon-green">
              Related match: {item.matchLabel} — View Analysis
            </p>
          )}
        </div>
        <div className="h-[78px] w-[78px] shrink-0 overflow-hidden rounded-[4px]">
          {item.thumbnail ? (
            <img
              src={item.thumbnail}
              alt=""
              width={78}
              height={78}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <MissingThumb kind="flash" id={item.id} />
          )}
        </div>
      </div>
    </div>
    </div>
  );

  return item.url ? (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="block">
      {card}
    </a>
  ) : card;
};

/** Neutral stand-in when the API sent no thumbnail: honest, not a stock photo of someone else's match. */
const MissingThumb = ({ kind, id }: { kind: string; id: string }) => {
  reportFallback(`feed-thumbnail-${kind}`, `item ${id} has no thumbnail`);
  return <div {...fallbackAttr(`feed-thumbnail-${kind}`)} className="h-full w-full bg-[rgba(241,249,255,0.07)]" aria-hidden />;
};

// 2. Highlights
const HighlightsCard = ({ item, formatTimestamp, onPlay, priority = false, showTag = true }: { item: FeedItem; formatTimestamp: (ts?: string) => string; onPlay: (item: FeedItem) => void; priority?: boolean; showTag?: boolean }) => (
  <div
    className="rounded-[10px] border border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] p-3 cursor-pointer active:scale-[0.98] transition-transform"
    onClick={() => onPlay(item)}
  >
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex h-6 items-center justify-between">
        {showTag ? (
          <div className="flex h-6 items-center justify-center gap-[6px] rounded-[4px] bg-[rgba(241,249,255,0.07)] px-[6px] py-[2px]">
            <Medal className="h-4 w-4 text-goalfi-lime" strokeWidth={2} />
            <span className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] leading-[16px] text-[#F1F9FF]">
              Highlights
            </span>
          </div>
        ) : (
          <span />
        )}
        <span className="font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#9FBAD4]">
          {formatTimestamp(item.timestamp)}
        </span>
      </div>
      {/* Content */}
      <div className="flex flex-col gap-[9px]">
        <div className="relative h-40 w-full overflow-hidden rounded-[4px]">
          {item.thumbnail ? (
            <img
              src={item.thumbnail}
              alt=""
              width={600}
              height={338}
              loading={priority ? "eager" : "lazy"}
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <MissingThumb kind="highlight" id={item.id} />
          )}
          {/* Duration badge */}
          {item.videoDuration && (
            <div className="absolute bottom-[10px] left-[10px] rounded-[6px] bg-[rgba(0,0,0,0.7)] px-[7px] py-[2px]">
              <span className="font-sans text-[10px] font-bold leading-[15px] text-white">
                {item.videoDuration}
              </span>
            </div>
          )}
          {/* Play button */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-black/40">
              <PlayCircle className="h-[30px] w-[30px] text-goalfi-neon-green" strokeWidth={1.5} />
            </div>
          </div>
        </div>
        <h3 className="font-oxanium text-[16px] font-semibold leading-[24px] text-white">
          {item.caption || item.headline}
        </h3>
      </div>
    </div>
  </div>
);

// 4. AI Smart Parlay
const AISmartParlayCard = ({ item, onRefresh }: { item: FeedItem; onRefresh: (next: FeedItem | null) => void }) => {
  const openParlayStakeDrawer = useAppStore((s) => s.openParlayStakeDrawer);
  const showToast = useAppStore((s) => s.showToast);
  const requestMatchDetail = useAppStore((s) => s.requestMatchDetail);
  const [buying, setBuying] = useState(false);
  const legs = item.parlayLegs ?? [];
  const totalOdds = item.aiOdds ?? item.parlayMultiplier ?? 0;

  // Past the earliest betting lock the signer refuses this ticket, so swap in the current
  // parlay (or drop the card) the moment it expires instead of showing yesterday's slate.
  useEffect(() => {
    const expiry = item.bettingClosesAt ? parseUtcTimestamp(item.bettingClosesAt) : null;
    const msLeft = expiry ? expiry.getTime() - Date.now() : 0;
    const refresh = () => fetchLiveSmartParlay().then(onRefresh, () => onRefresh(null));
    // setTimeout overflows past ~24.8 days; a card that far out is not one we can trust anyway.
    const timer = window.setTimeout(refresh, Math.min(Math.max(msLeft, 0), 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [item.id, item.bettingClosesAt, onRefresh]);

  // The bundle is a real parlay, so it goes through the parlay stake drawer leg by leg.
  // It used to open the single-bet drawer with the parlay's title as the "match", which
  // carried no match ID and failed at /sign-bet with "Missing match ID".
  const canBuy = smartParlayBundleLegs(item) !== null;

  // Legs and prices are refetched right before purchase: the card can be minutes or hours
  // old, and the signer checks each leg against the live quote and its betting lock.
  const handleBuy = async () => {
    if (buying) return;
    setBuying(true);
    try {
      const fresh = await fetchLiveSmartParlay();
      onRefresh(fresh);
      const freshLegs = fresh ? smartParlayBundleLegs(fresh) : null;
      if (!freshLegs) {
        showToast("This parlay is no longer available — check back for the next one.", { variant: "error" });
        return;
      }
      openParlayStakeDrawer(freshLegs);
    } catch {
      showToast("Couldn't refresh this parlay's prices — please try again.", { variant: "error" });
    } finally {
      setBuying(false);
    }
  };

  return (
    <AiSmartParlayCard
      legs={legs.map((leg) => ({ match: leg.match, pick: leg.pick, odds: leg.odds, matchId: leg.matchId }))}
      totalOdds={totalOdds}
      title={item.matchLabel || undefined}
      riskLevel={item.parlayRiskLevel}
      hitProbability={item.parlayHitProbability}
      onBuy={handleBuy}
      onOpenMatch={(matchId) => requestMatchDetail(matchId, "Market")}
      canBuy={canBuy}
      buying={buying}
    />
  );
};

// Shared visual pieces for the AI pick cards ──────────────────────────────────
const AI_CARD_GRADIENT = "linear-gradient(180deg, rgba(0,207,255,0.1) 0%, rgba(212,255,0,0.1) 100%)";
const AI_BUTTON_GRADIENT = "linear-gradient(90deg, rgba(0,207,255,0.1) 0%, rgba(143,255,74,0.1) 100%)";

const AIBadge = ({ label }: { label: string }) => (
  <div
    className="flex h-6 items-center justify-center gap-[6px] rounded-[4px] px-[6px] py-[2px]"
    style={{ background: AI_CARD_GRADIENT }}
  >
    <Sparkles className="h-4 w-4 text-goalfi-neon-blue" strokeWidth={2} />
    <span className="whitespace-nowrap bg-gradient-to-r from-[#00CFFF] to-[#D4FF00] bg-clip-text font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-transparent">
      {label}
    </span>
  </div>
);

const OneClickBetButton = ({ label, odds, onClick }: { label: string; odds: ScaledOdds; onClick: () => void }) => (
  <button
    onClick={onClick}
    className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] flex h-9 w-full items-center justify-center gap-[10px] rounded-[8px] border-[0.5px] border-goalfi-lime/50"
    style={{ background: AI_BUTTON_GRADIENT }}
  >
    <Zap className="h-5 w-5 text-goalfi-lime" strokeWidth={2} />
    <span className="font-oxanium text-[12px] font-bold leading-[18px] text-goalfi-lime">{label}</span>
    <span className="font-oxanium text-[12px] font-bold leading-[18px] text-goalfi-lime">@ {formatScaledOdds(odds)}</span>
  </button>
);

// Circular win-probability gauge (300° arc, gap at the bottom) ─────────────────
const GAUGE_SWEEP_DEG = 300;
const WinProbabilityGauge = ({ value }: { value: number }) => {
  const pct = Math.max(0, Math.min(100, value));
  const r = 40;
  const circumference = 2 * Math.PI * r;
  const trackLen = (GAUGE_SWEEP_DEG / 360) * circumference;
  const progressLen = (pct / 100) * trackLen;

  return (
    <div className="relative h-[92px] w-[92px]">
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <defs>
          <linearGradient id="ai-gauge-gradient" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#00CFFF" />
            <stop offset="100%" stopColor="#D4FF00" />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="rgba(241,249,255,0.15)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${trackLen} ${circumference}`}
          transform="rotate(120 50 50)"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="url(#ai-gauge-gradient)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${progressLen} ${circumference}`}
          transform="rotate(120 50 50)"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-oxanium text-[18px] font-bold leading-none text-goalfi-lime">
        {Math.round(pct)}%
      </span>
      <span className="absolute bottom-[2px] left-[4px] font-oxanium text-[9px] font-semibold text-goalfi-lime">00</span>
      <span className="absolute bottom-[2px] right-[2px] font-oxanium text-[9px] font-semibold text-goalfi-lime">100</span>
    </div>
  );
};

/**
 * How decisively the 5D rating separates the sides, as the card's headline claim. Replaces
 * the win-% gauge: the model publishes no probability on 1x2, and the number the gauge used
 * to show was an artefact of an uncalibrated mapping — roughly the same value on every
 * fixture, presented as a finding.
 */
const CONVICTION_LABELS: Record<Conviction, string> = {
  level: "Level",
  narrow: "Narrowly ahead",
  ahead: "Ahead",
  clear: "Clearly ahead",
};

// AI · 1x2 Smart Pick ─────────────────────────────────────────────────────────
const AISmartPickCard = ({ item }: { item: FeedItem }) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  const odds = item.aiOdds ?? 0;
  const matchLabel = item.matchLabel || `${item.homeTeam ?? ""} vs ${item.awayTeam ?? ""}`.trim();
  const team = item.aiTeam || item.homeTeam || "—";
  const market = item.selectionLabel || item.aiMarketLabel || "—";
  const kickoffTime = item.kickoffAt ? Math.floor(Date.parse(item.kickoffAt) / 1000) : undefined;
  const convictionLabel = item.conviction ? CONVICTION_LABELS[item.conviction] : null;
  const ratingGap = item.ratingGap;

  return (
    <div className="flex flex-col gap-3 rounded-[10px] border border-goalfi-neon-blue p-3" style={{ background: AI_CARD_GRADIENT }}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <AIBadge label="AI · 1x2" />
        <p className="min-w-0 truncate text-right font-oxanium text-[10px] font-semibold leading-[12px] tracking-[0.2px] text-[#F1F9FF]">
          {matchLabel}
        </p>
      </div>

      {/* Body: selection details + the rating that produced them */}
      <div
        className="flex items-center gap-[18px] rounded-[10px] border-[0.5px] border-goalfi-neon-blue p-3"
        style={{ background: AI_CARD_GRADIENT }}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[6px]">
          {[
            { label: "Team:", value: team },
            { label: "Market", value: market },
            { label: "Odds", value: formatScaledOdds(odds) },
          ].map((row) => (
            <div key={row.label} className="flex flex-col">
              <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-goalfi-lime">
                {row.label}
              </span>
              <span className="truncate font-oxanium text-[16px] font-semibold leading-[24px] text-goalfi-neon-green">
                {row.value}
              </span>
            </div>
          ))}
        </div>
        {convictionLabel && (
          <div className="flex w-[92px] shrink-0 flex-col items-center gap-[6px]">
            <span className="text-center font-oxanium text-[14px] font-bold leading-[18px] text-goalfi-lime">
              {convictionLabel}
            </span>
            {item.strengthScore && (
              <span className="font-oxanium text-[16px] font-bold leading-[20px] text-goalfi-neon-green">
                {item.strengthScore.home.toFixed(1)} : {item.strengthScore.away.toFixed(1)}
              </span>
            )}
            <span className="text-center font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
              {ratingGap != null ? `${ratingGap.toFixed(1)} pt rating gap` : "Rating gap"}
            </span>
          </div>
        )}
      </div>

      {/* Why this side — served ready to render, printed verbatim. */}
      {item.note && (
        <p className="text-center font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-goalfi-lime">
          {item.note}
        </p>
      )}

      <OneClickBetButton
        label="One-Click Bet"
        odds={odds}
        onClick={() => openDrawer(matchLabel, market, odds, item.matchId, kickoffTime)}
      />
    </div>
  );
};

// AI · Over/Under ─────────────────────────────────────────────────────────────
const AIOverUnderCard = ({ item }: { item: FeedItem }) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  const odds = item.aiOdds ?? 0;
  const confidence = Math.max(0, Math.min(100, item.confidence ?? item.aiConfidence ?? 0));
  const matchLabel = item.matchLabel || `${item.homeTeam ?? ""} vs ${item.awayTeam ?? ""}`.trim();
  const market = item.selectionLabel || item.aiMarketLabel || "—";
  const kickoffTime = item.kickoffAt ? Math.floor(Date.parse(item.kickoffAt) / 1000) : undefined;

  return (
    <div className="flex flex-col gap-3 rounded-[10px] border border-goalfi-neon-blue p-3" style={{ background: AI_CARD_GRADIENT }}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <AIBadge label="AI · Over/Under" />
        <p className="min-w-0 truncate text-right font-oxanium text-[10px] font-semibold leading-[12px] tracking-[0.2px] text-[#F1F9FF]">
          {matchLabel}
        </p>
      </div>

      {/* Body: selection details + confidence gauge */}
      <div
        className="flex items-center gap-[18px] rounded-[10px] border-[0.5px] border-goalfi-neon-blue p-3"
        style={{ background: AI_CARD_GRADIENT }}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[6px]">
          {[
            { label: "Style", value: item.styleLabel || "—" },
            { label: "Pick", value: market },
            { label: "Odds", value: formatScaledOdds(odds) },
          ].map((row) => (
            <div key={row.label} className="flex flex-col">
              <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-goalfi-lime">
                {row.label}
              </span>
              <span className="truncate font-oxanium text-[16px] font-semibold leading-[24px] text-goalfi-neon-green">
                {row.value}
              </span>
            </div>
          ))}
        </div>
        <div className="flex shrink-0 flex-col items-center gap-[11px]">
          <WinProbabilityGauge value={confidence} />
          <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            AI confidence
          </span>
        </div>
      </div>

      {/* Insight */}
      {item.insight && (
        <p className="text-center font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-goalfi-lime">
          {item.insight}
        </p>
      )}

      <OneClickBetButton
        label="One-Click Bet"
        odds={odds}
        onClick={() => openDrawer(matchLabel, market, odds, item.matchId, kickoffTime)}
      />
    </div>
  );
};

// Card types that reach paint. `ai-kickoff` is absent: `/picks/handicap` is withdrawn and
// always serves an empty list, so the AI handicap card has no data source.
const ALLOWED_FEED_TYPES: Partial<Record<FeedItem["type"], true>> = {
  flash: true,
  highlight: true,
  transfer: true,
  "ai-confidence": true,
  "ai-ou": true,
  "ai-combo": true,
};

type FeedFilter = "For You" | "News" | "Highlights" | "Transfers";
type FeedLoadStatus = "idle" | "loading" | "success" | "error";

const FILTERS: FeedFilter[] = ["For You", "News", "Highlights", "Transfers"];
const FILTER_LOADERS: Record<Exclude<FeedFilter, "For You">, () => Promise<FeedItem[]>> = {
  News: getFeedNews,
  Highlights: getFeedHighlights,
  Transfers: getFeedTransfers,
};

// Content card types interleaved throughout the feed, in round-robin order.
const CONTENT_FEED_ORDER = ["flash", "highlight", "transfer"] as const;
// AI Tactical Pick card types injected between content batches, in round-robin order.
const AI_FEED_ORDER = ["ai-confidence", "ai-ou", "ai-combo"] as const;

/**
 * Interleave content cards with AI Tactical Pick cards at a 3:1 ratio:
 * for every 3 content cards rendered (round-robin flash/highlight/transfer),
 * insert exactly 1 AI Tactical Pick (round-robin across AI pick types).
 */
const MAX_PER_TYPE = 5;
const interleaveFeedItems = (items: FeedItem[]): FeedItem[] => {
  const contentBuckets: Record<string, FeedItem[]> = {};
  const aiBuckets: Record<string, FeedItem[]> = {};
  for (const t of CONTENT_FEED_ORDER) contentBuckets[t] = [];
  for (const t of AI_FEED_ORDER) aiBuckets[t] = [];
  const rest: FeedItem[] = [];

  for (const item of items) {
    if (contentBuckets[item.type]) {
      if (contentBuckets[item.type].length < MAX_PER_TYPE) {
        contentBuckets[item.type].push(item);
      }
    } else if (aiBuckets[item.type]) {
      if (aiBuckets[item.type].length < MAX_PER_TYPE) {
        aiBuckets[item.type].push(item);
      }
    } else {
      rest.push(item);
    }
  }

  const roundRobin = (buckets: Record<string, FeedItem[]>, order: readonly string[]): FeedItem[] => {
    const out: FeedItem[] = [];
    let idx = 0;
    let anyLeft = true;
    while (anyLeft) {
      anyLeft = false;
      for (const t of order) {
        if (idx < buckets[t].length) {
          out.push(buckets[t][idx]);
          anyLeft = true;
        }
      }
      idx++;
    }
    return out;
  };

  const content = roundRobin(contentBuckets, CONTENT_FEED_ORDER);
  const ai = roundRobin(aiBuckets, AI_FEED_ORDER);

  // Cap AI cards at 1 per 3 content cards to keep the 3:1 ratio.
  const aiCapped = ai.slice(0, Math.ceil(content.length / 3));

  const result: FeedItem[] = [];
  let contentIdx = 0;
  let aiIdx = 0;

  while (contentIdx < content.length || aiIdx < aiCapped.length) {
    // Emit up to 3 content cards, then 1 AI Tactical Pick card.
    for (let i = 0; i < 3 && contentIdx < content.length; i++) {
      result.push(content[contentIdx++]);
    }
    if (aiIdx < aiCapped.length) {
      result.push(aiCapped[aiIdx++]);
    }
  }

  // Append any non-recognized items at the end.
  result.push(...rest);
  return result;
};

/** Fixture context shared by every `/picks/*` card. */
const toFeedPickMatch = (pick: PickCardMatch) => ({
  matchId: pick.matchId,
  matchLabel: `${pick.homeTeam} vs ${pick.awayTeam}`,
  homeTeam: pick.homeTeam,
  awayTeam: pick.awayTeam,
  homeLogo: pick.homeLogo,
  awayLogo: pick.awayLogo,
  league: pick.league,
  kickoffAt: pick.kickoffAt,
  bettingClosesAt: pick.bettingClosesAt,
});

const toFeedSmartPick = (pick: SmartPickCard, index: number): FeedItem => ({
  ...toFeedPickMatch(pick),
  id: `smart-pick-${pick.pick.pickId || pick.matchId}-${index}`,
  type: "ai-confidence",
  aiTeam: pick.pick.team ?? undefined,
  aiOdds: coerceScaledOdds(pick.pick.odds) ?? undefined,
  aiMarketLabel: pick.pick.selectionLabel,
  selectionLabel: pick.pick.selectionLabel,
  strengthScore: pick.pick.strengthScore,
  ratingGap: pick.pick.ratingGap,
  conviction: pick.pick.conviction,
  note: pick.pick.note,
});

const toFeedOverUnderPick = (pick: OverUnderPickCard, index: number): FeedItem => ({
  ...toFeedPickMatch(pick),
  id: `ou-pick-${pick.pick.pickId || pick.matchId}-${index}`,
  type: "ai-ou",
  aiOdds: coerceScaledOdds(pick.pick.odds) ?? undefined,
  aiMarketLabel: pick.pick.selectionLabel,
  selectionLabel: pick.pick.selectionLabel,
  confidence: pick.pick.confidence,
  line: pick.pick.line,
  styleLabel: pick.pick.styleLabel,
  goalTendencyScore: pick.pick.goalTendencyScore,
  heatIndex: pick.pick.heatIndex,
  winCondition: pick.pick.winCondition,
  insight: pick.pick.insight,
});

const Feed = () => {
  const [activeFilter, setActiveFilter] = useState<FeedFilter>("For You");
  const preferredTimezone = useAppStore((s) => s.preferredTimezone);

  const [feedItems, setFeedItems] = useState<Record<FeedFilter, FeedItem[]>>({
    "For You": [],
    News: [],
    Highlights: [],
    Transfers: [],
  });
  const [feedStatus, setFeedStatus] = useState<Record<FeedFilter, FeedLoadStatus>>({
    "For You": "idle",
    News: "idle",
    Highlights: "idle",
    Transfers: "idle",
  });
  /** Card id whose detail sheet is open; null when closed. Opaque `c_…` / `r_…`. */
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [videoPlayerOpen, setVideoPlayerOpen] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<FeedItem | null>(null);

  const handlePlayVideo = (item: FeedItem) => {
    if (item.videoUrl) {
      setSelectedVideo(item);
      setVideoPlayerOpen(true);
    }
  };

  const handleCloseVideoPlayer = () => {
    setVideoPlayerOpen(false);
    setSelectedVideo(null);
  };

  const formatFeedTimestamp = (timestamp?: string) => {
    if (!timestamp) return "2h ago";
    return parseUtcTimestamp(timestamp)
      ? formatUtcToLocal(timestamp, "MMM d, HH:mm", preferredTimezone)
      : timestamp;
  };

  // This effect writes feedStatus, so it cannot also depend on it: which filters have
  // already been requested lives in a ref, and a retry clears its entry + bumps the nonce.
  const requestedFiltersRef = useRef<Record<FeedFilter, boolean>>({
    "For You": false,
    News: false,
    Highlights: false,
    Transfers: false,
  });
  const [retryNonce, setRetryNonce] = useState(0);

  const retryActiveFilter = () => {
    requestedFiltersRef.current[activeFilter] = false;
    setFeedStatus((current) => ({ ...current, [activeFilter]: "idle" }));
    setRetryNonce((nonce) => nonce + 1);
  };

  useEffect(() => {
    if (requestedFiltersRef.current[activeFilter]) return;
    requestedFiltersRef.current[activeFilter] = true;

    setFeedStatus((current) => ({ ...current, [activeFilter]: "loading" }));

    if (activeFilter === "For You") {
      Promise.all([
        getFeedData(),
        Promise.allSettled([
          getSmartPicks(5),
          getSmartOverUnderPicks(5),
        ]),
      ])
        .then(([{ items, recommendations }, aiResults]) => {
          const [smartPicksResult, overUnderPicksResult] = aiResults;
          const aiItems: FeedItem[] = [
            ...(smartPicksResult.status === "fulfilled"
              ? smartPicksResult.value.picks.map(toFeedSmartPick)
              : []),
            ...(overUnderPicksResult.status === "fulfilled"
              ? overUnderPicksResult.value.picks.map(toFeedOverUnderPick)
              : []),
            ...recommendationsToFeedItems(recommendations),
          ];

          setFeedItems((current) => ({ ...current, "For You": interleaveFeedItems([...items, ...aiItems]) }));
          setFeedStatus((current) => ({ ...current, "For You": "success" }));
        })
        .catch((error) => {
          console.error(error);
          setFeedStatus((current) => ({ ...current, "For You": "error" }));
        });
      return;
    }

    FILTER_LOADERS[activeFilter]()
      .then((items) => {
        setFeedItems((current) => ({ ...current, [activeFilter]: items }));
        setFeedStatus((current) => ({ ...current, [activeFilter]: "success" }));
      })
      .catch((error) => {
        console.error(error);
        setFeedStatus((current) => ({ ...current, [activeFilter]: "error" }));
      });
  }, [activeFilter, retryNonce]);

  // Swap the AI smart parlay for a freshly fetched one, or drop it when none is buyable.
  const replaceSmartParlay = useCallback((next: FeedItem | null) => {
    setFeedItems((current) => {
      const items = current["For You"];
      const rest = items.filter((i) => i.type !== "ai-combo");
      if (!next) return rest.length === items.length ? current : { ...current, "For You": rest };
      const at = items.findIndex((i) => i.type === "ai-combo");
      if (at === -1) return current;
      if (items[at].id === next.id && items[at].aiOdds === next.aiOdds) return current;
      const updated = [...items];
      updated[at] = next;
      return { ...current, "For You": updated };
    });
  }, []);

  const swipe = useHorizontalSwipe({ items: FILTERS, active: activeFilter, onChange: setActiveFilter });

  const query = searchQuery.trim().toLowerCase();
  const visibleFeedItems = feedItems[activeFilter]
    .filter((item) => ALLOWED_FEED_TYPES[item.type] === true)
    .filter((item) => !query || feedItemMatchesQuery(item, query));
  const activeStatus = feedStatus[activeFilter];

  // Inside a filtered sub-category every card is already the same kind, so the
  // category pill is pure noise — the design drops it there (Figma 2254:6803).
  const showTag = activeFilter === "For You";

  const renderCard = (item: FeedItem, index: number) => {
    switch (item.type) {
      case "flash":    return <FlashNewsCard key={item.id} item={item} formatTimestamp={formatFeedTimestamp} priority={index === 0} showTag={showTag} />;
      case "highlight": return <HighlightsCard key={item.id} item={item} formatTimestamp={formatFeedTimestamp} onPlay={handlePlayVideo} priority={index === 0} showTag={showTag} />;
      case "transfer": return <TransferMarketCard key={item.id} item={item} onOpenDetail={setDetailCardId} showTag={showTag} />;
      case "ai-confidence": return <AISmartPickCard key={item.id} item={item} />;
      case "ai-ou": return <AIOverUnderCard key={item.id} item={item} />;
      case "ai-combo": return <AISmartParlayCard key={item.id} item={item} onRefresh={replaceSmartParlay} />;
      default:         return null;
    }
  };

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 bg-background">
        <FeedHeader
          searchOpen={searchOpen}
          onToggleSearch={() =>
            setSearchOpen((prev) => {
              if (prev) setSearchQuery("");
              return !prev;
            })
          }
        />
        {searchOpen && (
          <PageSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search news, matches or players..."
          />
        )}

        <div className="border-b border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.03)] px-4">
          {/* This rail is a horizontal scroll container, so it clips the pills' hit-slop
              ::before at its own edges. It is grown to 46px and pulled back with a matching
              negative bottom margin and offset, so the painted row and the space it occupies
              are identical to a 34px rail while the slop above the pills stays hit-testable.
              The slop goes up, into the opaque non-interactive header, rather than down over
              the feed cards that scroll under this bar. The 12px offset is a whole number of
              device pixels at every common DPR, so nothing is re-rasterized off-grid. */}
          <div className="hide-scrollbar relative -top-[12px] -mb-[12px] flex h-[46px] items-end overflow-x-auto overscroll-x-contain">
            {FILTERS.map((f) => {
              const active = activeFilter === f;
              return (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className="relative before:absolute before:inset-x-0 before:-top-[11px] before:bottom-0 before:content-[''] h-[34px] min-w-[90px] border-b border-transparent px-2"
                >
                  <span
                    className={`font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] ${
                      active ? "text-goalfi-neon-green" : "text-[#9FBAD4]"
                    }`}
                  >
                    {f}
                  </span>
                  {active && (
                    <span className="absolute bottom-0 left-0 h-[2px] w-full rounded-[2px] bg-goalfi-neon-green" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="px-4 pb-28 space-y-4 pt-4" {...swipe}>
        {activeStatus === "loading" && (
          <p className="py-10 text-center font-oxanium text-[12px] text-[#9FBAD4]">Loading feed…</p>
        )}
        {activeStatus === "error" && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="font-oxanium text-[12px] text-[#9FBAD4]">Unable to load this feed.</p>
            <button
              type="button"
              onClick={retryActiveFilter}
              className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
            >
              Try again
            </button>
          </div>
        )}
        {activeStatus === "success" && visibleFeedItems.length === 0 && (
          <p className="py-10 text-center font-oxanium text-[12px] text-[#9FBAD4]">
            {query ? `No results for "${searchQuery.trim()}".` : "No items available."}
          </p>
        )}
        {activeStatus === "success" && visibleFeedItems.map((item, index) => {
          const card = renderCard(item, index);
          return card ? <div key={item.id}>{card}</div> : null;
        })}
      </div>

      {detailCardId && (
        <TransferDetailSheet id={detailCardId} onClose={() => setDetailCardId(null)} />
      )}

      <VideoPlayerModal
        isOpen={videoPlayerOpen}
        onClose={handleCloseVideoPlayer}
        videoUrl={selectedVideo?.videoUrl || ""}
        embedUrl={selectedVideo?.embedUrl}
        title={selectedVideo?.caption || selectedVideo?.headline}
      />
    </div>
  );
};

export default Feed;
