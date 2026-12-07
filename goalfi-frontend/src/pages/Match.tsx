import { PrematchBettingClosesStrip } from "@/components/match/PrematchBettingClosesStrip";
import { reportFallback } from "@/lib/fallback";
import { useState, useEffect, useRef, useMemo, useCallback, memo, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMatchData, getMatchLineup, lineupPlayerKey, putFavoriteMatch, deleteFavoriteMatch, putFavoriteLeague, deleteFavoriteLeague, putFavoriteTeam, deleteFavoriteTeam, getCompetitions } from "@/lib/api";
import { useAppStore, type MatchFilterKey } from "@/store/useAppStore";
import { ChevronLeft, Star } from "lucide-react";
import { Plugs, TrophyIcon, Cactus, CaretDown, CheckSquare, Square, FirstAid, WarningCircle, CheckCircle, User, Ghost, SoccerBall, ArrowDown, XCircle } from "@phosphor-icons/react";
import type { Match } from "@/types/domain";
import type {
  LineupSubstitution,
  MatchLineupAbsence,
  MatchLineupPlayer,
  MatchLineupPlayerEvents,
  MatchLineupRating,
  MatchLineupResponse,
  MatchLineupSource,
  MatchLineupTeam,
  Competition,
} from "@/lib/api";
import { formatKickoffTime, formatTimezoneOffsetLabel, isMatchPast, isMatchEnded, isMatchFinished, isActuallyLive, isBettingClosed, getMatchStatusInfo } from "@/lib/timeUtils";
import CountdownTimer from "@/components/CountdownTimer";
import { useKickoffCountdown } from "@/hooks/useKickoffCountdown";
import { Market1X2 } from "@/components/markets/Market1X2";
import { MarketAsianHandicap } from "@/components/markets/MarketAsianHandicap";
import { MarketOverUnder } from "@/components/markets/MarketOverUnder";
import ErrorBoundary from "@/components/ErrorBoundary";
import { SettlementRuleLabel } from "@/components/SettlementRuleNotice";
import MatchOverview from "@/components/match/MatchOverview";
import { PageHeader, PageSearchBar, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import { formatScaledOdds } from "@/lib/odds";
import ActiveBetsHeader from "@/components/ActiveBetsHeader";
import MatchPositionsSection, { MY_POSITIONS_ANCHOR, SectionDivider } from "@/components/match/MatchPositionsSection";
import { useMatchPositions } from "@/hooks/useMatchPositions";
import { useNowDerived } from "@/hooks/useNowTick";
import { ApiHttpError } from "@/lib/apiHttpError";
import { EMPTY_POSITIONS, type MatchPositions } from "@/lib/matchPositions";

// ——— Safe helpers ———
const teamAbbr = (name?: string) =>
  (name ?? "TBD").split(" ").map((w) => w[0] ?? "").join("").slice(0, 3).toUpperCase() || "TBD";
const safeAvg = (arr?: number[]) => {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const nums = arr.filter((n) => Number.isFinite(n));
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
};

/** Strength scores arrive with one decimal (63.2); drop a trailing ".0". */
const formatStrength = (value: number) =>
  Number.isFinite(value) ? String(Math.round(value * 10) / 10) : "—";

const MATCH_BG = "/match_details_bg.webp";

function formatDateParam(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isRemoteAsset(asset?: string | null) {
  return typeof asset === "string" && /^https?:\/\//i.test(asset);
}

const Asset = ({
  asset,
  alt,
  className,
  fallbackClassName,
}: {
  asset?: string | null;
  alt: string;
  className: string;
  fallbackClassName?: string;
}) => {
  if (isRemoteAsset(asset)) {
    return (
      <img
        src={asset as string}
        alt={alt}
        className={className}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    );
  }
  return <span className={fallbackClassName ?? className}>{asset ?? "⚽"}</span>;
};

const PrematchKickoffBadge = ({
  match,
  timezone,
}: {
  match: Match;
  timezone: string;
}) => (
  <div className="flex w-[82px] flex-col items-center">
    <span className="font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-goalfi-orange">
      PRE-MATCH
    </span>
    <div className="mt-[6px] flex h-[18px] items-center">
      <span className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
        {formatKickoffTime(match, timezone)}
      </span>
      <span
        className="ml-[3px] flex h-[18px] min-w-[40px] items-center justify-center rounded-[4px] px-1 font-oxanium text-[10px] font-normal leading-[10px] text-[#9FBAD4]"
        style={{ background: "rgba(241,249,255,0.07)" }}
      >
        {formatTimezoneOffsetLabel(match, timezone)}
      </span>
    </div>
  </div>
);

// ——— Calendar Scroller (Figma 267:845 …) ———
const CalendarScroller = ({
  selectedDate,
  onDateChange,
}: {
  selectedDate: string;
  onDateChange: (d: string) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dates = Array.from({ length: 15 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() + (i - 7));
    return d;
  });

  // Centering is a mount-only concern: re-running when selectedDate changes
  // would yank the rail out from under the user every time they tap a day.
  const initialIdx = useRef(dates.findIndex((d) => formatDateParam(d) === selectedDate));

  useEffect(() => {
    const idx = initialIdx.current === -1 ? 7 : initialIdx.current;
    const el = ref.current?.children[idx] as HTMLElement | undefined;
    el?.scrollIntoView({ inline: "center", behavior: "smooth", block: "nearest" });
  }, []);

  return (
    <div
      ref={ref}
      className="flex gap-1 overflow-x-auto overscroll-x-contain hide-scrollbar px-3 py-2"
      style={{ background: "#0b151f" }}
    >
      {dates.map((d) => {
        const value = formatDateParam(d);
        const isToday = d.getTime() === today.getTime();
        const isSelected = value === selectedDate;
        const weekday = d.toLocaleDateString("en", { weekday: "short" });
        const dayNum = d.getDate();
        const monthShort = d.toLocaleDateString("en", { month: "short" });

        return (
          <button
            key={value}
            onClick={() => onDateChange(value)}
            className={`flex-shrink-0 min-h-[58px] flex flex-col items-center justify-center gap-[2px] py-[6px] transition-colors ${
              isSelected
                ? "w-[50px] rounded-[8px]"
                : "w-[46px] rounded-[12px]"
            }`}
            style={
              isSelected
                ? { background: "#00e676" }
                : { background: "transparent" }
            }
          >
            <span
              className="font-oxanium font-semibold text-[12px] leading-[16px]"
              style={{ color: isSelected ? "#071019" : "#9fbad4" }}
            >
              {isToday ? "Today" : weekday}
            </span>
            <span
              className="font-oxanium font-semibold text-[16px] leading-[24px]"
              style={{ color: isSelected ? "#071019" : "#f1f9ff" }}
            >
              {dayNum}
            </span>
            <span
              className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px]"
              style={{ color: isSelected ? "#071019" : "#9fbad4" }}
            >
              {monthShort}
            </span>
          </button>
        );
      })}
    </div>
  );
};

// ——— Match Filter Tabs (Figma 284:1515) ———
const MATCH_DETAIL_SUBTABS = ["Overview", "Lineup", "Analysis", "Market", "Rate"] as const;

const MATCH_FILTERS: { key: MatchFilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "favorites", label: "Favorites" },
  { key: "hot", label: "Hot Odds" },
];

const FilterTabs = ({
  active,
  onChange,
}: {
  active: MatchFilterKey;
  onChange: (key: MatchFilterKey) => void;
}) => (
  <div
    className="flex items-stretch justify-center"
    style={{ borderBottom: "0.5px solid rgba(241,249,255,0.07)" }}
  >
    {MATCH_FILTERS.map((f) => {
      const isActive = active === f.key;
      return (
        <button
          key={f.key}
          onClick={() => onChange(f.key)}
          className="relative before:absolute before:inset-x-0 before:-inset-y-[5.5px] before:content-[''] flex-1 flex items-end justify-center pb-[8px] pt-[9px] transition-colors"
        >
          <span
            className="font-oxanium font-semibold text-[12px] leading-[16px] uppercase tracking-[0.6px] whitespace-nowrap"
            style={{ color: isActive ? "#00e676" : "#f1f9ff" }}
          >
            {f.label}
          </span>
          {isActive && (
            <span
              className="absolute bottom-0 left-0 right-0 h-[2px] rounded-[2px]"
              style={{
                background: "#00e676",
                boxShadow:
                  "0 0 4px rgba(0,230,118,0.6), 0 0 8px rgba(0,230,118,0.4)",
              }}
            />
          )}
        </button>
      );
    })}
  </div>
);

// ——— Empty State (Figma 550:2313) ———
const EmptyState = ({ filter }: { filter: MatchFilterKey }) => {
  const message = {
    all: "No results found",
    live: "No live matches right now",
    favorites: "No favorites yet",
    hot: "No results found",
  }[filter];

  return (
    <div className="flex flex-col items-center gap-3 py-16 px-4">
      <Cactus size={36} weight="light" className="text-[#9fbad4]" />
      <p className="font-oxanium font-normal text-[16px] leading-[24px] text-[#9fbad4] text-center">
        {message}
      </p>
    </div>
  );
};

// ——— Competition list ———
// ——— Select Competitions (Figma 546:1379 / 563:1123) ———
const SelectCompetitions = ({
  isOpen,
  onToggle,
  selected,
  onSelect,
  competitions,
  loading,
}: {
  isOpen: boolean;
  onToggle: () => void;
  selected: Set<string>;
  onSelect: (id: string) => void;
  competitions: Competition[];
  loading: boolean;
}) => (
  <div className="mx-4 relative">
    <button
      onClick={onToggle}
      className="flex w-full items-center justify-between rounded-[8px] px-4 py-[10px] transition-colors"
      style={
        isOpen
          ? {
              background: "rgba(11,21,31,0.9)",
              border: "1px solid rgba(0,230,118,0.5)",
              backdropFilter: "blur(6px)",
            }
          : {
              background: "rgba(241,249,255,0.07)",
              border: "1px solid rgba(241,249,255,0.2)",
            }
      }
    >
      <span className="font-oxanium font-normal text-[14px] leading-[22px] text-[#9fbad4]">
        {loading ? "Loading competitions..." : "Select competitions"}
      </span>
      <CaretDown
        size={20}
        weight="bold"
        className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
        style={{ color: "#00e676" }}
      />
    </button>
    {isOpen && (
      <div
        className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-[8px] px-4 py-2"
        style={{
          background: "rgba(11,21,31,0.9)",
          border: "1px solid rgba(0,230,118,0.5)",
          backdropFilter: "blur(6px)",
        }}
      >
        {competitions.map((comp, i) => (
          <div key={comp.code}>
            <button
              onClick={() => onSelect(String(comp.id))}
              className="flex w-full items-center justify-between px-3 py-1"
            >
              <span className="font-oxanium font-normal text-[16px] leading-[24px] text-white">
                {comp.name}
                {comp.country && (
                  <span className="text-[#9fbad4]"> - {comp.country}</span>
                )}
              </span>
              {selected.has(String(comp.id)) ? (
                <CheckSquare size={20} weight="fill" style={{ color: "#00e676" }} />
              ) : (
                <Square size={20} weight="regular" className="text-[#9fbad4]" />
              )}
            </button>
            {i < competitions.length - 1 && (
              <div
                className="h-px w-full"
                style={{ background: "rgba(241,249,255,0.07)" }}
              />
            )}
          </div>
        ))}
      </div>
    )}
  </div>
);

// ——— Skeleton Loading ———

/**
 * Lay a lineup out on the vertical pitch from each player's `grid` ("row:col").
 * `isHome` means "occupies the top half" — derived from the team's
 * `attackDirection` ("down" = top half, attacking towards the bottom goal).
 */
function getPlayerPositions(lineup: MatchLineupPlayer[], isHome: boolean) {
  const positions: { player: MatchLineupPlayer, x: number, y: number }[] = [];
  const byRow: Record<string, MatchLineupPlayer[]> = {};
  let hasGrid = false;
  
  for (const player of lineup) {
    if (player.grid) {
      hasGrid = true;
      const [row, col] = player.grid.split(":");
      if (!byRow[row]) byRow[row] = [];
      byRow[row].push(player);
    }
  }

  if (!hasGrid || Object.keys(byRow).length === 0) {
    // Fallback if no grid
    const defaultCoords = isHome ? [
      { x: 195, y: 27 }, { x: 90, y: 55 }, { x: 150, y: 60 }, { x: 240, y: 60 }, { x: 300, y: 55 },
      { x: 120, y: 90 }, { x: 195, y: 95 }, { x: 270, y: 90 }, { x: 100, y: 128 }, { x: 195, y: 132 }, { x: 290, y: 128 }
    ] : [
      { x: 195, y: 273 }, { x: 90, y: 245 }, { x: 150, y: 240 }, { x: 240, y: 240 }, { x: 300, y: 245 },
      { x: 120, y: 210 }, { x: 195, y: 205 }, { x: 270, y: 210 }, { x: 100, y: 172 }, { x: 195, y: 168 }, { x: 290, y: 172 }
    ];
    lineup.slice(0, 11).forEach((player, i) => {
      positions.push({ player, x: defaultCoords[i].x, y: defaultCoords[i].y });
    });
    return positions;
  }

  const rows = Object.keys(byRow).map(Number).sort((a, b) => a - b);
  // Four-row formations already fit at 35-unit intervals. Formations such as
  // 4-2-3-1 add a fifth grid row, so distribute all rows across the same half
  // instead of clamping the final row on top of the previous one.
  const rowStep = rows.length > 4 ? 105 / (rows.length - 1) : 35;

  rows.forEach((rowNum, rowIndex) => {
    const rowOffset = rowIndex * rowStep;
    const y = isHome ? 27 + rowOffset : 273 - rowOffset;

    const rowPlayers = byRow[rowNum].sort((a, b) => {
      const colA = Number(a.grid!.split(":")[1]);
      const colB = Number(b.grid!.split(":")[1]);
      return isHome ? colA - colB : colB - colA; // mirror away cols
    });

    const count = rowPlayers.length;
    rowPlayers.forEach((player, idx) => {
      const spacing = 350 / (count + 1);
      const x = 20 + spacing * (idx + 1);
      positions.push({ player, x, y });
    });
  });

  return positions;
}

const MatchSkeleton = () => (
  <div className="space-y-3 px-3">
    {[1, 2, 3].map((i) => (
      <div
        key={i}
        className="h-[136px] rounded-[14px] animate-shimmer"
        style={{ background: "rgba(26,34,51,0.65)" }}
      />
    ))}
  </div>
);

// ——— Card Counter Pill (red/yellow cards) ———
const CardCountPill = ({ color, count }: { color: "red" | "yellow"; count: number }) => {
  const bg = color === "red" ? "#ea1955" : "#fff944";
  return (
    <div className="flex items-center gap-[3px]">
      <span
        className="inline-block rounded-[2px]"
        style={{ width: 10, height: 13, background: bg }}
      />
      <span
        className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px]"
        style={{ color: bg }}
      >
        {count}
      </span>
    </div>
  );
};

// ——— Team Logo rendered as a circular wrapper ———
const TeamLogo = ({ logo, alt }: { logo?: string | null; alt: string }) => (
  <div
    className="flex items-center justify-center rounded-[6px] overflow-hidden"
    style={{ width: 36, height: 36 }}
  >
    <Asset
      asset={logo}
      alt={alt}
      className="w-[32px] h-[32px] object-contain"
      fallbackClassName="text-[28px] leading-none"
    />
  </div>
);

// ——— Match List Item (Figma 315:1781 / 319:1825 / 320:1898) ———
const CLOSING_SOON_MS = 15 * 60 * 1000;

/*
  Pre-match centre of a list card (Figma 1411:1728 / FOMO 1411:1770): kickoff
  time with its timezone pill, and a clock counting down to betting close that
  turns orange inside the closing-soon window. Split out so only this block
  re-renders on the 1 Hz tick, not the whole card.
*/
const MatchCardKickoff = ({ match, timezone }: { match: Match; timezone: string }) => {
  const { countdownClock, msRemaining, showCountdown, locked } = useKickoffCountdown(match, false);
  return (
    <div className="flex w-[74px] flex-col items-center justify-center gap-2">
      <div className="flex items-center justify-center gap-[6px]">
        <span className="font-oxanium font-semibold text-[10px] leading-[10px] tracking-[0.2px] text-[#f1f9ff] whitespace-nowrap">
          {formatKickoffTime(match, timezone)}
        </span>
        <span
          className="flex h-[18px] min-w-[39px] items-center justify-center rounded-[4px] px-1 font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#9fbad4] whitespace-nowrap"
          style={{ background: "rgba(241,249,255,0.07)" }}
        >
          {formatTimezoneOffsetLabel(match, timezone)}
        </span>
      </div>
      {showCountdown && !locked && (
        <span
          className={`font-oxanium font-semibold text-[10px] leading-[10px] tracking-[0.2px] tabular-nums ${
            msRemaining <= CLOSING_SOON_MS ? "text-[#ff9500]" : "text-[#f1f9ff]"
          }`}
        >
          {countdownClock}
        </span>
      )}
    </div>
  );
};

// Same clock as the countdown above, so the label and the orange digits flip together.
const MatchCardUrgencyLabel = ({ match }: { match: Match }) => {
  const { msRemaining, showCountdown } = useKickoffCountdown(match, false);
  const isClosingSoon = showCountdown && msRemaining <= CLOSING_SOON_MS;
  return (
    <span
      className={`font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-right whitespace-nowrap ${
        isClosingSoon ? "text-[#ff9500]" : "text-[#00e676]"
      }`}
    >
      {isClosingSoon ? "Closing Soon!" : "Bet Now!"}
    </span>
  );
};

const MatchListItem = memo(({
  match,
  onNavigate,
  positions = EMPTY_POSITIONS,
  onOpenPositions,
}: {
  match: Match;
  onNavigate: (id: string) => void;
  positions?: MatchPositions;
  /** Opens this match's Market tab at My Positions (the Active Bets header's tap). */
  onOpenPositions?: (id: string) => void;
}) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  const favoritedMatchIds = useAppStore((s) => s.favoritedMatchIds);
  const addFavoriteMatch = useAppStore((s) => s.addFavoriteMatch);
  const removeFavoriteMatch = useAppStore((s) => s.removeFavoriteMatch);
  const showToast = useAppStore((s) => s.showToast);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const preferredTimezone = useAppStore((s) => s.preferredTimezone);
  const homeAbbr = teamAbbr(match.homeTeam);
  const awayAbbr = teamAbbr(match.awayTeam);
  const live = isActuallyLive(match);
  const status = getMatchStatusInfo(match);
  const isClosed = status.isClosed;
  // The matches API pauses (SUSPENDED) or ends (CLOSED) betting on its own, e.g. stale odds (#113).
  const marketPaused = !isClosed && (match.marketStatus === "SUSPENDED" || match.marketStatus === "CLOSED");
  const oddsLocked = isClosed || marketPaused;
  const isMatchFav = favoritedMatchIds.includes(match.id);
  // The sorting spec pairs each badge with a bolder fixture name, so a HOT or
  // VALUE card reads as highlighted inside the chronological list rather than
  // relying on a 10px label alone (Figma 1387:2126).
  const highlighted = Boolean(match.isHot || match.isValue);
  const teamNameWeight = highlighted ? "font-bold" : "font-semibold";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onNavigate(match.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onNavigate(match.id);
      }}
      className="w-full overflow-hidden rounded-[10px] cursor-pointer transition-colors active:brightness-110"
      style={{
        background: "rgba(241,249,255,0.07)",
        border: "0.5px solid rgba(241,249,255,0.2)",
      }}
    >
      {/* Active Bets strip, once the player holds positions here (Figma 3374:3121) */}
      {onOpenPositions && (
        <ActiveBetsHeader
          singles={positions.singles.length}
          parlays={positions.parlays.length}
          onOpen={() => onOpenPositions(match.id)}
        />
      )}

      {/* Top header: league label + badges + countdown + favorite (Figma 1411:1712 VALUE / 1411:1753 HOT) */}
      <div
        className="flex items-center justify-between h-[40px] pl-3 pr-2"
        style={{ background: "#071019" }}
      >
        <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4] truncate">
          {match.league}
        </span>
        <div className="flex items-center gap-[6px]">
          {/* CTA / urgency label — Figma 1411:1716 (Bet Now!) / 1411:1757 (Closing Soon!) */}
          {!isClosed && <MatchCardUrgencyLabel match={match} />}

          {/* Quality label + emoji — Figma HOT (1411:1758/1760) / VALUE (1411:1717/1718) */}
          {/*
            Both flags come off the matches API and are independent — HOT is
            attention (24h odds movement, votes), VALUE is mispricing (the best
            1X2 outcome clearing the SS line). A match can carry both; HOT wins
            the single badge slot. The API already forces both false once
            betting closes, so live and finished cards never badge.
          */}
          {match.isHot ? (
            <>
              <span className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-[#ea1955] whitespace-nowrap">
                HOT
              </span>
              <span className="text-[16px] leading-none" aria-hidden="true">🔥</span>
            </>
          ) : (
            match.isValue && (
              <>
                <span className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-[#00cfff] whitespace-nowrap">
                  VALUE
                </span>
                <span className="text-[16px] leading-none" aria-hidden="true">💎</span>
              </>
            )
          )}

          {/* Live card indicators */}
          {isClosed && (
            <>
              {(match.redCards?.home ?? 0) + (match.redCards?.away ?? 0) > 0 && (
                <CardCountPill color="red" count={(match.redCards?.home ?? 0) + (match.redCards?.away ?? 0)} />
              )}
              {(match.yellowCards?.home ?? 0) + (match.yellowCards?.away ?? 0) > 0 && (
                <CardCountPill color="yellow" count={(match.yellowCards?.home ?? 0) + (match.yellowCards?.away ?? 0)} />
              )}
            </>
          )}

          {/* Favorite star */}
          <button
            onClick={async (e) => {
              e.stopPropagation();
              if (!isAuthenticated) {
                showToast("Sign in to save your follows", { variant: "auth" });
                return;
              }
              try {
                if (isMatchFav) {
                  await deleteFavoriteMatch(match.id);
                  removeFavoriteMatch(match.id);
                  showToast("Removed from favorites", { variant: "info" });
                } else {
                  await putFavoriteMatch(match.id);
                  addFavoriteMatch(match.id);
                  showToast("Match added to favorites", { variant: "confirm" });
                }
              } catch {
                showToast("Failed", { variant: "error" });
              }
            }}
            className={`relative before:absolute before:-inset-3 before:content-[''] flex items-center justify-center w-5 h-5 rounded-[4px] bg-[#0b151f] shrink-0 ${
              isMatchFav ? "border border-[#FFF944]" : ""
            }`}
            style={!isMatchFav ? { border: "0.5px solid rgba(241,249,255,0.2)" } : undefined}
            aria-label="Favorite match"
          >
            <Star
              className={`w-[11px] h-[11px] ${isMatchFav ? "text-[#FFF944] fill-[#FFF944]" : "text-[#9fbad4]"}`}
              strokeWidth={1.5}
            />
          </button>
        </div>
      </div>

      {/* Middle: teams + vs/score */}
      <div
        className="flex gap-2 items-center justify-center px-3 py-3"
        style={{ background: "#0b151f" }}
      >
        {/* Home team */}
        <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
          <TeamLogo logo={match.homelogo} alt={`${match.homeTeam} logo`} />
          <span className={`font-oxanium ${teamNameWeight} text-[14px] leading-[22px] text-[#f1f9ff] text-center truncate max-w-full`}>
            {match.homeTeam}
          </span>
        </div>

        {/* Middle: vs / score */}
        <div className="flex-shrink-0 flex flex-col items-center justify-center min-w-[100px]">
          {isClosed ? (
            <>
              <div className="flex items-center gap-[8px]">
                <span className="font-oxanium font-bold text-[24px] leading-[36px] text-[#f1f9ff]">
                  {status.showScore ? match.homeScore : "–"}
                </span>
                <span className="font-oxanium font-semibold text-[12px] tracking-[0.6px] uppercase text-[#9fbad4]">
                  -
                </span>
                <span className="font-oxanium font-bold text-[24px] leading-[36px] text-[#f1f9ff]">
                  {status.showScore ? match.awayScore : "–"}
                </span>
              </div>
              <div className="flex items-center gap-[3px] mt-0.5">
                {status.isLive ? (
                  <>
                    <span className="w-[6px] h-[6px] rounded-full bg-[#ea1955] opacity-90" />
                    <span className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-[#ea1955]">
                      {`LIVE ${match.status.elapsed ?? match.minute ?? 0}'`}
                    </span>
                  </>
                ) : status.category === "finished" ? (
                  <span className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-[#9fbad4]">
                    FT
                  </span>
                ) : (
                  <span className="font-oxanium font-semibold text-[10px] tracking-[0.2px] leading-[10px] text-[#ea1955]">
                    {status.badge}
                  </span>
                )}
              </div>
            </>
          ) : (
            <MatchCardKickoff match={match} timezone={preferredTimezone} />
          )}
        </div>

        {/* Away team */}
        <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
          <TeamLogo logo={match.awayLogo} alt={`${match.awayTeam} logo`} />
          <span className={`font-oxanium ${teamNameWeight} text-[14px] leading-[22px] text-[#f1f9ff] text-center truncate max-w-full`}>
            {match.awayTeam}
          </span>
        </div>
      </div>

      {/* Bottom: 3 odds buttons OR Bets Closed */}
      {match.odds ? (
        <div className="grid grid-cols-3 h-[54px]">
          {[
            { label: `1 ${homeAbbr}`, value: match.odds.home, key: "home" as const, market: "Home Win" },
            { label: "X Draw", value: match.odds.draw, key: "draw" as const, market: "Draw" },
            { label: `2 ${awayAbbr}`, value: match.odds.away, key: "away" as const, market: "Away Win" },
          ].map((o) => (
            <button
              key={o.key}
              onClick={(e) => {
                e.stopPropagation();
                if (oddsLocked) return;
                openDrawer(`${match.homeTeam} vs ${match.awayTeam}`, o.market, o.value, match.id, match.earliestKickoff ?? match.kickoffUtc);
              }}
              disabled={oddsLocked}
              className="flex flex-col items-center justify-center transition-colors"
              style={
                oddsLocked
                  ? {
                      background: "rgba(241,249,255,0.07)",
                      border: "0.5px solid rgba(241,249,255,0.07)",
                    }
                  : {
                      background: "rgba(0,230,118,0.1)",
                      border: "0.5px solid rgba(0,230,118,0.1)",
                    }
              }
            >
              <span
                className="font-oxanium font-semibold text-[12px] leading-[16px]"
                style={{ color: oddsLocked ? "#4f545f" : "#f1f9ff" }}
              >
                {o.label}
              </span>
              <span
                className="font-oxanium font-semibold text-[16px] leading-[24px]"
                style={{ color: oddsLocked ? "#4f545f" : "#00e676" }}
              >
                {formatScaledOdds(o.value)}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div
          className="flex h-[17px] items-center justify-center"
          style={{ background: "rgba(241,249,255,0.07)" }}
        >
          <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#4f545f]">
            Odds unavailable
          </span>
        </div>
      )}

      {marketPaused && match.odds && (
        <div
          className="flex h-[17px] items-center justify-center"
          style={{ background: "rgba(241,249,255,0.07)" }}
        >
          <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
            {match.marketStatus === "SUSPENDED" ? "Betting suspended" : "Betting closed"}
          </span>
        </div>
      )}

      {/* State footer for closed/ended matches */}
      {isClosed && match.odds && (
        <div
          className="flex h-[17px] items-center justify-center"
          style={{ background: "rgba(241,249,255,0.07)" }}
        >
          <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#4f545f]">
            {status.footer}
          </span>
        </div>
      )}
    </div>
  );
});

// Group matches by league, preserving order in which leagues first appear.
// Keyed on leagueId, not name: league names are not unique across competitions
// (e.g. both Italian Serie A and Brasileirão are reported as "Serie A").
function groupByLeague(matches: Match[]) {
  const order: string[] = [];
  const bucket: Record<string, Match[]> = {};
  for (const m of matches) {
    const key = String(m.leagueId ?? m.league ?? "Other");
    if (!(key in bucket)) {
      bucket[key] = [];
      order.push(key);
    }
    bucket[key].push(m);
  }
  return order.map((leagueId) => ({
    leagueId,
    league: bucket[leagueId][0]?.league || (reportFallback("match-league-missing", `league ${leagueId} has no name`), "Other"),
    matches: bucket[leagueId],
  }));
}

// ——— Radar Chart ———
const RadarChart = ({ home, away }: { home: number[]; away: number[] }) => {
  const labels = ["Core Power", "Defense", "Context", "Mentality", "Mkt Odds"];
  const cx = 110, cy = 110, r = 80;

  const getPoint = (value: number, index: number) => {
    const angle = (Math.PI * 2 * index) / 5 - Math.PI / 2;
    const dist = (value / 100) * r;
    return { x: cx + dist * Math.cos(angle), y: cy + dist * Math.sin(angle) };
  };

  const getGridPoint = (pct: number, index: number) => {
    const angle = (Math.PI * 2 * index) / 5 - Math.PI / 2;
    const dist = pct * r;
    return { x: cx + dist * Math.cos(angle), y: cy + dist * Math.sin(angle) };
  };

  const makePath = (values: number[]) =>
    values.map((v, i) => {
      const p = getPoint(v, i);
      return `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`;
    }).join(" ") + " Z";

  const gridLevels = [0.2, 0.4, 0.6, 0.8, 1.0];

  return (
    <svg viewBox="0 0 220 220" className="w-full max-w-[220px] mx-auto">
      {/* Grid polygons */}
      {gridLevels.map((pct) => {
        const pts = Array.from({ length: 5 }, (_, i) => {
          const p = getGridPoint(pct, i);
          return `${p.x},${p.y}`;
        }).join(" ");
        return (
          <polygon key={pct} points={pts} fill="none"
            stroke="rgba(241,249,255,0.15)" strokeWidth="0.8" />
        );
      })}
      {/* Axis lines */}
      {Array.from({ length: 5 }, (_, i) => {
        const end = getGridPoint(1.0, i);
        return <line key={i} x1={cx} y1={cy} x2={end.x} y2={end.y}
          stroke="rgba(241,249,255,0.1)" strokeWidth="0.8" />;
      })}
      {/* Away polygon */}
      <path d={makePath(away)} fill="rgba(0,207,255,0.15)" stroke="#00CFFF" strokeWidth="1.5" />
      {/* Home polygon */}
      <path d={makePath(home)} fill="rgba(0,230,118,0.15)" stroke="#00E676" strokeWidth="1.5" />
      {/* Labels */}
      {labels.map((label, i) => {
        const angle = (Math.PI * 2 * i) / 5 - Math.PI / 2;
        const lx = cx + (r + 18) * Math.cos(angle);
        const ly = cy + (r + 18) * Math.sin(angle);
        return (
          <text key={i} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle"
            fill="#9FBAD4" fontSize="8" fontFamily="Oxanium, sans-serif">
            {label}
          </text>
        );
      })}
    </svg>
  );
};

// ——— Stat Row ———
const StatRow = ({ label, home, away, homeGreen = false, awayGreen = false }: {
  label: string; home: string; away: string; homeGreen?: boolean; awayGreen?: boolean;
}) => (
  <div className="flex items-center h-[44px] border-t" style={{ borderColor: "rgba(241,249,255,0.07)" }}>
    <span className={`flex-1 text-left font-oxanium font-semibold text-[12px] ${homeGreen ? "text-[#00E676]" : "text-[#F1F9FF]"}`}>
      {home}
    </span>
    <span className="w-28 text-center font-oxanium font-normal text-[11px] text-[#9FBAD4]">{label}</span>
    <span className={`flex-1 text-right font-oxanium font-semibold text-[12px] ${awayGreen ? "text-[#00CFFF]" : "text-[#F1F9FF]"}`}>
      {away}
    </span>
  </div>
);

// ——— Lineup stat overlay (Figma stat tabs 1948:1994) ———
type PitchSide = "home" | "away";
// The lineup payload carries no market value, so that Figma tab is omitted.
type LineupStat = "Performance" | "Club" | "Age" | "Height";
const LINEUP_STATS: LineupStat[] = ["Performance", "Club", "Age", "Height"];

/** Metres, one decimal (Figma shows "1.8m"); the API sends centimetres. */
const formatHeight = (cm: number) => `${(cm / 100).toFixed(2)}m`;

function playerStatValue(
  p: Pick<MatchLineupPlayer, "rating" | "club" | "age" | "heightCm">,
  stat: LineupStat,
): string | null {
  switch (stat) {
    case "Performance":
      return p.rating ? p.rating.value.toFixed(1) : null;
    case "Club":
      return p.club?.name ?? null;
    case "Age":
      return p.age != null ? String(p.age) : null;
    case "Height":
      return p.heightCm != null ? formatHeight(p.heightCm) : null;
  }
}

/** Human-readable position, falling back to the raw API-Football code. */
const positionText = (p: Pick<MatchLineupPlayer, "position" | "positionLabel">) =>
  p.positionLabel || p.position;

// ——— Player avatar (headshot with silhouette fallback) ———
const PlayerAvatar = ({ photo, name, size }: { photo?: string | null; name: string; size: number }) => (
  <div
    className="flex items-center justify-center rounded-full overflow-hidden flex-shrink-0"
    style={{ width: size, height: size, background: "rgba(241,249,255,0.1)" }}
  >
    {isRemoteAsset(photo) ? (
      <img
        src={photo as string}
        alt={name}
        className="w-full h-full object-cover"
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    ) : (
      <User size={Math.round(size * 0.6)} weight="fill" className="text-[#9fbad4]" />
    )}
  </div>
);

// ——— Stat pill (rating / stat value) (Figma 1971:2811) ———
// The pill's colour reflects the player's performance-rating tier while the
// text shows whichever stat is currently selected (Figma live 1996:5726).
// The backend buckets the rating into a tier so the colour scale stays in sync
// with whatever scale it rated on — don't re-threshold the raw value here.
const RATING_TIER_COLORS: Record<MatchLineupRating["tier"], string> = {
  good: "#00e676", // brand/green
  average: "#fff944", // feedback/caution
  below: "#ff9500", // feedback/warning
  poor: "#ea1955", // feedback/loss
};

function ratingTierColor(rating?: MatchLineupRating | null): string {
  if (!rating) return "#ff9500"; // neutral (no rating yet)
  return RATING_TIER_COLORS[rating.tier] ?? "#ff9500";
}

const StatPill = ({
  value,
  rating,
}: {
  value: string;
  rating?: MatchLineupRating | null;
}) => (
  <span
    className="flex items-center justify-center rounded-[4px] px-[4px] min-w-[34px] h-[16px] flex-shrink-0"
    // A season rating is a pre-match stand-in, not a verdict on this match. The
    // "Predicted Lineup" banner and the tooltip say so; the pill itself stays at
    // full opacity, because a dimmed pill was hard to read (design note, Nov 23).
    style={{ background: ratingTierColor(rating) }}
    title={rating?.source === "season" ? "Season average" : undefined}
  >
    <span className="font-oxanium font-semibold text-[12px] leading-[16px] text-[#071019] whitespace-nowrap">
      {value}
    </span>
  </span>
);

// ——— Player in-match event badge (Figma live: Goal 1997:5867 / Subst 1997:5856) ———
// A second yellow always carries a red with it; the API counts them separately,
// so treat either as "sent off" when picking the card colour.
const wasSentOff = (e: MatchLineupPlayerEvents) => e.redCards > 0 || e.secondYellowCards > 0;

const PlayerEventBadges = ({ events }: { events?: MatchLineupPlayerEvents }) => {
  if (!events) return null;
  const goals = events.goals ?? 0;
  const ownGoals = events.ownGoals ?? 0;
  const missedPenalties = events.missedPenalties ?? 0;
  const sentOff = wasSentOff(events);
  const booked = (events.yellowCards ?? 0) > 0;
  const hasSideBadge = goals > 0 || ownGoals > 0 || missedPenalties > 0 || booked || sentOff;
  return (
    <>
      {events.subbedOutMinute != null && (
        <span
          className="absolute left-0 top-0 flex items-center justify-center w-4 h-4 rounded-[4px] overflow-hidden bg-[#0b151f] border border-[rgba(241,249,255,0.2)]"
          title={`Subbed off ${events.subbedOutMinute}'`}
        >
          <ArrowDown size={11} weight="bold" className="text-[#f1f9ff]" />
        </span>
      )}
      {events.subbedOutMinute == null && events.subbedInMinute != null && (
        <span
          className="absolute left-0 top-0 flex items-center justify-center w-4 h-4 rounded-[4px] overflow-hidden bg-[#0b151f] border border-[rgba(241,249,255,0.2)]"
          title={`Subbed on ${events.subbedInMinute}'`}
        >
          <ArrowDown size={11} weight="bold" className="text-[#00e676] rotate-180" />
        </span>
      )}
      {hasSideBadge && (
        <span className="absolute right-0 top-[16px] flex items-center gap-[2px]">
          {goals > 0 && (
            <span
              className="flex items-center justify-center w-4 h-4 rounded-[4px] overflow-hidden bg-black"
              title={goals > 1 ? `${goals} goals` : "Goal"}
            >
              <SoccerBall size={14} weight="fill" className="text-[#f1f9ff]" />
              {goals > 1 && (
                <span className="font-oxanium font-bold text-[9px] leading-none text-[#f1f9ff]">
                  {goals}
                </span>
              )}
            </span>
          )}
          {ownGoals > 0 && (
            <span
              className="flex items-center justify-center w-4 h-4 rounded-[4px] overflow-hidden"
              title={ownGoals > 1 ? `${ownGoals} own goals` : "Own goal"}
            >
              <SoccerBall size={14} weight="fill" className="text-[#ea1955]" />
            </span>
          )}
          {missedPenalties > 0 && (
            <span
              className="flex items-center justify-center w-4 h-4 rounded-[4px]"
              title={missedPenalties > 1 ? `${missedPenalties} missed penalties` : "Missed penalty"}
            >
              <XCircle size={14} weight="fill" className="text-[#ea1955]" />
            </span>
          )}
          {booked && !sentOff && (
            <span className="w-[11px] h-4 rounded-[2px] bg-[#fff944] rotate-[8deg]" title="Yellow card" />
          )}
          {sentOff && (
            <span
              className="w-[11px] h-4 rounded-[2px] bg-[#ea1955] rotate-[8deg]"
              title={events.secondYellowCards > 0 ? "Second yellow — sent off" : "Red card"}
            />
          )}
        </span>
      )}
    </>
  );
};

// ——— Substitution direction badge (Figma panel Subst 1965:2691) ———
const SubstitutionIcon = ({ direction }: { direction: "in" | "out" }) => (
  <span className="flex items-center justify-center w-4 h-4 rounded-[4px] overflow-hidden backdrop-blur-[2px] bg-[#0b151f] border border-[rgba(241,249,255,0.2)] flex-shrink-0">
    <ArrowDown
      size={11}
      weight="bold"
      className={direction === "in" ? "text-[#00e676] rotate-180" : "text-[#ea1955]"}
    />
  </span>
);

// ——— Lineup status banner (Figma confirmed 1946:1894 / predicted 1972:2994 / unavailable 1979:3058) ———
// `predicted` and `notPublished` both render a previous-match XI, but they are
// not the same claim: before kickoff that XI is a prediction, after kickoff it
// is a stand-in for data upstream never published. Only the former says
// "Predicted".
const LineupStatusBanner = ({
  variant,
  sticky = false,
}: {
  variant: "confirmed" | "predicted" | "notPublished" | "unavailable";
  /** Pins the banner to the top of the tab while the pitch scrolls under it. */
  sticky?: boolean;
}) => {
  const cfg = {
    confirmed: {
      bg: "rgba(0,230,118,0.1)",
      icon: <CheckCircle size={20} className="text-[#00e676]" />,
      label: "Confirmed Lineup",
    },
    predicted: {
      bg: "rgba(255,149,0,0.1)",
      icon: <WarningCircle size={20} className="text-[#ff9500]" />,
      label: "Predicted Lineup",
    },
    notPublished: {
      bg: "rgba(234,25,85,0.1)",
      icon: <WarningCircle size={20} className="text-[#ea1955]" />,
      label: "Official lineup not published",
    },
    unavailable: {
      bg: "rgba(234,25,85,0.1)",
      icon: <WarningCircle size={20} className="text-[#ea1955]" />,
      label: "Lineup not available yet",
    },
  }[variant];
  return (
    <div
      className={`flex items-center justify-center gap-2 rounded-[8px] px-3 py-2 h-[32px] ${
        // The tint is translucent, so a pinned banner blurs what scrolls beneath it.
        sticky ? "sticky top-2 z-20 backdrop-blur-md [-webkit-backdrop-filter:blur(12px)]" : ""
      }`}
      style={{ background: cfg.bg }}
    >
      {cfg.icon}
      <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#f1f9ff]">
        {cfg.label}
      </span>
    </div>
  );
};

/**
 * One half of the pitch when that side has no XI at all (`source: 'none'`).
 * The sides fall back independently, so the other half can still be real.
 */
const PitchHalfUnavailable = ({ team, onTop }: { team: string; onTop: boolean }) => (
  <div
    className="absolute left-[19px] right-[19px] flex flex-col items-center gap-1.5 text-center"
    style={onTop ? { top: "22%" } : { bottom: "22%" }}
  >
    <Ghost size={28} className="text-[#9fbad4]" />
    <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4]">
      No lineup for {team}
    </span>
  </div>
);

/**
 * Per-side provenance, tolerating a backend that predates `home/awaySource`:
 * infer from the arrays and the banner rather than crashing or lying.
 */
const resolveLineupSource = (
  raw: MatchLineupSource | undefined,
  players: MatchLineupPlayer[] | undefined,
  status: MatchLineupResponse["status"],
): MatchLineupSource => {
  if (raw === "official" || raw === "previous_match" || raw === "none") return raw;
  if ((players?.length ?? 0) === 0) return "none";
  return status === "confirmed" ? "official" : "previous_match";
};

// ——— Stat tab row (Figma 1948:1994) ———
const LineupStatTabs = ({
  active,
  onChange,
}: {
  active: LineupStat;
  onChange: (s: LineupStat) => void;
}) => (
  <div className="hide-scrollbar flex items-center gap-[10px] overflow-x-auto overscroll-x-contain">
    {LINEUP_STATS.map((s) => {
      const isActive = s === active;
      return (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className="flex items-center justify-center h-[32px] px-2 rounded-[8px] whitespace-nowrap flex-shrink-0 transition-colors"
          style={{ background: isActive ? "#00e676" : "transparent" }}
        >
          <span
            className={`font-oxanium text-[12px] leading-[16px] ${
              isActive ? "font-semibold text-[#0b151f]" : "font-normal text-[#9fbad4]"
            }`}
          >
            {s}
          </span>
        </button>
      );
    })}
  </div>
);

// ——— On-pitch team header (Figma home 1350:1562 / away 1350:1809) ———
const PitchTeamHeader = ({
  side,
  logo,
  team,
  formation,
  attackDirection,
  standIn = false,
}: {
  side: PitchSide;
  logo?: string | null;
  team: string;
  formation?: string | null;
  /**
   * Which way this team attacks. "down" ⇒ they occupy the top half, so the
   * header sits at the top; "up" ⇒ bottom. Falls back to the side's default.
   */
  attackDirection?: MatchLineupTeam["attackDirection"];
  /**
   * This half shows the team's previous-match XI rather than this fixture's
   * official one. The sides resolve independently, so the marker is per-half
   * and not implied by the overall banner.
   */
  standIn?: boolean;
}) => {
  const color = side === "home" ? "#00e676" : "#00cfff";
  const direction = attackDirection ?? (side === "home" ? "down" : "up");
  const onTop = direction === "down";
  return (
    <div
      className="absolute left-[19px] right-[19px] flex items-center justify-between h-[36px]"
      style={onTop ? { top: 10 } : { bottom: 10 }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-[12px] h-[12px] rounded-full flex-shrink-0"
          style={{ background: color }}
        />
        <div className="w-9 h-9 flex items-center justify-center flex-shrink-0">
          <Asset
            asset={logo}
            alt={`${team} crest`}
            className="w-[32px] h-[32px] object-contain"
            fallbackClassName="text-[24px] leading-none"
          />
        </div>
        <span className="font-oxanium font-normal text-[16px] leading-[24px] text-[#f1f9ff] truncate">
          {team}
        </span>
        {standIn && (
          <span
            className="flex-shrink-0 rounded-[4px] px-[6px] py-[1px] font-oxanium font-semibold text-[9px] leading-[14px] uppercase tracking-[0.4px] text-[#ff9500]"
            style={{ background: "rgba(255,149,0,0.15)" }}
          >
            Last match
          </span>
        )}
      </div>
      {formation && (
        <div className="flex items-center gap-2 flex-shrink-0" style={{ color }}>
          <span className="font-oxanium font-semibold text-[16px] leading-[24px]">
            {formation}
          </span>
          <span
            className="font-oxanium font-bold text-[20px] leading-none"
            aria-label={`Attacking ${direction}`}
          >
            {direction === "down" ? "↓" : "↑"}
          </span>
        </div>
      )}
    </div>
  );
};

// ——— Pitch Player Marker (Figma 1971:2808 / live 1996:5723) ———
const PitchPlayer = ({
  photo,
  number,
  name,
  statLabel,
  rating,
  events,
  leftPct,
  topPct,
}: {
  photo?: string | null;
  number: number;
  name: string;
  statLabel: string | null;
  rating?: MatchLineupRating | null;
  events?: MatchLineupPlayerEvents;
  leftPct: number; // 0-100
  topPct: number; // 0-100
}) => (
  <div
    className="absolute flex flex-col items-center"
    style={{
      left: `${leftPct}%`,
      top: `${topPct}%`,
      transform: "translate(-50%, -50%)",
    }}
  >
    <div className="relative w-[48px] h-[52px]">
      <div className="absolute left-[4px] top-[4px]">
        <PlayerAvatar photo={photo} name={name} size={40} />
      </div>
      <PlayerEventBadges events={events} />
      {statLabel && (
        <div className="absolute left-1/2 -translate-x-1/2 top-[34px]">
          <StatPill value={statLabel} rating={rating} />
        </div>
      )}
    </div>
    <div className="flex items-center justify-center gap-[2px] max-w-[64px]">
      <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#9fbad4]">
        {number}
      </span>
      <span className="font-oxanium font-semibold text-[10px] leading-[10px] tracking-[0.2px] text-[#f1f9ff] truncate">
        {name}
      </span>
    </div>
  </div>
);

// ——— Vertical Pitch SVG (Figma 1996:5014 "Layer_1") ———
// The markings are one filled outline exported from the design, drawn in its own
// 323.89×822.89 space and inset inside the 358×940 pitch the way Figma places it.
// Percentage insets keep those proportions at any width, so the circle stays a
// circle — the parent locks the 358/940 aspect ratio.
const PITCH_MARKINGS_PATH =
  "M0 0V822.89H323.89V0H0ZM63.07 72.67V2.89H103.74V38.68H220.15V2.89H260.82V72.67H63.07ZM198.71 74.84C191.49 88.56 177.22 97.33 161.78 97.33C146.34 97.33 132.15 88.73 124.85 74.84H198.71ZM105.91 2.89H217.98V36.52H105.91V2.89ZM60.9 2.89V74.84H122.59C130.08 89.95 145.09 99.33 161.79 99.33C178.49 99.33 193.58 89.75 200.98 74.84H262.99V2.89H321V409.38H206.2C205.44 385.33 185.89 366 161.95 366C138.01 366 118.46 385.33 117.7 409.38H2.89V2.89H60.9ZM158.68 412.27C159.23 413.55 160.49 414.44 161.95 414.44C163.41 414.44 164.67 413.55 165.22 412.27H203.31C202.55 434.73 184.3 452.76 161.95 452.76C139.6 452.76 121.35 434.72 120.59 412.27H158.68ZM165.22 409.38C164.67 408.1 163.41 407.21 161.95 407.21C160.49 407.21 159.23 408.1 158.68 409.38H120.59C121.35 386.92 139.6 368.89 161.95 368.89C184.3 368.89 202.55 386.93 203.31 409.38H165.22ZM260.83 750.53V820H220.16V784.36H103.74V820H63.07V750.53H260.82H260.83ZM124.57 748.36C131.81 734.79 145.64 726.44 161.22 726.44C176.8 726.44 190.46 734.8 197.84 748.36H124.56H124.57ZM217.99 820H105.91V786.53H217.98V820H217.99ZM263 820V748.36H200.1C192.51 733.6 177.69 724.44 161.21 724.44C144.73 724.44 129.76 733.58 122.32 748.36H60.9V820H2.89V412.28H117.7C118.46 436.33 138.01 455.66 161.95 455.66C185.89 455.66 205.44 436.33 206.2 412.28H321V820H262.99H263Z";

const PitchSVG = () => (
  <svg
    viewBox="0 0 323.89 822.89"
    preserveAspectRatio="none"
    className="absolute pointer-events-none"
    style={{
      // 18/358, 59/940, 323.89/358, 822.89/940
      left: "5.0279%",
      top: "6.2766%",
      width: "90.4721%",
      height: "87.5415%",
    }}
  >
    <path d={PITCH_MARKINGS_PATH} fill="#F1F9FF" fillOpacity="0.2" />
  </svg>
);

// ——— Team toggle: pick which team's coach/bench/injuries to show (Figma 1350:1576) ———
const TeamToggle = ({
  homeLogo,
  awayLogo,
  homeTeam,
  awayTeam,
  selected,
  onChange,
}: {
  homeLogo?: string | null;
  awayLogo?: string | null;
  homeTeam: string;
  awayTeam: string;
  selected: PitchSide;
  onChange: (s: PitchSide) => void;
}) => {
  const segments = [
    { side: "home" as const, logo: homeLogo, team: homeTeam, color: "#00e676" },
    { side: "away" as const, logo: awayLogo, team: awayTeam, color: "#00cfff" },
  ];
  return (
    <div
      className="flex h-[36px] rounded-[10px] p-[1px] gap-[2px]"
      style={{ background: "rgba(241,249,255,0.07)" }}
    >
      {segments.map(({ side, logo, team, color }) => {
        const isActive = selected === side;
        return (
          <button
            key={side}
            type="button"
            aria-label={`Show ${team} lineup`}
            aria-pressed={isActive}
            onClick={() => onChange(side)}
            className="flex-1 flex items-center justify-center rounded-[8px] transition-colors"
            style={{ background: isActive ? color : "transparent" }}
          >
            <Asset
              asset={logo}
              alt={`${team} crest`}
              className="w-[30px] h-[30px] object-contain"
              fallbackClassName="text-[22px] leading-none"
            />
          </button>
        );
      })}
    </div>
  );
};

// ——— Injury / suspension marker (Figma 1958:2398 / 1965:2621) ———
const UnavailabilityIcon = ({ kind }: { kind: "injury" | "suspension" }) =>
  kind === "injury" ? (
    <span className="flex items-center justify-center w-4 h-4 rounded-[4px] bg-[#f1f9ff] flex-shrink-0">
      <FirstAid size={12} weight="fill" className="text-[#071019]" />
    </span>
  ) : (
    <span className="w-[11px] h-4 rounded-[1px] bg-[#ea1955] rotate-[15deg] flex-shrink-0" />
  );

// ——— Shared bench / absence / substitution row shell (Figma 1965:2459) ———
const LineupRow = ({
  photo,
  name,
  number,
  badge,
  subtitle,
  value,
  rating,
}: {
  photo?: string | null;
  name: string;
  number?: number | null;
  badge?: React.ReactNode;
  subtitle?: string | null;
  value?: string | null;
  rating?: MatchLineupRating | null;
}) => (
  <div className="flex items-center justify-between h-[48px]">
    <div className="flex items-center gap-2 min-w-0">
      <PlayerAvatar photo={photo ?? undefined} name={name} size={40} />
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-[6px]">
          <span className="w-5 text-center font-oxanium font-normal text-[14px] leading-[22px] text-[#9fbad4]">
            {number ?? ""}
          </span>
          <span className="font-oxanium font-normal text-[14px] leading-[22px] text-[#f1f9ff] truncate">
            {name}
          </span>
        </div>
        {(badge || subtitle) && (
          <div className="flex items-center gap-[6px]">
            {badge}
            {subtitle && (
              <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4] truncate">
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
    {value && <StatPill value={value} rating={rating} />}
  </div>
);

// ——— Bench player row ———
// Bench players who came on carry `subbedInMinute`; annotate them so the bench
// list still reads correctly once a match is under way.
const BenchPlayerRow = ({ player, stat }: { player: MatchLineupPlayer; stat: LineupStat }) => {
  const cameOn = player.events?.subbedInMinute;
  const wentOff = player.events?.subbedOutMinute;
  const parts = [positionText(player)];
  if (cameOn != null) parts.push(`on ${cameOn}'`);
  if (wentOff != null) parts.push(`off ${wentOff}'`);
  return (
    <LineupRow
      photo={player.photo}
      name={player.name}
      number={player.number}
      badge={cameOn != null ? <SubstitutionIcon direction="in" /> : undefined}
      subtitle={parts.join(" · ")}
      value={playerStatValue(player, stat)}
      rating={player.rating}
    />
  );
};

// ——— Substitution row: the pair, keyed off the minute (Figma 1965:2691) ———
const SubstitutionRow = ({ sub }: { sub: LineupSubstitution }) => (
  <div className="flex items-center justify-between h-[48px] gap-2">
    <div className="flex flex-col min-w-0 gap-[2px]">
      <div className="flex items-center gap-[6px] min-w-0">
        <SubstitutionIcon direction="in" />
        <span className="font-oxanium font-normal text-[14px] leading-[22px] text-[#f1f9ff] truncate">
          {sub.playerIn.name}
        </span>
      </div>
      <div className="flex items-center gap-[6px] min-w-0">
        <SubstitutionIcon direction="out" />
        <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4] truncate">
          {sub.playerOut.name}
        </span>
      </div>
    </div>
    {sub.minute != null && (
      <span className="font-oxanium font-semibold text-[12px] leading-[18px] text-[#9fbad4] flex-shrink-0">
        {sub.minute}'
      </span>
    )}
  </div>
);

// ——— Injury / suspension row ———
const AbsenceRow = ({ absence, stat }: { absence: MatchLineupAbsence; stat: LineupStat }) => (
  <LineupRow
    photo={absence.photo}
    name={absence.name}
    number={absence.number}
    badge={<UnavailabilityIcon kind={absence.type} />}
    // The reason ("Thigh Injury", "Red Card") is more useful than the bare
    // position here, so prefer it and fall back to the position.
    subtitle={absence.reason ?? absence.position ?? null}
    value={stat === "Performance" && absence.rating ? absence.rating.value.toFixed(1) : null}
    rating={absence.rating}
  />
);

// ——— Coach + bench + injuries panel for the selected team (Figma 1958:2336) ———
const LineupSection = ({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}) => {
  if (count === 0) return null;
  return (
    <div className="px-3 space-y-2">
      <div className="space-y-[6px]">
        <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4]">
          {label}
        </span>
        <div className="h-[1px] w-full" style={{ background: "rgba(241,249,255,0.07)" }} />
      </div>
      {children}
    </div>
  );
};

const LineupTeamPanel = ({
  coach,
  substitutions,
  bench,
  absences,
  stat,
}: {
  coach?: MatchLineupResponse["homeCoach"];
  substitutions: LineupSubstitution[];
  bench: MatchLineupPlayer[];
  absences: MatchLineupAbsence[];
  stat: LineupStat;
}) => (
  <div
    className="rounded-[10px] px-3 py-2 space-y-3"
    style={{ background: "#0b151f", border: "0.5px solid rgba(241,249,255,0.07)" }}
  >
    {/* Coach */}
    <div className="flex items-center gap-2 pr-2">
      <PlayerAvatar photo={coach?.photo} name={coach?.name ?? "Coach"} size={40} />
      <div className="flex flex-col">
        <span className="font-oxanium font-normal text-[14px] leading-[22px] text-[#f1f9ff]">
          {coach?.name ?? "—"}
        </span>
        <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4]">
          Coach
        </span>
      </div>
    </div>
    <LineupSection label="Substitutions" count={substitutions.length}>
      {substitutions.map((s, i) => (
        <SubstitutionRow
          key={`${s.minute ?? "?"}-${s.playerIn.id ?? s.playerIn.name}-${s.playerOut.id ?? s.playerOut.name}-${i}`}
          sub={s}
        />
      ))}
    </LineupSection>
    <LineupSection label="Bench" count={bench.length}>
      {bench.map((p) => (
        <BenchPlayerRow key={lineupPlayerKey(p)} player={p} stat={stat} />
      ))}
    </LineupSection>
    <LineupSection label="Injuries & Suspensions" count={absences.length}>
      {absences.map((a, i) => (
        <AbsenceRow key={a.playerId ?? `${a.name}-${i}`} absence={a} stat={stat} />
      ))}
    </LineupSection>
  </div>
);

// ——— Lineup Tab (Figma 1350:1560) ———
// Vertical pitch: home occupies the top half (attacking down), away the bottom.
export const LineupTab = ({
  match,
  lineupData,
  isLoading,
  error,
  onRetry,
}: {
  match: Match;
  lineupData?: MatchLineupResponse;
  isLoading: boolean;
  /** Set when the lineup request failed and there is no earlier payload to show. */
  error?: unknown;
  onRetry?: () => void;
}) => {
  const [stat, setStat] = useState<LineupStat>("Performance");
  const [team, setTeam] = useState<PitchSide>("home");

  if (isLoading) {
    return (
      <div className="text-center p-4 text-[#9FBAD4] font-oxanium text-[12px]">
        Loading lineup...
      </div>
    );
  }

  const hasLineup =
    !!lineupData &&
    ((lineupData.homeLineup?.length ?? 0) > 0 || (lineupData.awayLineup?.length ?? 0) > 0);

  // A 503 means the match exists but its stored data could not be read — a retryable
  // fault, not "no lineup". A 404 stays the plain empty state.
  if (!hasLineup && error && !isNotFound(error)) {
    return (
      <div className="flex flex-col items-center gap-4 px-4 py-8">
        <p className="font-oxanium text-[14px] leading-[22px] text-[#9fbad4] text-center">
          Couldn't load the lineup. Try again in a moment.
        </p>
        {onRetry && (
          <button
            onClick={onRetry}
            className="px-6 py-2.5 rounded-xl bg-goalfi-neon-green text-black text-sm font-bold"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (!hasLineup) {
    // Empty state (Figma 1979:3058): banner + ghost + reassuring copy.
    return (
      <div className="flex flex-col items-center gap-12 px-4">
        <LineupStatusBanner variant="unavailable" />
        <div className="flex flex-col items-center gap-3">
          <Ghost size={36} className="text-[#9fbad4]" />
          <p className="font-oxanium font-normal text-[16px] leading-[24px] text-[#9fbad4] text-center max-w-[234px]">
            The players are still a mystery
          </p>
        </div>
      </div>
    );
  }

  const data = lineupData!;
  const selHome = team === "home";
  const coach = selHome ? data.homeCoach : data.awayCoach;
  const substitutions = (selHome ? data.homeSubstitutions : data.awaySubstitutions) ?? [];
  const bench = (selHome ? data.homeBench : data.awayBench) ?? [];
  const absences = (selHome ? data.homeAbsences : data.awayAbsences) ?? [];

  // The lineup payload carries its own team identity; prefer it over the match
  // summary (it is the same source as the players) and fall back per-field.
  const homeName = data.homeTeam?.name || match.homeTeam;
  const awayName = data.awayTeam?.name || match.awayTeam;
  const homeLogo = data.homeTeam?.logo ?? match.homelogo;
  const awayLogo = data.awayTeam?.logo ?? match.awayLogo;
  // `home/awayFormation` are deprecated duplicates of the team-level field.
  const homeFormation = data.homeTeam?.formation ?? data.homeFormation;
  const awayFormation = data.awayTeam?.formation ?? data.awayFormation;
  // Keep the pitch halves and the direction arrows consistent: the team
  // attacking "down" is the one drawn in the top half.
  const homeOnTop = (data.homeTeam?.attackDirection ?? "down") === "down";

  // Each side resolves independently upstream, so provenance is per half: one
  // team can be official while the other is a previous-match stand-in.
  const homeSource = resolveLineupSource(data.homeSource, data.homeLineup, data.status);
  const awaySource = resolveLineupSource(data.awaySource, data.awayLineup, data.status);
  const selectedSource = selHome ? homeSource : awaySource;

  return (
    <div className="space-y-4">
      {/*
        Three distinct claims, and they must not be conflated:
        `confirmed`   — this fixture's real XI.
        `probable`    — not kicked off; a previous-match XI is a real prediction.
        `unavailable` — kicked off, and upstream never published an XI. A
                        stand-in for missing data, so never "Predicted".
        An unrecognised status falls through to the cautious label rather than
        claiming the lineup is confirmed.
      */}
      {data.status === "confirmed" ? (
        <LineupStatusBanner variant="confirmed" />
      ) : data.status === "probable" ? (
        <>
          {/* A fragment, so the banner's sticky range is the whole tab, not this block. */}
          <LineupStatusBanner variant="predicted" sticky />
          <span className="!mt-1 block font-oxanium font-normal text-[11px] leading-[16px] text-[#9fbad4] text-center">
            Predicted — based on last match
          </span>
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <LineupStatusBanner variant="notPublished" />
          <span className="font-oxanium font-normal text-[11px] leading-[16px] text-[#9fbad4] text-center">
            Showing last match XI
          </span>
        </div>
      )}

      <LineupStatTabs active={stat} onChange={setStat} />

      {/* Vertical pitch with both teams */}
      <div
        className="relative rounded-[14px] overflow-hidden"
        style={{
          background: "linear-gradient(to bottom, #234335 0%, #266848 50%, #234335 100%)",
          aspectRatio: "358 / 940",
        }}
      >
        <PitchSVG />
        <PitchTeamHeader
          side="home"
          logo={homeLogo}
          team={homeName}
          formation={homeFormation}
          attackDirection={data.homeTeam?.attackDirection}
          standIn={homeSource === "previous_match"}
        />
        {homeSource === "none" && <PitchHalfUnavailable team={homeName} onTop={homeOnTop} />}
        {getPlayerPositions(data.homeLineup, homeOnTop).map((pos) => (
          <PitchPlayer
            key={`h-${lineupPlayerKey(pos.player)}`}
            photo={pos.player.photo}
            number={pos.player.number}
            name={pos.player.name}
            statLabel={playerStatValue(pos.player, stat)}
            rating={pos.player.rating}
            events={pos.player.events}
            leftPct={(pos.x / 390) * 100}
            topPct={(pos.y / 300) * 100}
          />
        ))}
        {awaySource === "none" && <PitchHalfUnavailable team={awayName} onTop={!homeOnTop} />}
        {getPlayerPositions(data.awayLineup, !homeOnTop).map((pos) => (
          <PitchPlayer
            key={`a-${lineupPlayerKey(pos.player)}`}
            photo={pos.player.photo}
            number={pos.player.number}
            name={pos.player.name}
            statLabel={playerStatValue(pos.player, stat)}
            rating={pos.player.rating}
            events={pos.player.events}
            leftPct={(pos.x / 390) * 100}
            topPct={(pos.y / 300) * 100}
          />
        ))}
        <PitchTeamHeader
          side="away"
          logo={awayLogo}
          team={awayName}
          formation={awayFormation}
          attackDirection={data.awayTeam?.attackDirection}
          standIn={awaySource === "previous_match"}
        />
      </div>

      <TeamToggle
        homeLogo={homeLogo}
        awayLogo={awayLogo}
        homeTeam={homeName}
        awayTeam={awayName}
        selected={team}
        onChange={setTeam}
      />

      {/*
        Only the XI and bench are stand-ins for a `previous_match` side — the
        substitution and absence blocks describe this fixture either way, so the
        note is deliberately narrow about which rows are not this match's.
      */}
      {selectedSource === "previous_match" && (
        <span className="block font-oxanium font-normal text-[11px] leading-[16px] text-[#9fbad4]">
          Bench shown is from {selHome ? homeName : awayName}'s last match.
        </span>
      )}

      <LineupTeamPanel
        coach={coach}
        substitutions={substitutions}
        bench={bench}
        absences={absences}
        stat={stat}
      />
    </div>
  );
};

// ——— Section Header ———
const SectionHeader = ({ title, pct }: { title: string; pct: string }) => (
  <div className="flex items-center gap-2 h-[25px] px-[14px] mb-[-0.5px]">
    <span className="font-oxanium font-semibold text-[12px] tracking-[0.6px] uppercase"
      style={{ background: "linear-gradient(90deg, #00E676, #00CFFF)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
      {title}
    </span>
    <span className="font-oxanium font-semibold text-[12px] text-[#D4FF00] tracking-[0.6px] uppercase">
      {pct}
    </span>
    <div className="flex-1 h-[1px]" style={{ background: "rgba(0,230,118,0.1)" }} />
  </div>
);

// ——— Match Detail ———
const isNotFound = (error: unknown) => error instanceof ApiHttpError && error.status === 404;

const MatchDetailView = ({
  matchId,
  onBack,
  initialSubTab = "Analysis",
}: {
  matchId: string;
  onBack: () => void;
  initialSubTab?: string;
}) => {
  const {
    positionsFor,
    settledFor,
    isLoaded: positionsLoaded,
    isError: positionsFailed,
    refetch: refetchPositions,
  } = useMatchPositions();
  const matches = useAppStore((s) => s.matches);
  const openDrawer = useAppStore((s) => s.openDrawer);
  const setRulesModalOpen = useAppStore((s) => s.setRulesModalOpen);
  const favoritedTeamIds = useAppStore((s) => s.favoritedTeamIds);
  const followedTeams = useAppStore((s) => s.followedTeams);
  const addFavoriteTeam = useAppStore((s) => s.addFavoriteTeam);
  const removeFavoriteTeam = useAppStore((s) => s.removeFavoriteTeam);
  const favoritedMatchIds = useAppStore((s) => s.favoritedMatchIds);
  const addFavoriteMatch = useAppStore((s) => s.addFavoriteMatch);
  const removeFavoriteMatch = useAppStore((s) => s.removeFavoriteMatch);
  const showToast = useAppStore((s) => s.showToast);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const preferredTimezone = useAppStore((s) => s.preferredTimezone);
  const storedMatch = matches.find((m) => m.id === matchId);
  // The store only holds the selected day's list: a settled bet from last week, a leg kicking off
  // tomorrow or anything under the Live filter is not in it, so fetch that one match directly.
  const fetchedMatch = useQuery({
    queryKey: ["matchDetail", matchId],
    queryFn: () => getMatchData(matchId, preferredTimezone),
    enabled: !storedMatch,
    refetchInterval: 30_000,
    retry: (failures, error) => !isNotFound(error) && failures < 2,
  });
  const match = storedMatch ?? fetchedMatch.data;
  // Lock the markets on the same 1 Hz clock as the countdown, not on the next 30s list poll.
  useNowDerived(() => (match ? isBettingClosed(match) : false));
  const [subTab, setSubTab] = useState<string>(initialSubTab);
  // Arriving from an Active Bets header lands on My Positions, not the top of the tab.
  useEffect(() => {
    if (initialSubTab !== "Market") return;
    document.getElementById(MY_POSITIONS_ANCHOR)?.scrollIntoView({ block: "start" });
  }, [initialSubTab]);
  const subTabs = MATCH_DETAIL_SUBTABS;
  const subTabSwipe = useHorizontalSwipe<string>({
    items: subTabs,
    active: subTab,
    onChange: setSubTab,
  });
  const { data: lineupData, isLoading: isLineupLoading, error: lineupError, refetch: refetchLineup } = useQuery({
    queryKey: ['matchLineup', matchId],
    queryFn: () => getMatchLineup(matchId),
    enabled: subTab === "Lineup",
    refetchInterval: 10000,
  });

  if (!match && fetchedMatch.isPending) {
    return (
      <div className="min-h-screen bg-[#071019] flex flex-col">
        <div className="flex items-center gap-1.5 px-4 py-4">
          <button onClick={onBack} className="flex items-center gap-1.5">
            <ChevronLeft className="w-[18px] h-[18px] text-[#F1F9FF]" />
            <span className="font-oxanium font-semibold text-[12px] text-[#F1F9FF]">Matches</span>
          </button>
        </div>
        <p role="status" className="mx-4 mt-4 text-xs text-muted-foreground">Loading match…</p>
      </div>
    );
  }

  if (!match) {
    // A real 404 means the match does not exist; anything else is a transient failure worth retrying.
    const missing = isNotFound(fetchedMatch.error);
    return (
      <div className="min-h-screen bg-[#071019] flex flex-col">
        <div className="flex items-center gap-1.5 px-4 py-4">
          <button onClick={onBack} className="flex items-center gap-1.5">
            <ChevronLeft className="w-[18px] h-[18px] text-[#F1F9FF]" />
            <span className="font-oxanium font-semibold text-[12px] text-[#F1F9FF]">Matches</span>
          </button>
        </div>
        <div className="mx-4 mt-4 rounded-2xl border border-goalfi-warning-red/30 p-5"
          style={{ background: "rgba(239,68,68,0.06)" }}>
          <p className="text-sm font-bold text-foreground">
            {missing ? "Match details unavailable" : "Couldn't load this match"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
            {missing
              ? "We couldn't find this match. It may have been removed."
              : "Something went wrong loading this match. Check your connection and try again."}
          </p>
          {!missing && (
            <button
              onClick={() => void fetchedMatch.refetch()}
              className="mt-4 w-full py-2.5 rounded-xl bg-goalfi-neon-green text-black text-sm font-bold"
            >
              Retry
            </button>
          )}
          <button
            onClick={onBack}
            className="mt-4 w-full py-2.5 rounded-xl bg-goalfi-neon-green text-black text-sm font-bold"
          >
            Back to matches
          </button>
        </div>
      </div>
    );
  }

  const live = isActuallyLive(match);
  const ended = isMatchEnded(match);
  const status = getMatchStatusInfo(match);
  const finished = isMatchFinished(match);

  // The 5D engine publishes its own expected-strength pair; the radar average is
  // only a stand-in for older payloads that don't carry it.
  const homeStrength = match.strengthScore
    ? formatStrength(match.strengthScore.home)
    : safeAvg(match.radarHome);
  const awayStrength = match.strengthScore
    ? formatStrength(match.strengthScore.away)
    : safeAvg(match.radarAway);
  const aiSummary = match.aiSummary?.trim() ?? "";

  return (
    <div className="h-full bg-[#071019] flex flex-col overflow-hidden">
      {/* ── Non-scrolling header + tabs ── */}
      <div className="flex-shrink-0">
      {/* ── Persistent Header ── */}
      <div className="relative overflow-hidden">
        {/* Background image */}
        <img
          src={MATCH_BG}
          alt="match background"
          width={1024}
          height={571}
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: "scale(1.05)" }}
        />
        {/* Gradient overlay */}
        <div className="absolute inset-0"
          style={{ background: "linear-gradient(to bottom, rgba(11,21,31,0.70) 0%, rgba(7,16,25,0.92) 100%)" }} />

        {/*
          Top row (Figma 2221:6014). The shipped row was the older revision:
          a 12px back label, and a bare star sitting *before* the league pill.
          The design puts the pill first and boxes the star like every other
          favourite toggle in the app.
        */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] h-[51px]">
          <button onClick={onBack} className="flex items-center gap-[4px]">
            <ChevronLeft className="w-[18px] h-[18px] text-[#F1F9FF]" />
            <span className="font-oxanium font-semibold text-[14px] leading-[22px] text-[#F1F9FF]">Matches</span>
          </button>
          <div className="flex items-center gap-1">
            <span
              className="flex h-6 items-center rounded-[4px] px-[13px] font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#00E676]"
              style={{ background: "rgba(241,249,255,0.07)", backdropFilter: "blur(2px)" }}
            >
              {match.league}
            </span>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                if (!isAuthenticated) {
                  showToast("Sign in to save your follows", { variant: "auth" });
                  return;
                }
                const isFav = favoritedMatchIds.includes(match.id);
                try {
                  if (isFav) {
                    await deleteFavoriteMatch(match.id);
                    removeFavoriteMatch(match.id);
                    showToast("Removed from favorites", { variant: "info" });
                  } else {
                    await putFavoriteMatch(match.id);
                    addFavoriteMatch(match.id);
                    showToast("Match added to favorites", { variant: "confirm" });
                  }
                } catch {
                  showToast("Failed", { variant: "error" });
                }
              }}
              className={`relative before:absolute before:-inset-[10px] before:content-[''] flex size-6 items-center justify-center rounded-[4.8px] bg-[#0b151f] ${
                favoritedMatchIds.includes(match.id) ? "border border-[#FFF944]" : ""
              }`}
              style={
                favoritedMatchIds.includes(match.id)
                  ? undefined
                  : { border: "0.6px solid rgba(241,249,255,0.2)" }
              }
              aria-label="Favorite match"
            >
              <Star
                className={`size-[13px] ${favoritedMatchIds.includes(match.id) ? "text-[#FFF944] fill-[#FFF944]" : "text-[#9FBAD4]"}`}
                strokeWidth={1.5}
              />
            </button>
          </div>
        </div>

        {/* Teams + Score */}
        <div className="relative z-10 flex items-center justify-between px-5 h-[127px]">
          {/* Home */}
          <div className="flex flex-col items-center gap-1.5 w-[113px]">
            <div className="relative size-14 flex items-center justify-center">
              <div
                className="size-14 overflow-hidden rounded-[9.33px] flex items-center justify-center"
                style={{ backdropFilter: "blur(2.33px)" }}
              >
                <Asset asset={match.homelogo} alt={`${match.homeTeam} logo`}
                  className="size-[51px] object-contain" fallbackClassName="text-3xl" />
              </div>
              {(() => {
                const homeTeamId = match.homeTeamId ?? match.homeTeam;
                const isHomeFav = favoritedTeamIds.includes(homeTeamId) || followedTeams.includes(match.homeTeam);
                return (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!isAuthenticated) {
                        showToast("Sign in to save your follows", { variant: "auth" });
                        return;
                      }
                      if (isHomeFav) {
                        try {
                          await deleteFavoriteTeam(homeTeamId);
                          removeFavoriteTeam(homeTeamId);
                        } catch (err) {
                          console.error("Failed to remove favorite", err);
                        }
                      } else {
                        try {
                          await putFavoriteTeam(homeTeamId);
                          addFavoriteTeam(homeTeamId);
                          showToast("Team added to favorites");
                        } catch (err) {
                          console.error("Failed to add favorite", err);
                        }
                      }
                    }}
                    className={`absolute -top-4 -right-2 flex size-6 items-center justify-center rounded-[4.8px] bg-[#0b151f] ${
                      isHomeFav ? "border border-[#FFF944]" : ""
                    }`}
                    style={!isHomeFav ? { border: "0.5px solid rgba(241,249,255,0.2)" } : undefined}
                  >
                    <Star
                      className={`size-[13px] ${
                        isHomeFav ? "text-[#FFF944] fill-[#FFF944]" : "text-[#9FBAD4]"
                      }`}
                    />
                  </button>
                );
              })()}
            </div>
            <span className="font-oxanium font-semibold text-[12px] leading-[16px] text-[#F1F9FF] text-center">{match.homeTeam}</span>
            <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#00E676]">⦁ Home</span>
          </div>

          {/* Score / Status */}
          <div className="flex flex-col items-center justify-end h-[93px] w-[100px] gap-4">
            <div className="flex items-center gap-2">
              <span className="font-oxanium font-bold text-[32px] leading-9 text-[#F1F9FF]">
                {status.showScore ? match.homeScore : "–"}
              </span>
              <div className="flex flex-col items-center gap-4">
                <span className="font-oxanium font-semibold text-[12px] text-[#9FBAD4] uppercase tracking-[0.6px]">—</span>
              </div>
              <span className="font-oxanium font-bold text-[32px] leading-9 text-[#F1F9FF]">
                {status.showScore ? match.awayScore : "–"}
              </span>
            </div>
            {live ? (
              <div className="flex items-center gap-[3px]">
                <span className="w-[6px] h-[6px] rounded-full bg-[#EA1955]" />
                <span className="font-oxanium font-semibold text-[10px] text-[#EA1955] tracking-[0.2px]">
                  LIVE {match.status.elapsed ?? match.minute}'
                </span>
              </div>
            ) : status.category === "finished" ? (
              <span className="font-oxanium font-semibold text-[10px] text-[#9FBAD4] tracking-[0.2px]">FT</span>
            ) : status.category === "scheduled" ? (
              <PrematchKickoffBadge match={match} timezone={preferredTimezone} />
            ) : (
              <span className="font-oxanium font-semibold text-[10px] text-[#EA1955] tracking-[0.2px]">{status.badge}</span>
            )}
          </div>

          {/* Away */}
          <div className="flex flex-col items-center gap-1.5 w-[113px]">
            <div className="relative size-14 flex items-center justify-center">
              <div
                className="size-14 overflow-hidden rounded-[9.33px] flex items-center justify-center"
                style={{ backdropFilter: "blur(2.33px)" }}
              >
                <Asset asset={match.awayLogo} alt={`${match.awayTeam} logo`}
                  className="size-[51px] object-contain" fallbackClassName="text-3xl" />
              </div>
              {(() => {
                const awayTeamId = match.awayTeamId ?? match.awayTeam;
                const isAwayFav = favoritedTeamIds.includes(awayTeamId) || followedTeams.includes(match.awayTeam);
                return (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!isAuthenticated) {
                        showToast("Sign in to save your follows", { variant: "auth" });
                        return;
                      }
                      if (isAwayFav) {
                        try {
                          await deleteFavoriteTeam(awayTeamId);
                          removeFavoriteTeam(awayTeamId);
                        } catch (err) {
                          console.error("Failed to remove favorite", err);
                        }
                      } else {
                        try {
                          await putFavoriteTeam(awayTeamId);
                          addFavoriteTeam(awayTeamId);
                          showToast("Team added to favorites");
                        } catch (err) {
                          console.error("Failed to add favorite", err);
                        }
                      }
                    }}
                    className={`absolute -top-4 -right-2 flex size-6 items-center justify-center rounded-[4.8px] bg-[#0b151f] ${
                      isAwayFav ? "border border-[#FFF944]" : ""
                    }`}
                    style={!isAwayFav ? { border: "0.5px solid rgba(241,249,255,0.2)" } : undefined}
                  >
                    <Star
                      className={`size-[13px] ${
                        isAwayFav ? "text-[#FFF944] fill-[#FFF944]" : "text-[#9FBAD4]"
                      }`}
                    />
                  </button>
                );
              })()}
            </div>
            <span className="font-oxanium font-semibold text-[12px] leading-[16px] text-[#F1F9FF] text-center">{match.awayTeam}</span>
            <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#00CFFF]">⦁ Away</span>
          </div>
        </div>

        {/*
          Footer strip (Figma 2221:6014). The new header ends on the betting-close
          strip; the Shots on Target / Possession bars were the old revision, and
          live and finished matches were still drawing them (2221:6005). Those
          stats live in the Overview tab, so the header simply stops at the score.
        */}
        {status.category === "cancelled" ||
        status.category === "postponed" ||
        status.category === "abandoned" ||
        status.category === "notplayed" ? (
          <div className="relative z-10 flex flex-col items-center py-3">
            <span className="font-oxanium font-normal text-[12px] text-[#9FBAD4] tracking-[0.2px]">
              {status.footer}
            </span>
          </div>
        ) : !live && !finished ? (
          <div className="relative z-10 flex flex-col items-center py-3">
            <PrematchBettingClosesStrip match={match} />
          </div>
        ) : null}
      </div>

      {/* ── Tabs ── */}
      <div className="bg-[#071019]">
        <div className="flex" style={{ borderBottom: "1px solid rgba(241,249,255,0.07)" }}>
          {subTabs.map((t) => {
            const isActive = subTab === t;
            return (
              <button
                key={t}
                onClick={() => setSubTab(t)}
                className="relative flex flex-1 items-center justify-center pb-3 pt-3 min-w-0"
              >
                <span className={`font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] whitespace-nowrap transition-colors ${
                  isActive ? "text-[#00E676]" : "text-[#9FBAD4]"
                }`}>
                  {t}
                </span>
                {isActive && <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-[2px] bg-[#00E676]" />}
              </button>
            );
          })}
        </div>
      </div>
      </div>{/* end flex-shrink-0 non-scrolling zone */}

      {/* ── Scrollable Tab Content ── */}
      <div
        className="flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] bg-[#071019]"
        {...subTabSwipe}
      >
      <ErrorBoundary
        resetKeys={[subTab, matchId]}
        fallbackTitle={`${subTab} tab couldn't load`}
        fallbackHint="This match detail tab hit unexpected data from the backend. You can switch tabs above or try again."
      >
      <div className="px-4 pb-28 pt-4 space-y-3">

        {/* ── OVERVIEW ── */}
        {subTab === "Overview" && <MatchOverview match={match} />}

        {/* ── LINEUP ── */}
        {subTab === "Lineup" && (
          <LineupTab
            match={match}
            lineupData={lineupData}
            isLoading={isLineupLoading}
            error={lineupError}
            onRetry={() => void refetchLineup()}
          />
        )}

        {/* ── ANALYSIS ── */}
        {subTab === "Analysis" && (
          <>
            {/* Radar + Strength Score */}
            <div className="bg-[#0b151f] rounded-[10px] px-[15px] py-[16px]"
              style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
              {/* Legend */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <div className="w-[10px] h-[10px] rounded-[2px] bg-[#00E676]" />
                  <span className="font-oxanium font-normal text-[12px] text-[#9FBAD4]">{match.homeTeam}</span>
                </div>
                <span className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">5D Power Radar</span>
                <div className="flex items-center gap-1.5">
                  <div className="w-[10px] h-[10px] rounded-[2px] bg-[#00CFFF]" />
                  <span className="font-oxanium font-normal text-[12px] text-[#9FBAD4]">{match.awayTeam}</span>
                </div>
              </div>

              <RadarChart home={match.radarHome} away={match.radarAway} />

              {/* Expected Strength Score */}
              <div className="mt-4 rounded-[14px] py-[15.5px] relative" style={{ border: "1px solid rgba(241,249,255,0.07)" }}>
                <p className="font-oxanium font-semibold text-[12px] tracking-[0.6px] uppercase text-center mb-3"
                  style={{ background: "linear-gradient(90deg, #00E676, #00CFFF)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  Expected Strength Score
                </p>
                <div className="flex items-center justify-center gap-6">
                  <div className="flex flex-col items-center gap-[3px]">
                    <span className="font-oxanium text-[10px] text-[#00E676] tracking-[0.2px]">{match.homeTeam}</span>
                    <span className="font-sans font-bold text-[42px] leading-none text-[#00E676]">{homeStrength}</span>
                  </div>
                  <span className="font-oxanium font-normal text-[20px] text-[#F1F9FF]">vs</span>
                  <div className="flex flex-col items-center gap-[3px]">
                    <span className="font-oxanium text-[10px] text-[#00CFFF] tracking-[0.2px]">{match.awayTeam}</span>
                    <span className="font-sans font-bold text-[42px] leading-none text-[#00CFFF]">{awayStrength}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* AI Summary — backend-generated briefing; hidden until one exists. */}
            {aiSummary && (
            <div className="rounded-[10px] px-[15px] py-[16px]"
              style={{ background: "linear-gradient(to bottom, rgba(0,207,255,0.1), rgba(212,255,0,0.1))", border: "0.5px solid rgba(0,207,255,0.2)" }}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[14px]">✦</span>
                <span className="font-oxanium font-semibold text-[12px] tracking-[0.6px] uppercase"
                  style={{ background: "linear-gradient(90deg, #00CFFF, #D4FF00)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  AI Summary
                </span>
              </div>
              <p className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9FBAD4] whitespace-pre-line">
                {aiSummary}
              </p>
            </div>
            )}

            {/* Stat sections — the engine's own, including its weights.

                These come off the match payload itself. The snapshot is computed while the
                fixture is still NS and then frozen, so it survives kickoff unchanged: the rows
                are "as of kickoff" readings, never live ones. The old debug endpoint this
                replaces recomputed against the upstream provider on every request and answered
                400 the moment a match started, which is why the tab used to empty out at
                exactly the point people opened it. */}
            {match.sections.length > 0 ? (
              match.sections.map((section, sectionIndex) => (
              <div key={section.key ?? section.title}>
                <SectionHeader title={section.title} pct={`${section.weight}%`} />
                <div className="bg-[#0b151f] rounded-[10px] overflow-hidden"
                  style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
                  <div className="px-[12px]">
                    {/* Column headers on first section */}
                    {sectionIndex === 0 && (
                      <div className="flex items-center h-[36px]">
                        <span className="flex-1 font-oxanium font-semibold text-[11px] text-[#00E676]">{match.homeTeam}</span>
                        <span className="w-28 text-center font-oxanium text-[11px] text-[#9FBAD4]">Stat</span>
                        <span className="flex-1 text-right font-oxanium font-semibold text-[11px] text-[#00CFFF]">{match.awayTeam}</span>
                      </div>
                    )}
                    {/* The highlight is the scorer's `advantage`, never a comparison of the two
                        strings: it compares the underlying 0-100 scores, which is the only way
                        "Fresh" vs "Tired" or "4-1-1" vs "1-1-4" can be ranked at all. `null`
                        leaves both columns neutral — an equal reading, or a row like Conditions
                        that belongs to the venue rather than to either side. */}
                    {section.rows.map((row) => (
                      <StatRow
                        key={row.key ?? row.label}
                        label={row.label}
                        home={row.home}
                        away={row.away}
                        homeGreen={row.advantage === "home"}
                        awayGreen={row.advantage === "away"}
                      />
                    ))}
                  </div>
                </div>
              </div>
              ))
            ) : (
              <div className="bg-[#0b151f] rounded-[10px] px-[15px] py-[16px]"
                style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
                <p className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
                  Dimension breakdown
                </p>
                <p className="mt-2 font-oxanium font-normal text-[12px] leading-[18px] text-[#9FBAD4]">
                  This fixture has no 5D snapshot. It is scored in the two weeks before kick-off,
                  so a match further out than that has not been read yet.
                </p>
              </div>
            )}
          </>
        )}

        {/* ── MARKET ── */}
        {subTab === "Market" && (
          <>
            {/* Match state banner */}
            <div className="rounded-[10px] flex items-center gap-3 pl-3 pr-4 py-3"
              style={{ background: status.isLive ? "rgba(255,149,0,0.1)" : status.category === "scheduled" ? "rgba(0,230,118,0.1)" : "rgba(234,25,85,0.1)" }}>
              <div className="w-9 h-9 rounded-[8px] flex items-center justify-center flex-shrink-0"
                style={{ background: status.isLive ? "rgba(255,149,0,0.1)" : status.category === "scheduled" ? "rgba(0,230,118,0.1)" : "rgba(234,25,85,0.1)", border: `0.5px solid ${status.isLive ? "#FF9500" : status.category === "scheduled" ? "rgba(0,230,118,0.5)" : "#EA1955"}` }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={status.isLive ? "#FF9500" : status.category === "scheduled" ? "#00E676" : "#EA1955"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px]" style={{ color: status.isLive ? "#FF9500" : status.category === "scheduled" ? "#9FBAD4" : "#EA1955" }}>
                  {status.footer}
                </p>
                <div className="flex items-center gap-4 mt-0.5">
                  {status.isLive ? (
                    <span className="font-oxanium font-semibold text-[14px] text-[#F1F9FF]">
                      {`${match.status.elapsed ?? match.minute}'`}
                    </span>
                  ) : status.category === "scheduled" ? (
                    <>
                      <CountdownTimer
                        kickoffUtc={match.kickoffUtc}
                        earliestKickoff={match.earliestKickoff}
                        displayVariant="banner"
                        label=""
                        className="font-oxanium font-bold text-[24px] leading-none text-[#F1F9FF]"
                      />
                      <div className="flex items-center gap-1">
                        <span className="font-oxanium font-semibold text-[10px] text-[#F1F9FF] tracking-[0.2px]">
                          Kickoff {formatKickoffTime(match, preferredTimezone)}
                        </span>
                      </div>
                    </>
                  ) : status.showScore ? (
                    <span className="font-oxanium font-semibold text-[14px] text-[#F1F9FF]">
                      {`${match.homeScore} - ${match.awayScore} (FT)`}
                    </span>
                  ) : (
                    <span className="font-oxanium font-semibold text-[14px] text-[#F1F9FF]">
                      {match.homeTeam} vs {match.awayTeam}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* My Positions (Figma 3374:2889): every position held on this match */}
            <MatchPositionsSection
              match={match}
              positions={positionsFor(match.id)}
              settled={settledFor(match.id)}
              loaded={positionsLoaded}
              failed={positionsFailed}
              onRetry={refetchPositions}
            />

            {/* Figma 3563:5126: with positions listed above, the markets get their own divider
                so they do not read as one more position. */}
            {(() => {
              const held = positionsFor(match.id);
              const done = settledFor(match.id);
              return held.singles.length + held.parlays.length + done.singles.length + done.parlays.length > 0 ? (
                <SectionDivider label="Available Markets" className="mt-3" />
              ) : null;
            })()}

            {/* Match Winner (1X2) */}
            <div className="bg-[#0b151f] rounded-[10px] p-3" style={{ border: "0.5px solid rgba(241,249,255,0.07)" }}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="font-oxanium font-semibold text-[12px] uppercase tracking-[0.6px] text-[#F1F9FF]">
                  Match Winner (1X2)
                </p>
                <SettlementRuleLabel />
              </div>
              <Market1X2
                match={match}
                variant="detail"
                disabled={ended || live || isBettingClosed(match) || match.marketStatus === "SUSPENDED" || match.marketStatus === "CLOSED"}
                onPick={(label, odds) =>
                  openDrawer(`${match.homeTeam} vs ${match.awayTeam}`, label, odds, match.id, match.earliestKickoff ?? match.kickoffUtc)
                }
              />
            </div>

            <MarketAsianHandicap
              match={match}
              variant="detail"
              disabled={ended || live || isBettingClosed(match) || match.marketStatus === "SUSPENDED" || match.marketStatus === "CLOSED"}
              onPick={(label, odds) =>
                openDrawer(`${match.homeTeam} vs ${match.awayTeam}`, label, odds, match.id, match.earliestKickoff ?? match.kickoffUtc)
              }
            />

            <MarketOverUnder
              match={match}
              variant="detail"
              disabled={ended || live || isBettingClosed(match) || match.marketStatus === "SUSPENDED" || match.marketStatus === "CLOSED"}
              onPick={(label, odds) =>
                openDrawer(`${match.homeTeam} vs ${match.awayTeam}`, label, odds, match.id, match.earliestKickoff ?? match.kickoffUtc)
              }
            />

            {/* Figma 3374:3016 */}
            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              className="flex w-full items-center justify-center rounded-[4px] border-[0.5px] border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-3 py-[6px] font-oxanium text-[12px] font-normal leading-[18px] text-white"
            >
              GoalFi Football Core Betting Rules
            </button>
          </>
        )}

        {/* ── RATE ── */}
        {subTab === "Rate" && (
          <>
            {/* Coming soon */}
            <div className="flex flex-col items-center py-8">
              <div className="w-[48px] h-[48px] rounded-[12px] flex items-center justify-center mb-3" style={{ background: "rgba(241,249,255,0.07)" }}>
                <Plugs size={24} weight="regular" className="text-[#00E676]" />
              </div>
              <p className="font-oxanium font-normal text-[12px] text-[#9FBAD4] text-center leading-[18px]">
                Rate Players &amp; Join Community
              </p>
              <p className="font-oxanium font-normal text-[12px] text-[#9FBAD4] text-center">
                deploying in V1.1
              </p>
            </div>
          </>
        )}
      </div>
      </ErrorBoundary>
      </div>{/* end overflow-y-auto */}
    </div>
  );
};

// ——— Main Match Page ———
const MatchPage = () => {
  const matches = useAppStore((s) => s.matches);
  const matchesLoading = useAppStore((s) => s.matchesLoading);
  const matchesError = useAppStore((s) => s.matchesError);
  const matchesDate = useAppStore((s) => s.matchesDate);
  const matchesFilter = useAppStore((s) => s.matchesFilter);
  const followedTeams = useAppStore((s) => s.followedTeams);
  const setMatchesDate = useAppStore((s) => s.setMatchesDate);
  const setMatchesFilter = useAppStore((s) => s.setMatchesFilter);
  const setMatchesLoading = useAppStore((s) => s.setMatchesLoading);
  const reloadMatches = useAppStore((s) => s.reloadMatches);
  // `/match?fixture=<id>` (Risk Room CTA) opens that fixture's detail on arrival.
  const [fixtureParam] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("fixture")));
  const [detailId, setDetailId] = useState<string | null>(fixtureParam);
  const [detailSubTab, setDetailSubTab] = useState<string | undefined>(fixtureParam ? "Market" : undefined);
  const { positionsFor } = useMatchPositions();
  const requestedMatchDetail = useAppStore((s) => s.requestedMatchDetail);
  const clearRequestedMatchDetail = useAppStore((s) => s.clearRequestedMatchDetail);
  // Stable identities, so the memoised list items still bail out between renders.
  const openMatch = useCallback((id: string) => {
    setDetailSubTab(undefined);
    setDetailId(id);
  }, []);
  const openPositions = useCallback((id: string) => {
    setDetailSubTab("Market");
    setDetailId(id);
  }, []);

  // Another tab (Trade's Active Bets header) asked for a match: open it once, then forget it.
  useEffect(() => {
    if (!requestedMatchDetail) return;
    setDetailSubTab(requestedMatchDetail.subTab);
    setDetailId(requestedMatchDetail.matchId);
    clearRequestedMatchDetail();
  }, [requestedMatchDetail, clearRequestedMatchDetail]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [competitionsOpen, setCompetitionsOpen] = useState(false);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [competitionsLoading, setCompetitionsLoading] = useState(true);
  const [selectedCompetitions, setSelectedCompetitions] = useState<Set<string>>(
    new Set()
  );

  // The World Cup 2026 has no fixtures here yet, so it stays out of the picker. It is
  // kept in `competitions` so its name still resolves if a match ever references it.
  const pickableCompetitions = useMemo(
    () => competitions.filter((c) => !/world\s*cup/i.test(c.name)),
    [competitions],
  );

  useEffect(() => {
    getCompetitions()
      .then((res) => setCompetitions(res.competitions))
      .catch(() => {
        // Keep empty list on error — dropdown shows nothing
      })
      .finally(() => setCompetitionsLoading(false));
  }, []);

  const toggleCompetition = (id: string) => {
    setSelectedCompetitions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const favoritedMatchIds = useAppStore((s) => s.favoritedMatchIds);
  const favoritedLeagueIds = useAppStore((s) => s.favoritedLeagueIds);
  const addFavoriteMatch = useAppStore((s) => s.addFavoriteMatch);
  const removeFavoriteMatch = useAppStore((s) => s.removeFavoriteMatch);
  const addFavoriteLeague = useAppStore((s) => s.addFavoriteLeague);
  const removeFavoriteLeague = useAppStore((s) => s.removeFavoriteLeague);
  const showToast = useAppStore((s) => s.showToast);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  // Filter → split → sort → group in one memoised pass. The favourite lookups
  // are Sets built once per pass; as plain arrays they made the followed/rest
  // split O(N·M) twice over, on every render, for every store write.
  const { sorted, grouped, groupedFollowed } = useMemo(() => {
    // Guarded on the trimmed query but matched on the raw one, so a query that
    // is only whitespace is ignored while " utd" still matches literally.
    const q = searchQuery.trim() ? searchQuery.toLowerCase() : "";
    const favMatchSet = new Set(favoritedMatchIds);
    const favLeagueSet = new Set(favoritedLeagueIds);
    const followedTeamSet = new Set(followedTeams);

    // ——— Section 1 (followed teams) pinned at top, both sections chronological ———
    const followedFiltered: Match[] = [];
    const restFiltered: Match[] = [];

    for (const m of matches) {
      // Search filter
      if (q) {
        const matchesSearch =
          m.homeTeam.toLowerCase().includes(q) ||
          m.awayTeam.toLowerCase().includes(q) ||
          (m.league ?? "").toLowerCase().includes(q);
        if (!matchesSearch) continue;
      }
      // Competition filter — matched on league id; when nothing is selected, show all
      if (selectedCompetitions.size > 0 && !selectedCompetitions.has(String(m.leagueId))) {
        continue;
      }
      // Section 1 is followed *teams* only (Figma 1387:2126). A starred match or
      // league still counts for the Favorites filter, but pinning it under the
      // "Followed Teams" divider mislabelled it.
      const isFollowed =
        followedTeamSet.has(m.homeTeamId) || followedTeamSet.has(m.awayTeamId);
      const isFavorite =
        isFollowed || favMatchSet.has(m.id) || favLeagueSet.has(m.leagueId);

      switch (matchesFilter) {
        case "live":
          if (!isActuallyLive(m)) continue;
          break;
        case "favorites":
          if (!isFavorite) continue;
          break;
        case "hot":
          // `?isHot=true` already filtered this server-side; re-checking the flag
          // only keeps the list honest while a stale poll response is on screen.
          if (!m.isHot) continue;
          break;
        default:
          break;
      }

      (isFollowed ? followedFiltered : restFiltered).push(m);
    }

    // Both sections chronological
    followedFiltered.sort((a, b) => (a.kickoffUtc ?? 0) - (b.kickoffUtc ?? 0));
    restFiltered.sort((a, b) => (a.kickoffUtc ?? 0) - (b.kickoffUtc ?? 0));

    // Grouping: Section 1 leagues first (in kickoff order), then Section 2 leagues
    const followedGroups = groupByLeague(followedFiltered);
    return {
      // For the flat render we keep followed first, then the rest
      sorted: [...followedFiltered, ...restFiltered],
      grouped: [...followedGroups, ...groupByLeague(restFiltered)],
      groupedFollowed: followedGroups,
    };
  }, [
    matches,
    searchQuery,
    selectedCompetitions,
    matchesFilter,
    favoritedMatchIds,
    favoritedLeagueIds,
    followedTeams,
  ]);

  // Build league display map from API competitions data, keyed by competition id
  // so name collisions (Serie A: Italy vs Brazil) resolve to the right competition.
  const filterSwipe = useHorizontalSwipe<MatchFilterKey>({
    items: MATCH_FILTERS.map((f) => f.key),
    active: matchesFilter,
    onChange: setMatchesFilter,
  });

  const leagueMeta = useMemo(
    () =>
      Object.fromEntries(
        competitions.map((c) => [String(c.id), { name: c.name, country: c.country ?? "" }])
      ) as Record<string, { name: string; country: string }>,
    [competitions]
  );

  if (detailId) {
    return <MatchDetailView key={`${detailId}:${detailSubTab ?? ""}`} matchId={detailId} initialSubTab={detailSubTab} onBack={() => setDetailId(null)} />;
  }

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 bg-[#071019]">
        {/* Header (Figma 2221:6389 — 64px box, 24px green glyph, 32px search) */}
        <PageHeader
          icon={<TrophyIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />}
          title="Match"
          searchOpen={searchOpen}
          searchLabel="Search matches"
          onToggleSearch={() => {
            setSearchOpen((prev) => {
              if (prev) setSearchQuery("");
              return !prev;
            });
          }}
        />

        {searchOpen && (
          <PageSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search teams or leagues..."
          />
        )}

        <CalendarScroller selectedDate={matchesDate} onDateChange={setMatchesDate} />

        <div className="pt-3 pb-3">
          <SelectCompetitions
            isOpen={competitionsOpen}
            onToggle={() => setCompetitionsOpen((p) => !p)}
            selected={selectedCompetitions}
            onSelect={toggleCompetition}
            competitions={pickableCompetitions}
            loading={competitionsLoading}
          />
        </div>

        <FilterTabs active={matchesFilter} onChange={setMatchesFilter} />
      </div>

      {matchesLoading ? (
        <div className="pt-4">
          <MatchSkeleton />
        </div>
      ) : matchesError ? (
        <div className="px-4 py-8 space-y-2">
          <p className="text-sm font-bold text-goalfi-warning-red">Matches service error</p>
          <p className="text-xs text-muted-foreground">Could not load matches from backend. Please retry.</p>
          <pre className="text-[11px] leading-relaxed text-foreground/90 whitespace-pre-wrap break-words bg-goalfi-card-red rounded-xl p-3">
            {matchesError}
          </pre>
          <button
            onClick={() => { setMatchesLoading(true); reloadMatches(); }}
            className="w-full mt-2 py-2.5 rounded-xl bg-goalfi-neon-green text-black text-sm font-bold"
          >
            Retry
          </button>
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState filter={matchesFilter} />
      ) : (
        <div className="px-4 pb-28 pt-4 space-y-4" {...filterSwipe}>
          {/* Section 1 divider: only shown when there are followed matches */}
          {groupedFollowed.length > 0 && (
            <div className="flex items-center gap-2 mb-1">
              <span className="font-oxanium font-semibold text-[11px] leading-[14px] tracking-[0.6px] uppercase text-[#FFF944]">
                ⭐ Followed Teams
              </span>
              <div className="flex-1 h-px" style={{ background: "rgba(255,249,68,0.15)" }} />
            </div>
          )}

          {grouped.map(({ leagueId, league, matches: group }, groupIndex) => {
            const meta = leagueMeta[leagueId] ?? { name: league, country: "" };
            // Insert "All Matches" divider between Section 1 and Section 2
            const isFirstRestGroup = groupedFollowed.length > 0 && groupIndex === groupedFollowed.length;
            return (
              <Fragment key={leagueId}>
                {isFirstRestGroup && (
                  <div className="flex items-center gap-2 mt-2 mb-1">
                    <span className="font-oxanium font-semibold text-[11px] leading-[14px] tracking-[0.6px] uppercase text-[#9fbad4]">
                      All Matches
                    </span>
                    <div className="flex-1 h-px" style={{ background: "rgba(241,249,255,0.07)" }} />
                  </div>
                )}
              <section className="space-y-3">
                {/* League group header (Figma 267:715) */}
                <div className="flex items-center gap-2">
                  <div
                    className="flex items-center justify-center rounded-full flex-shrink-0"
                    style={{
                      width: 32,
                      height: 32,
                      background: "rgba(241,249,255,0.07)",
                    }}
                  >
                    <TrophyIcon size={16} weight="duotone" className="text-[#f1f9ff]" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-oxanium font-semibold text-[14px] leading-[22px] text-[#f1f9ff]">
                      {meta.name}
                    </span>
                    {meta.country && (
                      <span className="font-oxanium font-normal text-[10px] leading-[12px] tracking-[0.2px] text-[#9fbad4]">
                        {meta.country}
                      </span>
                    )}
                  </div>
                  <span className="font-oxanium font-normal text-[12px] leading-[18px] text-[#9fbad4] whitespace-nowrap">
                    - {group.length} {group.length === 1 ? "match" : "matches"}
                  </span>
                  <div
                    className="flex-1 h-px"
                    style={{ background: "rgba(241,249,255,0.07)" }}
                  />
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!isAuthenticated) {
                        showToast("Sign in to save your follows", { variant: "auth" });
                        return;
                      }
                      const leagueIdVal = group[0]?.leagueId ?? league;
                      const isFav = favoritedLeagueIds.includes(leagueIdVal);
                      try {
                        if (isFav) {
                          await deleteFavoriteLeague(leagueIdVal);
                          removeFavoriteLeague(leagueIdVal);
                          showToast(`Removed ${league}`, { variant: "info" });
                        } else {
                          await putFavoriteLeague(leagueIdVal);
                          addFavoriteLeague(leagueIdVal);
                          showToast(`Favorited ${league}`, { variant: "confirm" });
                        }
                      } catch { showToast("Failed", { variant: "error" }); }
                    }}
                    className="relative before:absolute before:-inset-[10.5px] before:content-[''] flex items-center justify-center flex-shrink-0"
                    style={{
                      width: 24,
                      height: 24,
                      background: "#0b151f",
                      border: (() => {
                        const id = group[0]?.leagueId ?? league;
                        return favoritedLeagueIds.includes(id) ? "0.5px solid #FFF944" : "0.5px solid rgba(241,249,255,0.2)";
                      })(),
                      borderRadius: "4.8px",
                    }}
                    aria-label="Favorite league"
                  >
                    <Star className={`w-4 h-4 ${(() => { const id = group[0]?.leagueId ?? league; return favoritedLeagueIds.includes(id) ? "text-[#FFF944] fill-[#FFF944]" : "text-[#9fbad4]"; })()}`} strokeWidth={1.5} />
                  </button>
                </div>
                <div className="space-y-3">
                  {group.map((m) => (
                    <MatchListItem key={m.id} match={m} onNavigate={openMatch} positions={positionsFor(m.id)} onOpenPositions={openPositions} />
                  ))}
                </div>
              </section>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MatchPage;
