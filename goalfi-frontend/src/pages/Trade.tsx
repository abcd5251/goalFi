import { isBettingLocked } from "@/lib/matchTiming";
import { useState, useEffect, useCallback, useMemo, useRef, memo } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/react/shallow";
import { Trash2, Lock, PlusCircle, X } from "lucide-react";
import { CaretRightIcon, CaretUpIcon, ChartBarIcon, TrophyIcon, PaperPlaneTilt } from "@phosphor-icons/react";
import {
  formatKickoffTime,
  isMatchPast,
  isActuallyLive,
  isBettingClosed,
  getMatchStatusInfo,
} from "@/lib/timeUtils";
import { getOutrightMarkets, getBuzzTopics, type OutrightMarket } from "@/lib/api";
import { isEndpointUnavailable } from "@/lib/apiHttpError";
import { type BuzzTopic, type FeedItem, type Match } from "@/types/domain";
import { computeCombinedOdds, isSignableParlayLegCount } from "@/lib/parlayUtils";
import { applyQuoteOddsToCart } from "@/lib/parlayCartOdds";
import { useParlayQuote } from "@/hooks/useParlayQuote";
import { useSelectionStatuses } from "@/hooks/useSelectionStatuses";
import { MARKET_SUSPENDED_TEXT, selectionStatusInput } from "@/lib/selectionStatus";
import { useParlayConfig } from "@/hooks/useParlayConfig";
import { useParlayLegCounts } from "@/hooks/useParlayLegCounts";
import { useTradeMatches } from "@/hooks/useTradeMatches";
import ErrorBoundary from "@/components/ErrorBoundary";
import type { MarketFilter } from "@/components/markets/marketTypes";
import { MarketSelector } from "@/components/markets/MarketSelector";
import { Market1X2 } from "@/components/markets/Market1X2";
import { MarketAsianHandicap } from "@/components/markets/MarketAsianHandicap";
import { MarketOverUnder } from "@/components/markets/MarketOverUnder";
import { MatchKickoffCountdown } from "@/components/markets/MatchKickoffCountdown";
import { MarketOddsButton } from "@/components/markets/MarketOddsButton";
import { formatScaledOdds, usdcFromNumber, type ScaledOdds } from "@/lib/odds";
import { PageHeader, PageSearchBar, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import { useActiveParlays } from "@/hooks/useActiveParlays";
import ActiveParlayCard from "@/components/ActiveParlayCard";
import ParlayLegRow from "@/components/ParlayLegRow";
import ActiveBetsHeader from "@/components/ActiveBetsHeader";
import { useMatchPositions } from "@/hooks/useMatchPositions";
import { EMPTY_POSITIONS, hasSingleInMarket, type MatchPositions } from "@/lib/matchPositions";

const TRADE_SEGMENTS = ["Singles", "Parlay", "Outrights"] as const;

const teamCode = (name?: string) => (name ?? "TBD").slice(0, 3).toUpperCase();

const tradeSurfaceStyle = {
  background: "rgba(255, 255, 255, 0.04)",
  borderColor: "rgba(255,255,255,0.10)",
} as const;

const TradeSurface = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`rounded-[14px] border ${className}`} style={tradeSurfaceStyle}>
    {children}
  </div>
);

const normalizeLeagueName = (league: string) => {
  const map: Record<string, string> = {
    EPL: "Premier League",
    UCL: "Premier League",
  };
  return map[league] ?? league;
};

const TeamCrest = ({ logo, name }: { logo?: string; name: string }) => (
  <span
    aria-hidden="true"
    className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-[4px] text-[14px] leading-none"
  >
    {logo ? (
      <img
        src={logo}
        alt={name}
        width={24}
        height={24}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-contain"
      />
    ) : (
      teamCode(name)
    )}
  </span>
);

// Same 🔥 the match list uses for HOT (design note, Nov 23). It marks only matches the API
// flags `isHot`; a mark on every card said nothing.
const HotMark = () => (
  <span role="img" aria-label="Hot odds" className="shrink-0 text-[16px] leading-none">
    🔥
  </span>
);

/**
 * A leg the cart dropped on its own because its match is about to kick off (betting closes
 * a minute before) — Figma 3361:9288. It stays until dismissed, so the player sees why the
 * leg is gone without having removed it themselves.
 */
const LegRemovedNotice = ({ matchLabel, onDismiss }: { matchLabel: string; onDismiss: () => void }) => (
  <div className="flex w-full items-center gap-[15px] rounded-[8px] bg-[rgba(241,249,255,0.07)] px-3 py-[6px]" role="status">
    <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
      <p className="truncate font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">{matchLabel}</p>
      <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#FF9500]">
        Leg removed: betting is closed for this match
      </p>
    </div>
    <button
      type="button"
      onClick={onDismiss}
      aria-label={`Dismiss: ${matchLabel} was removed`}
      className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]"
    >
      <X size={10} strokeWidth={2.5} aria-hidden />
    </button>
  </div>
);

/** "ACTIVE PARLAYS" / "BUILD A PARLAY": a collapsible section title (Figma 3279:5077). */
const ParlaySectionHeader = ({
  label,
  open,
  onToggle,
  className = "",
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  className?: string;
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={open}
    className={`flex h-[29px] w-full items-center justify-between ${className}`}
  >
    <span className="font-oxanium text-[12px] font-bold uppercase leading-[16px] tracking-[1.1px] text-[#F1F9FF]">
      {label}
    </span>
    <CaretUpIcon
      size={14}
      weight="bold"
      className={`text-[#00E676] transition-transform ${open ? "" : "rotate-180"}`}
      aria-hidden
    />
  </button>
);

const FigmaSegmentControl = ({
  segment,
  setSegment,
  parlayCount,
}: {
  segment: (typeof TRADE_SEGMENTS)[number];
  setSegment: (segment: (typeof TRADE_SEGMENTS)[number]) => void;
  parlayCount: number;
}) => {
  return (
    // The ::before slop goes downward only: the search bar sits directly above this control.
    <div className="mx-auto h-9 w-[calc(100%-32px)] max-w-[358px] rounded-[10px] bg-[rgba(241,249,255,0.07)] p-0">
      <div className="grid h-full grid-cols-3">
        {TRADE_SEGMENTS.map((s) => {
          const isActive = segment === s;
          const isParlayTab = s === "Parlay";

          return (
            <button
              key={s}
              onClick={() => setSegment(s)}
              className={`relative before:absolute before:inset-x-0 before:top-0 before:-bottom-[8px] before:content-[''] flex h-9 items-center justify-center gap-[5px] rounded-[8px] px-1 font-oxanium text-[14px] leading-[22px] transition-all ${
                isActive
                  ? "bg-[#00E676] font-semibold text-[#0b151f]"
                  : "font-normal text-[#9FBAD4]"
              }`}
            >
              <span>{s}</span>
              {isParlayTab && parlayCount > 0 && (
                <span
                  className={`flex size-4 items-center justify-center rounded-full font-oxanium text-[10px] leading-3 tracking-[0.2px] transition-colors ${
                    isActive
                      ? "bg-[#0b151f] text-[#F1F9FF]"
                      : "bg-[#9FBAD4] text-[#0b151f]"
                  }`}
                >
                  {parlayCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const TradeMatchCard = memo(({
  match,
  onPick,
  positions = EMPTY_POSITIONS,
  onOpenPositions,
  onOpenMatch,
}: {
  match: Match;
  onPick: (match: Match, label: string, odds: ScaledOdds, singleBlocked?: boolean) => void;
  positions?: MatchPositions;
  /** Opens this match's Market tab at My Positions (Figma 3374:3204). */
  onOpenPositions?: (matchId: string) => void;
  /** Opens this match's detail from the fixture row. */
  onOpenMatch?: (matchId: string) => void;
}) => {
  const [filter, setFilter] = useState<MarketFilter>("1X2");
  const preferredTimezone = useAppStore((s) => s.preferredTimezone);
  // Both walk the match's timing fields; the Singles list can hold ~100 of these cards,
  // so they only recompute when their inputs change rather than on every parent render.
  const status = useMemo(() => getMatchStatusInfo(match), [match]);
  const kickoffLabel = useMemo(() => formatKickoffTime(match, preferredTimezone), [match, preferredTimezone]);
  // The parent hands down a card-agnostic handler so its identity stays stable; the match
  // is bound here instead, which is what lets the memo() above actually bail out.
  // One single per market (Figma bet indicator): once this market holds a single, a second
  // single is refused. The odds stay visible, though: the same match may still go in a parlay
  // (confirmed rule), so a tap opens the stake sheet in parlay-only mode instead of hiding them.
  const marketTaken = hasSingleInMarket(positions, filter, { homeTeam: match.homeTeam, awayTeam: match.awayTeam });
  const handlePick = useCallback(
    (label: string, odds: ScaledOdds) => onPick(match, label, odds, marketTaken),
    [onPick, match, marketTaken],
  );
  // The matches API pauses (SUSPENDED) or ends (CLOSED) betting on its own, e.g. stale odds (#113).
  const marketPaused = !status.isClosed && (match.marketStatus === "SUSPENDED" || match.marketStatus === "CLOSED");
  const isClosed = status.isClosed || marketPaused;

  return (
    <div className="overflow-hidden rounded-[10px] border-[0.5px] border-[rgba(241,249,255,0.20)] bg-[#071019]">
      {onOpenPositions && (
        <ActiveBetsHeader
          singles={positions.singles.length}
          parlays={positions.parlays.length}
          onOpen={() => onOpenPositions(match.id)}
        />
      )}
      <div className="flex h-10 items-center justify-between bg-[#071019] pl-3 pr-2">
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
          {normalizeLeagueName(match.league)}
        </span>
        <div className="flex h-[26px] items-center justify-end gap-1 font-oxanium text-[12px] font-normal leading-[18px]">
          <span className="w-[66px] text-[#9FBAD4]">
            {status.isLive ? (
              status.badge
            ) : status.category === "scheduled" ? (
              <MatchKickoffCountdown source={match} className="text-[12px] font-normal leading-[18px]" />
            ) : (
              <span className={status.category === "cancelled" ? "text-[#EA1955]" : "text-[#9FBAD4]"}>
                {status.badge}
              </span>
            )}
          </span>
          <span className="w-[31px] text-[#F1F9FF]">{kickoffLabel}</span>
          {match.isHot && <HotMark />}
        </div>
      </div>

      {/* The fixture row reads as tappable, so it opens the match (design note, Oct 29). */}
      <button
        type="button"
        onClick={() => onOpenMatch?.(match.id)}
        disabled={!onOpenMatch}
        aria-label={`Open ${match.homeTeam} vs ${match.awayTeam}`}
        className="flex h-[41px] w-full items-start justify-center bg-[#071019] px-3 pt-2 text-left disabled:cursor-default"
      >
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <div className="flex h-6 min-w-0 flex-1 items-center">
            <TeamCrest logo={match.homelogo} name={match.homeTeam} />
            <span className="ml-1 min-w-0 truncate font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF]">
              {match.homeTeam}
            </span>
          </div>
          <span className="shrink-0 font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">vs</span>
          <div className="flex h-6 min-w-0 flex-1 items-center justify-end gap-1">
            <span className="min-w-0 truncate text-right font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF]">
              {match.awayTeam}
            </span>
            <TeamCrest logo={match.awayLogo} name={match.awayTeam} />
          </div>
        </div>
      </button>

      <div className="flex min-h-[145px] flex-col gap-[10px] bg-[#0b151f] px-3 pb-3 pt-1.5">
        <MarketSelector value={filter} onChange={setFilter} />

        {isClosed && (
          <div className="flex h-[30px] items-center justify-center rounded-[8px] border-[0.5px] border-[rgba(241,249,255,0.12)] bg-[rgba(241,249,255,0.04)]">
            <span className="font-oxanium text-[12px] text-[#9FBAD4]">
              {marketPaused
                ? match.marketStatus === "SUSPENDED" ? "Betting suspended – may reopen" : "Betting closed"
                : status.footer}
            </span>
          </div>
        )}

        {marketTaken && (
          <p className="text-center font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#FF9500]">
            You already have a bet on this market
          </p>
        )}

        {filter === "1X2" && (
          <Market1X2 match={match} disabled={isClosed} onPick={handlePick} />
        )}

        {filter === "Handicap" && (
          <MarketAsianHandicap match={match} disabled={isClosed} onPick={handlePick} />
        )}

        {filter === "Over/Under" && (
          <MarketOverUnder match={match} disabled={isClosed} onPick={handlePick} />
        )}
      </div>
    </div>
  );
});

const OutrightMarketCard = ({ market, onClick }: { market: OutrightMarket; onClick: () => void }) => {
  return (
    <div
      onClick={onClick}
      className="flex h-[93px] w-full cursor-pointer items-center gap-3 rounded-[14px] border border-[rgba(241,249,255,0.10)] bg-[rgba(241,249,255,0.04)] px-4 transition hover:bg-[rgba(241,249,255,0.08)]"
    >
      <div className="flex size-[48px] shrink-0 items-center justify-center rounded-[10px] bg-[rgba(241,249,255,0.07)] text-[24px]">
        {market.icon ?? "🏆"}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <h3 className="font-oxanium text-[16px] font-bold leading-[22px] text-[#F1F9FF]">{market.title}</h3>
        <p className="font-oxanium text-[12px] leading-[18px] text-[#00E676]">
          Leader: {market.leader ?? "TBD"}
        </p>
        <p className="font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">
          Prize Pool: ${market.pool}
        </p>
      </div>
      <Lock className="shrink-0 text-[#00E676]" size={20} />
    </div>
  );
};


const OutrightsComingSoonSheet = ({
  onDismiss,
}: {
  onDismiss: () => void;
}) => {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-md" onClick={onDismiss}>
      <div
        className="relative w-full max-w-[430px] rounded-t-[22px] border-t-[0.5px] border-[rgba(0,240,255,0.13)] animate-slide-up flex flex-col"
        style={{
          backgroundImage: "url('data:image/svg+xml;utf8,<svg viewBox=\"0 0 390 600\" xmlns=\"http://www.w3.org/2000/svg\" preserveAspectRatio=\"none\"><rect x=\"0\" y=\"0\" height=\"100%\" width=\"100%\" fill=\"url(%23grad)\" opacity=\"1\"/><defs><radialGradient id=\"grad\" gradientUnits=\"userSpaceOnUse\" cx=\"0\" cy=\"0\" r=\"10\" gradientTransform=\"matrix(9.573e-7 -55.371 117.04 0.0000037065 195 560.57)\"><stop stop-color=\"rgba(7,16,25,1)\" offset=\"0.60096\"/><stop stop-color=\"rgba(13,28,44,1)\" offset=\"0.80048\"/><stop stop-color=\"rgba(19,40,63,1)\" offset=\"1\"/></radialGradient></defs></svg>')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          height: "auto",
          maxHeight: "85vh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center px-5 pt-6 pb-12">
          {/* Drag handle */}
          <div className="mb-6 h-[4px] w-[36px] rounded-[2px] bg-[rgba(241,249,255,0.2)]" />

          {/* Trophy icon */}
          <div className="mb-4 size-[56px] flex items-center justify-center">
            <TrophyIcon size={48} weight="fill" className="text-[#D4FF00]" />
          </div>

          {/* Title */}
          <h2 className="mb-1 font-oxanium text-[28px] font-bold leading-[36px] text-[#D4FF00]">
            Outrights
          </h2>
          <p className="mb-6 font-oxanium text-[20px] font-normal leading-[36px] text-white">
            Coming Soon
          </p>

          {/* Description */}
          <p className="mb-6 text-center font-oxanium text-[14px] font-normal leading-[22px] text-white">
            Dynamic Points Racing Engine deploying. Long-term markets like &apos;2026 World Cup Winner&apos; and &apos;Champions League Title&apos; are on their way.
          </p>

          {/* Highlight text */}
          <div className="mb-8 rounded-[8px] px-2 py-1.5">
            <p className="text-center font-oxanium text-[12px] font-normal leading-[18px] text-[#D4FF00]">
              Early users earn exclusive points airdrops.
            </p>
            <p className="text-center font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#D4FF00]">
              Don&apos;t miss your spot!
            </p>
          </div>

          {/* Email input */}
          <div className="mb-4 flex w-full items-center justify-between rounded-[8px] border-[0.5px] border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] px-[14px] py-3">
            <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
              Enter your email for early access
            </p>
            <PaperPlaneTilt size={24} weight="fill" className="text-[#D4FF00] shrink-0" />
          </div>

          {/* Notify Me button */}
          <button className="mb-4 h-[54px] w-full rounded-[10px] bg-[#4f545f]">
            <span className="font-oxanium text-[16px] font-bold leading-[24px] text-[#0b151f]">
              Notify Me
            </span>
          </button>

          {/* Maybe Later */}
          <button onClick={onDismiss}>
            <span className="font-oxanium text-[16px] font-normal leading-[24px] text-[#9FBAD4] underline">
              Maybe Later
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

const TradeHall = () => {
  const [segment, setSegment] = useState<(typeof TRADE_SEGMENTS)[number]>("Singles");
  const requestedTradeSegment = useAppStore((s) => s.requestedTradeSegment);
  const clearRequestedTradeSegment = useAppStore((s) => s.clearRequestedTradeSegment);

  // Another screen (e.g. Copy Bet) asked for a segment: apply it once, then forget it so
  // the user's own later choice sticks.
  useEffect(() => {
    if (!requestedTradeSegment) return;
    setSegment(requestedTradeSegment);
    clearRequestedTradeSegment();
  }, [requestedTradeSegment, clearRequestedTradeSegment]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { matches, openDrawer, openParlayStakeDrawer, parlayCart, removeParlayLeg, showToast } = useAppStore(
    useShallow((s) => ({
      matches: s.matches,
      openDrawer: s.openDrawer,
      openParlayStakeDrawer: s.openParlayStakeDrawer,
      parlayCart: s.parlayCart,
      removeParlayLeg: s.removeParlayLeg,
      showToast: s.showToast,
    })),
  );
  const { positionsFor } = useMatchPositions();
  const requestMatchDetail = useAppStore((s) => s.requestMatchDetail);
  const requestProfileTab = useAppStore((s) => s.requestProfileTab);
  const openPositions = useCallback((matchId: string) => requestMatchDetail(matchId, "Market"), [requestMatchDetail]);
  const { matches: tradeMatches, loading: tradeLoading, error: tradeError, refetch: refetchTradeMatches } = useTradeMatches();
  const [invalidLegs, setInvalidLegs] = useState<string[]>([]);
  const [removedLegs, setRemovedLegs] = useState<{ id: string; matchLabel: string }[]>([]);
  const [activeParlaysOpen, setActiveParlaysOpen] = useState(true);
  const [buildParlayOpen, setBuildParlayOpen] = useState(true);
  const { parlays: activeParlays } = useActiveParlays(segment === "Parlay");

  const [outrightMarkets, setOutrightMarkets] = useState<OutrightMarket[]>([]);
  const [outrightsFailed, setOutrightsFailed] = useState(false);
  /** 404/501 means the route was never built, not that the request broke: `/trade/outrights` is a 404, not a breakage. */
  const [outrightsAbsent, setOutrightsAbsent] = useState(false);
  const [_buzzTopics, setBuzzTopics] = useState<BuzzTopic[]>([]);
  const [selectedOutright, setSelectedOutright] = useState<OutrightMarket | null>(null);
  const [showOutrightsSheet, setShowOutrightsSheet] = useState(false);

  const loadOutrightMarkets = useCallback(() => {
    setOutrightsFailed(false);
    setOutrightsAbsent(false);
    getOutrightMarkets()
      .then(({ markets }) => setOutrightMarkets(markets))
      .catch((error) => {
        if (isEndpointUnavailable(error)) {
          console.info("[Trade] outrights endpoint not available on this backend.");
          setOutrightsAbsent(true);
          return;
        }
        console.error(error);
        setOutrightsFailed(true);
      });
  }, []);

  // Card-agnostic so every TradeMatchCard can share one stable handler identity.
  const handlePick = useCallback(
    (match: Match, label: string, odds: ScaledOdds, singleBlocked?: boolean) => {
      if (isBettingClosed(match) || isActuallyLive(match)) return;
      openDrawer(
        `${match.homeTeam} vs ${match.awayTeam}`,
        label,
        odds,
        match.id,
        match.earliestKickoff ?? match.kickoffUtc,
        { singleBlocked },
      );
    },
    [openDrawer],
  );

  useEffect(() => {
    loadOutrightMarkets();
    getBuzzTopics()
      .then(({ topics }) => setBuzzTopics(topics))
      .catch((error) => {
        if (isEndpointUnavailable(error)) {
          console.info("[Trade] buzz topics endpoint not available on this backend.");
          return;
        }
        console.error(error);
      });
  }, [loadOutrightMarkets]);

  useEffect(() => {
    if (segment === "Outrights") {
      setShowOutrightsSheet(true);
    }
  }, [segment]);

  const pruneStartedLegs = () => {
    const started = parlayCart.filter((leg) => {
      const match = matches.find((m) => m.id === leg.matchId);
      // Betting closes a minute before kickoff, so that — not kickoff — is when a leg is dead.
      // A leg whose match has dropped out of the store falls back to its own kickoff time,
      // otherwise it would sit in the cart for good.
      if (match) return isMatchPast(match) || isBettingClosed(match);
      return typeof leg.kickoffTime === "number" && isBettingLocked(leg.kickoffTime);
    });
    const invalidIds = started.map((leg) => leg.id);

    if (invalidIds.length > 0 && !invalidLegs.includes(invalidIds[0])) {
      setInvalidLegs(invalidIds);
      // The notice replaces the old toast: it names the match and stays until dismissed.
      setRemovedLegs((prev) => [
        ...prev,
        ...started
          .filter((leg) => !prev.some((n) => n.id === leg.id))
          .map((leg) => ({ id: leg.id, matchLabel: leg.matchLabel })),
      ]);
      invalidIds.forEach((id) => removeParlayLeg(id, true));
    }
  };

  // The sweep removes legs and writes invalidLegs itself, so listing those in the deps
  // tore the timer down twice per removal (and again on every 30s match poll). Reading the
  // latest closure through a ref keeps the 5s cadence honest with a single interval.
  const pruneStartedLegsRef = useRef(pruneStartedLegs);
  useEffect(() => {
    pruneStartedLegsRef.current = pruneStartedLegs;
  });

  useEffect(() => {
    const checkInterval = setInterval(() => pruneStartedLegsRef.current(), 5000);
    return () => clearInterval(checkInterval);
  }, []);

  const segmentSwipe = useHorizontalSwipe<typeof segment>({
    items: TRADE_SEGMENTS,
    active: segment,
    onChange: setSegment,
  });

  const dismissRemovedLeg = (id: string) => setRemovedLegs((prev) => prev.filter((n) => n.id !== id));
  const removedNotices = removedLegs.map((n) => (
    <LegRemovedNotice key={n.id} matchLabel={n.matchLabel} onDismiss={() => dismissRemovedLeg(n.id)} />
  ));

  // Live prices while the cart is being built: the engine quotes the cart at the minimum stake
  // (odds do not depend on stake) and again every few seconds, so a move shows without a stake.
  // Under the signable leg count there is nothing to quote and the legs' own prices stand.
  const parlayConfig = useParlayConfig();
  const cartHasStartedLeg = parlayCart.some((leg) => {
    const m = matches.find((x) => x.id === leg.matchId);
    return m ? isMatchPast(m) : false;
  });
  const liveQuoteState = useParlayQuote({
    legs: parlayCart,
    stakeBaseUnits: usdcFromNumber(parlayConfig.minStake),
    matches,
    enabled: segment === "Parlay" && isSignableParlayLegCount(parlayCart.length) && !cartHasStartedLeg,
    refreshSeconds: Math.floor(parlayConfig.quoteTtlSeconds * 0.8),
  });
  // Live market state per leg while the cart is on screen (#113/#56): a suspended leg greys
  // out and stays (the stake sheet blocks Confirm on it); a closed one is removed with a notice.
  const cartStatusInputs = useMemo(() => parlayCart.map((leg) => selectionStatusInput(leg, matches)), [parlayCart, matches]);
  const { statuses: cartStatuses } = useSelectionStatuses(cartStatusInputs, segment === "Parlay" && parlayCart.length > 0);
  const closedCartLegs = parlayCart.filter((_, i) => cartStatuses[i]?.status === "CLOSED");
  const closedCartKey = closedCartLegs.map((leg) => leg.id).join("|");
  useEffect(() => {
    if (!closedCartKey) return;
    const closed = useAppStore.getState().parlayCart.filter((leg) => closedCartKey.split("|").includes(leg.id));
    if (closed.length === 0) return;
    setRemovedLegs((prev) => [
      ...prev,
      ...closed.filter((leg) => !prev.some((n) => n.id === leg.id)).map((leg) => ({ id: leg.id, matchLabel: leg.matchLabel })),
    ]);
    closed.forEach((leg) => removeParlayLeg(leg.id, true));
  }, [closedCartKey, removeParlayLeg]);
  const liveQuote = liveQuoteState.status === "ready" ? (liveQuoteState.pendingQuote ?? liveQuoteState.quote) : null;
  const liveLegChanges = liveQuoteState.status === "ready" ? liveQuoteState.legChanges : {};
  const combinedOdds = liveQuote ? liveQuote.combinedOddsScaled : computeCombinedOdds(parlayCart);
  // Carry the live prices into the cart itself so the stake sheet and confirmation start from them.
  const setParlayCart = useAppStore((s) => s.setParlayCart);
  useEffect(() => {
    if (!liveQuote) return;
    const next = applyQuoteOddsToCart(parlayCart, liveQuote);
    if (next) setParlayCart(next);
  }, [liveQuote, parlayCart, setParlayCart]);
  const legCounts = useParlayLegCounts();
  const minLegs = legCounts[0];
  // The next tier up from the smallest, offered as the alternative ("or 4 more for 5").
  const secondLegTarget = legCounts[1];
  // Use independently-fetched trade matches (today + tomorrow, T-48H→T-60s pre-match only).
  // The search box narrows that list only — it never widens the betting window.
  const singlesMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tradeMatches;
    return tradeMatches.filter(
      (m) =>
        m.homeTeam.toLowerCase().includes(q) ||
        m.awayTeam.toLowerCase().includes(q) ||
        (m.league ?? "").toLowerCase().includes(q),
    );
  }, [tradeMatches, searchQuery]);

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10">
        <PageHeader
          icon={<ChartBarIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />}
          title="Trade Hall"
          searchOpen={searchOpen}
          searchLabel="Search matches"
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
            placeholder="Search teams or leagues..."
          />
        )}
        {/* Pinned with the header (design note, Oct 29): the segments no longer scroll away. */}
        <div className="bg-[#071019] pb-4 pt-1">
          <FigmaSegmentControl segment={segment} setSegment={setSegment} parlayCount={parlayCart.length} />
        </div>
      </div>

      <div className="px-4 pb-28 pt-4" {...segmentSwipe}>
        <ErrorBoundary
          resetKeys={[segment]}
          fallbackTitle={`${segment} view couldn't render`}
          fallbackHint="The backend returned unexpected data for this trade view. Try again, or switch to another segment above."
        >
        {segment === "Singles" && (
          <div className="mx-auto max-w-[358px] space-y-4">
            {tradeLoading && singlesMatches.length === 0 && (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="size-8 animate-spin rounded-full border-2 border-[#00E676] border-t-transparent" />
                <p className="mt-3 font-oxanium text-[13px] text-[#9FBAD4]">Loading matches…</p>
              </div>
            )}
            {!tradeLoading && tradeError && (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="font-oxanium text-[12px] text-[#9FBAD4]">Unable to load matches.</p>
                <button
                  type="button"
                  onClick={() => void refetchTradeMatches()}
                  className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
                >
                  Try again
                </button>
              </div>
            )}
            {!tradeLoading && !tradeError && singlesMatches.length === 0 && (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <p className="font-oxanium text-[13px] text-[#9FBAD4]">
                  {searchQuery.trim()
                    ? `No matches for "${searchQuery.trim()}" in the next 48 hours`
                    : "No upcoming matches in the next 48 hours"}
                </p>
              </div>
            )}
            {singlesMatches.map((m) => (
              <TradeMatchCard key={m.id} match={m} onPick={handlePick} positions={positionsFor(m.id)} onOpenPositions={openPositions} onOpenMatch={openPositions} />
            ))}
          </div>
        )}

        {segment === "Parlay" && (
          <>
            {activeParlays.length > 0 && (
              <>
                <div className="mb-4 flex w-full flex-col items-end gap-6">
                  <div className="flex w-full flex-col gap-3">
                  <ParlaySectionHeader
                    label="Active Parlays"
                    open={activeParlaysOpen}
                    onToggle={() => setActiveParlaysOpen((o) => !o)}
                  />
                  {activeParlaysOpen && (
                    <div className="flex w-full flex-col gap-3">
                      {activeParlays.map((p) => (
                        <ActiveParlayCard
                          key={p.ticketId}
                          legCount={p.legs}
                          legsWon={p.legsWon ?? 0}
                          combinedOdds={p.odds}
                          inPlay={
                            p.status === "settling" ||
                            (p.legsWon ?? 0) > 0 ||
                            p.legDetails?.some((leg) => leg.result === "void" || leg.matchStatus?.isLive) ||
                            p.matchIds.some((id) => {
                              const m = matches.find((x) => String(x.id) === id);
                              return m ? isMatchPast(m) : false;
                            })
                          }
                        />
                      ))}
                    </div>
                  )}
                  </div>
                  <button
                    type="button"
                    onClick={() => requestProfileTab("Bets")}
                    className="flex items-end justify-end gap-[6px] rounded-[4px] bg-[rgba(241,249,255,0.07)] py-1 pl-2 pr-[6px] font-oxanium text-[12px] font-normal leading-[18px] text-white"
                  >
                    My Bets
                    <CaretRightIcon size={16} aria-hidden />
                  </button>
                </div>
                <div className="mb-4 h-px w-full bg-[rgba(241,249,255,0.07)]" />
              </>
            )}

            <div className="flex flex-col items-center">
              <ParlaySectionHeader
                label="Build A Parlay"
                open={buildParlayOpen}
                onToggle={() => setBuildParlayOpen((o) => !o)}
                className="mb-[6px]"
              />

              {!buildParlayOpen ? null : parlayCart.length === 0 ? (
                <div className="flex w-full flex-col items-center">
                  {removedLegs.length > 0 && <div className="flex w-full flex-col gap-[6px]">{removedNotices}</div>}
                <div className="flex flex-col items-center justify-center py-10 text-center w-full">
                  <div className="size-12 rounded-full bg-white/5 flex items-center justify-center mb-3">
                    <PlusCircle size={24} className="text-white/20" />
                  </div>
                  <p className="font-oxanium text-[13px] text-[#9FBAD4] max-w-[240px]">
                    Pick odds on any match, then tap Add to Parlay to start building your parlay
                  </p>
                  <button
                    type="button"
                    onClick={() => setSegment("Singles")}
                    className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] mt-4 rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
                  >
                    Browse matches
                  </button>
                </div>
                </div>
              ) : (
                <div className="flex w-full flex-col gap-4">
                  <div className="flex w-full flex-col gap-[6px]">
                    {parlayCart.map((leg, i) => {
                      const match = matches.find((m) => m.id === leg.matchId);
                      const isInvalid = match && isMatchPast(match);
                      const isSuspended = cartStatuses[i]?.status === "SUSPENDED";
                      const liveLeg = liveQuote?.legs.find((q) => String(q.matchId) === String(leg.matchId));
                      const liveChange = liveLegChanges[String(leg.matchId)];

                      return (
                        <div
                          key={leg.id}
                          className={`flex w-full items-center rounded-[8px] bg-[rgba(241,249,255,0.07)] px-3 py-[6px] ${
                            isInvalid || isSuspended ? "opacity-50 grayscale" : ""
                          }`}
                          title={isSuspended ? MARKET_SUSPENDED_TEXT : undefined}
                        >
                          <ParlayLegRow
                            index={i}
                            matchLabel={leg.matchLabel}
                            selection={leg.selection}
                            odds={liveLeg ? Math.round(liveLeg.odds * 1000) : leg.odds}
                            onOpenMatch={leg.matchId ? () => openPositions(String(leg.matchId)) : undefined}
                            trailing={
                              <div className="flex items-center gap-2 pl-[15px]">
                                {liveChange && (
                                  <span
                                    className={liveChange === "up" ? "text-[#00E676]" : "text-[#EA1955]"}
                                    aria-label={liveChange === "up" ? "price went up" : "price went down"}
                                  >
                                    {liveChange === "up" ? "▲" : "▼"}
                                  </span>
                                )}
                                {isInvalid && (
                                  <span className="rounded bg-[#EA1955]/10 px-1 font-oxanium text-[9px] font-bold uppercase tracking-[0.5px] text-[#EA1955]">
                                    Started
                                  </span>
                                )}
                                {!isInvalid && isSuspended && (
                                  <span
                                    className="rounded bg-[#FF9500]/10 px-1 font-oxanium text-[9px] font-bold uppercase tracking-[0.5px] text-[#FF9500]"
                                    aria-label={MARKET_SUSPENDED_TEXT}
                                  >
                                    Suspended
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeParlayLeg(leg.id)}
                                  aria-label={`Remove leg ${i + 1}`}
                                  className="flex size-[26px] items-center justify-center rounded-[4px] border-[0.5px] border-[#ea1955] bg-[rgba(234,25,85,0.1)]"
                                >
                                  <Trash2 size={13} className="text-[#ea1955]" />
                                </button>
                              </div>
                            }
                          />
                        </div>
                      );
                    })}
                    {removedNotices}
                  </div>

                  {parlayCart.length < minLegs && (
                    <div className="w-full text-center font-oxanium text-[12px] font-normal leading-[18px] text-[#ff9500]">
                      <p>
                        Add {minLegs - parlayCart.length} more to complete a {minLegs}-leg parlay{secondLegTarget ? "," : "."}
                      </p>
                      {secondLegTarget && <p>or {secondLegTarget - parlayCart.length} more for a {secondLegTarget}-Leg Parlay.</p>}
                    </div>
                  )}

                  <div className="flex h-14 w-full items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[14px]">
                    <p className="font-oxanium font-semibold leading-[24px] text-[16px] text-[#f1f9ff]">Combined Odds</p>
                    <p className="font-oxanium font-bold leading-[36px] text-[20px] text-[#00e676]">{formatScaledOdds(combinedOdds)}x</p>
                  </div>

                  {parlayCart.length < minLegs ? (
                    <div className="mx-auto flex h-[54px] w-full max-w-[330px] cursor-not-allowed items-center justify-center rounded-[10px] bg-[#4f545f]">
                      <p className="font-oxanium font-bold text-[16px] leading-[24px] text-[#071019]">Set Stake</p>
                    </div>
                  ) : (
                    <button
                      onClick={() => openParlayStakeDrawer()}
                      className="mx-auto flex h-[54px] w-full max-w-[330px] items-center justify-center rounded-[10px] bg-[#00e676] transition-all hover:brightness-110"
                    >
                      <p className="font-oxanium font-bold text-[16px] leading-[24px] text-[#071019]">Set Stake</p>
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {segment === "Outrights" && (
          <div className="mx-auto max-w-[358px] space-y-3">
            {outrightsAbsent ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="font-oxanium text-[12px] text-[#9FBAD4]">
                  Outright markets are not available yet.
                </p>
              </div>
            ) : outrightsFailed ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="font-oxanium text-[12px] text-[#9FBAD4]">Unable to load outright markets.</p>
                <button
                  type="button"
                  onClick={loadOutrightMarkets}
                  className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
                >
                  Try again
                </button>
              </div>
            ) : (
              outrightMarkets.map((m) => (
                <OutrightMarketCard key={m.id} market={m} onClick={() => setSelectedOutright(m)} />
              ))
            )}
          </div>
        )}
        </ErrorBoundary>
      </div>

      {showOutrightsSheet && (
        <OutrightsComingSoonSheet onDismiss={() => setShowOutrightsSheet(false)} />
      )}
    </div>
  );
};

export default TradeHall;
