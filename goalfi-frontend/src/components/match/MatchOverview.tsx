import { useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkle, MapPin, UsersThree, ThermometerSimple, SoccerBall, ArrowsLeftRight, Medal, FlagBanner, Play, ArrowDown, XCircle, Circle } from "@phosphor-icons/react";
import {
  getMatchPoll,
  getMatchAIRecommend,
  getMatchBriefing,
  getMatchForm,
  getMatchH2h,
  getMatchInfo,
  getMatchNextMatch,
  getMatchStandings,
  getMatchStats,
  getMatchTimeline,
  getMatchRatings,
  getMatchMomentum,
  getMatchHighlight,
  postMatchPollVote,
  deleteMatchPollVote,
} from "@/lib/api";
import type {
  MatchStadiumInfo,
  MatchTeamForm,
  MatchHeadToHead,
  MatchStandingRow,
  MatchTopStat,
  MatchMomentum,
  MatchOverviewEvent,
  MatchPlayerRating,
  MatchHighlight,
  MatchOfficialPost,
  MatchNextFixture,
  MatchFormResponse,
  MatchH2hResponse,
  MatchInfoResponse,
  MatchNextMatchResponse,
  MatchStandingsResponse,
  MatchStatsResponse,
  MatchTimelineEvent,
  MatchTimelineResponse,
  MatchBriefingResponse,
  MatchRatingsResponse,
  MatchRatingEntry,
  MatchMomentumResponse,
  MatchHighlightResponse,
  MatchAIRecommendResponse,
} from "@/lib/api";
import type { Conviction } from "@/lib/matchValue";
import type { Match } from "@/types/domain";
import { useAppStore } from "@/store/useAppStore";
import { isActuallyLive, isMatchFinished } from "@/lib/timeUtils";
import { StadiumIcon, SurfaceIcon, WhistleIcon } from "./venueIcons";
import { formatScaledOdds } from "@/lib/odds";
import soccerBallIcon from "@/assets/events/soccer-ball.svg";
import arrowsLeftRightIcon from "@/assets/events/arrows-left-right.svg";

// ─── Shared helpers ───────────────────────────────────────────────────────────
const HOME = "#00E676";
const AWAY = "#00CFFF";
const PRIMARY = "#F1F9FF";
const MUTED = "#9FBAD4";
const CARD = "#0b151f";
const BORDER = "rgba(241,249,255,0.2)";
const HAIRLINE = "rgba(241,249,255,0.07)";

const isRemote = (a?: string | null) => typeof a === "string" && /^https?:\/\//i.test(a);

const Logo = ({ src, alt, className }: { src?: string | null; alt: string; className?: string }) =>
  isRemote(src) ? (
    <img src={src as string} alt={alt} className={`${className ?? ""} object-contain`} loading="lazy" decoding="async" />
  ) : (
    <span className={`${className ?? ""} flex items-center justify-center leading-none`}>{src || "⚽"}</span>
  );

const SectionCard = ({
  title,
  children,
  className,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <div
    className={`rounded-[10px] p-3 ${className ?? ""}`}
    style={{ background: CARD, border: `0.5px solid ${BORDER}` }}
  >
    {title != null && (
      <p className="mb-3 font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
        {title}
      </p>
    )}
    {children}
  </div>
);

const toNum = (v: string | number | undefined) =>
  typeof v === "number" ? v : Number(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;

// ─── AI GoalFi Official ─────────────────────────────────────────────────────────
export const OfficialPostCard = ({ post }: { post: MatchOfficialPost }) => {
  const [expanded, setExpanded] = useState(false);
  return <SectionCard>
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: HOME }} />
        <span className="font-oxanium text-[12px] font-semibold text-[#00E676]">AI GoalFi Official</span>
      </div>
      {post.postedAgo && <span className="font-oxanium text-[10px] text-[#9FBAD4]">{post.postedAgo}</span>}
    </div>
    <div className="mt-3 flex gap-3">
      {post.image && (
        <div className="h-[78px] w-[110px] shrink-0 overflow-hidden rounded-[8px]" style={{ background: HAIRLINE }}>
          <img src={post.image} alt="" width={110} height={78} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        </div>
      )}
      <p className="flex-1 font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">{post.title}</p>
    </div>
    {post.body && (
      <p className="mt-3 font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">{post.body}</p>
    )}
    {expanded && post.fullBody && (
      <p className="mt-3 whitespace-pre-line font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">{post.fullBody}</p>
    )}
    {post.relatedMatch && (
      <p className="mt-2 font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">{post.relatedMatch}</p>
    )}
    {post.fullBody && (
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="flex items-center gap-[5px] font-oxanium text-[12px] font-medium text-[#00E676]"
        >
          {expanded ? "Show less" : "Read more"}
          {/* Figma 3643:3960 / 3643:3961: Phosphor ArrowDown, regular weight, 24px beside
              28px text — scaled to this 12px label. Down to open, up to close; side arrows
              are kept for links that leave the card. */}
          <ArrowDown size={10} className={expanded ? "rotate-180" : ""} />
        </button>
      </div>
    )}
  </SectionCard>;
};

// ─── Stadium & Match Info ────────────────────────────────────────────────────────
const StadiumRow = ({
  icon,
  label,
  value,
  last,
}: {
  icon: ReactNode;
  label: ReactNode;
  value?: ReactNode;
  last?: boolean;
}) => (
  <div
    className="flex h-[37px] items-center gap-3 px-2"
    style={last ? undefined : { borderBottom: `0.5px solid ${HAIRLINE}` }}
  >
    <span className="flex h-6 w-6 shrink-0 items-center justify-center">{icon}</span>
    {value === undefined ? (
      <span className="font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{label}</span>
    ) : (
      <div className="flex flex-1 items-center justify-between">
        <span className="font-oxanium text-[12px] text-[#9FBAD4]">{label}</span>
        <span className="font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{value}</span>
      </div>
    )}
  </div>
);

export const StadiumInfoCard = ({ stadium }: { stadium: MatchStadiumInfo }) => (
  <SectionCard title="Stadium & Match Info">
    <div className="px-2">
      <StadiumRow icon={<StadiumIcon className="h-6 w-6 text-[#00E676]" />} label={stadium.name} />
      {stadium.city && (
        <StadiumRow icon={<MapPin size={24} className="text-[#9FBAD4]" />} label={stadium.city} />
      )}
      {stadium.capacity != null && (
        <StadiumRow
          icon={<UsersThree size={24} className="text-[#9FBAD4]" />}
          label="Capacity"
          value={stadium.capacity.toLocaleString()}
        />
      )}
      {stadium.surface && (
        <StadiumRow icon={<SurfaceIcon className="h-6 w-6 text-[#9FBAD4]" />} label="Surface" value={stadium.surface} />
      )}
      {stadium.referee && (
        <StadiumRow
          icon={<WhistleIcon className="h-6 w-6 text-[#9FBAD4]" />}
          label="Referee"
          value={
            <span className="flex items-center gap-2">
              {stadium.refereePhoto && (
                <img src={stadium.refereePhoto} alt="" width={20} height={20} loading="lazy" decoding="async" className="h-5 w-5 rounded-full object-cover" />
              )}
              {stadium.referee}
            </span>
          }
        />
      )}
      {(stadium.weatherTemp || stadium.weatherIcon) && (
        <StadiumRow
          icon={<ThermometerSimple size={24} className="text-[#9FBAD4]" />}
          label="Weather Forecast"
          value={
            <span className="flex items-center gap-2">
              {stadium.weatherIcon && <span className="text-[20px] leading-none">{stadium.weatherIcon}</span>}
              {stadium.weatherTemp}
            </span>
          }
          last
        />
      )}
    </div>
  </SectionCard>
);

// ─── Form – the last 5 ────────────────────────────────────────────────────────
const FormColumn = ({ form, accent }: { form: MatchTeamForm; accent: string }) => (
  <div className="flex-1">
    <p className="pb-2 text-center font-oxanium text-[13px] font-semibold" style={{ color: accent }}>
      {form.team}
    </p>
    <div className="mb-2 h-px w-full" style={{ background: HAIRLINE }} />
    <div className="flex flex-col gap-2">
      {form.results.slice(0, 5).map((r, i) => {
        const scoreColor = r.result === "W" ? HOME : r.result === "L" ? "#EA1955" : MUTED;
        const left = r.wasHome ? form.logo : r.opponentLogo;
        const right = r.wasHome ? r.opponentLogo : form.logo;
        return (
          <div key={i} className="flex items-center justify-center gap-3">
            <Logo src={left} alt="" className="h-6 w-6 text-[18px]" />
            <span className="w-[46px] text-center font-oxanium text-[14px] font-semibold" style={{ color: scoreColor }}>
              {r.homeGoals} - {r.awayGoals}
            </span>
            <Logo src={right} alt="" className="h-6 w-6 text-[18px]" />
          </div>
        );
      })}
    </div>
  </div>
);

export const FormCard = ({ home, away }: { home: MatchTeamForm; away: MatchTeamForm }) => (
  <SectionCard title="Form - the last 5">
    <div className="flex gap-2">
      <FormColumn form={home} accent={HOME} />
      <div className="w-px self-stretch" style={{ background: HAIRLINE }} />
      <FormColumn form={away} accent={AWAY} />
    </div>
  </SectionCard>
);

// ─── Head to Head ────────────────────────────────────────────────────────────
export const HeadToHeadCard = ({
  h2h,
  homeLogo,
  awayLogo,
}: {
  h2h: MatchHeadToHead;
  homeLogo?: string;
  awayLogo?: string;
}) => (
  <SectionCard title="Head to Head">
    <div className="mx-auto flex max-w-[256px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between">
        <Logo src={homeLogo} alt="" className="h-11 w-11 text-[34px]" />
        <span className="font-oxanium text-[15.5px] font-semibold text-[#F1F9FF]">VS</span>
        <Logo src={awayLogo} alt="" className="h-11 w-11 text-[34px]" />
      </div>
      <div className="flex w-full items-end justify-between">
        {[
          { n: h2h.homeWins, label: "Wins", color: HOME },
          { n: h2h.draws, label: "Draws", color: PRIMARY },
          { n: h2h.awayWins, label: "Wins", color: AWAY },
        ].map((c, i) => (
          <div key={i} className="flex flex-col items-center">
            <span className="font-oxanium text-[32px] font-bold leading-9" style={{ color: c.color }}>
              {c.n}
            </span>
            <span className="font-oxanium text-[14px] text-[#9FBAD4]">{c.label}</span>
          </div>
        ))}
      </div>
    </div>
    {h2h.lastMeeting && (
      <div className="mt-4">
        <p className="mb-2 text-center font-oxanium text-[12px] text-[#9FBAD4]">Last Meeting</p>
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-oxanium text-[12px] font-semibold text-[#F1F9FF]">{h2h.lastMeeting.competition}</span>
            <span className="font-oxanium text-[12px] text-[#9FBAD4]">{h2h.lastMeeting.date}</span>
          </div>
          <div className="flex items-center gap-2">
            <Logo src={h2h.lastMeeting.homeLogo} alt="" className="h-7 w-7 text-[22px]" />
            <span className="font-oxanium text-[16px] font-semibold text-[#F1F9FF]">{h2h.lastMeeting.homeScore}</span>
            <span className="font-oxanium text-[12px] text-[#9FBAD4]">vs</span>
            <span className="font-oxanium text-[16px] font-semibold text-[#F1F9FF]">{h2h.lastMeeting.awayScore}</span>
            <Logo src={h2h.lastMeeting.awayLogo} alt="" className="h-7 w-7 text-[22px]" />
          </div>
        </div>
      </div>
    )}
  </SectionCard>
);

// ─── League / Cup Standings ───────────────────────────────────────────────────
const STANDING_COLS: { key: keyof MatchStandingRow; label: string }[] = [
  { key: "played", label: "MP" },
  { key: "won", label: "W" },
  { key: "drawn", label: "D" },
  { key: "lost", label: "L" },
  { key: "goalsFor", label: "G+" },
  { key: "goalsAgainst", label: "G-" },
  { key: "goalDiff", label: "GD" },
];

const StandingBlock = ({ row }: { row: MatchStandingRow }) => (
  <div className="py-3">
    <div className="mb-3 flex items-center justify-between">
      <span className="font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{row.competition}</span>
      <div className="flex items-center gap-2">
        <span className="font-oxanium text-[10px] uppercase tracking-[0.2px] text-[#9FBAD4]">Ranking</span>
        <span className="font-oxanium text-[16px] font-bold text-[#00E676]">{row.ranking}</span>
      </div>
    </div>
    <div className="flex items-center gap-3">
      <Logo src={row.logo} alt="" className="h-11 w-11 shrink-0 text-[34px]" />
      <div className="flex flex-1 items-end justify-between">
        {STANDING_COLS.map((c) => (
          <div key={c.label} className="flex flex-col items-center">
            <span className="font-oxanium text-[11px] text-[#9FBAD4]">{c.label}</span>
            <span className="mt-1 font-oxanium text-[16px] font-semibold text-[#F1F9FF]">
              {c.key === "goalDiff" && row.goalDiff > 0 ? `+${row.goalDiff}` : row[c.key]}
            </span>
          </div>
        ))}
        <div className="flex flex-col items-center">
          <span className="font-oxanium text-[11px] text-[#9FBAD4]">PTS</span>
          <span className="mt-1 font-oxanium text-[16px] font-bold text-[#00E676]">{row.points}</span>
        </div>
      </div>
    </div>
  </div>
);

export const StandingsCard = ({ standings }: { standings: MatchStandingRow[] }) => (
  <SectionCard title="League / Cup Standings">
    <div className="divide-y" style={{ borderColor: HAIRLINE }}>
      {standings.map((row, i) => (
        <div key={i} style={i > 0 ? { borderTop: `0.5px solid ${HAIRLINE}` } : undefined}>
          <StandingBlock row={row} />
        </div>
      ))}
    </div>
  </SectionCard>
);

// ─── Top Stats ───────────────────────────────────────────────────────────────
const MiniCard = ({ color }: { color: string }) => (
  <span className="inline-block h-[15px] w-[11px] rotate-[8deg] rounded-[1px]" style={{ background: color }} />
);

const StatBar = ({ stat }: { stat: MatchTopStat }) => {
  const homeV = stat.homeValue ?? toNum(stat.home);
  const awayV = stat.awayValue ?? toNum(stat.away);
  if (stat.kind === "possession") {
    const neutral = Math.max(0, 100 - homeV - awayV);
    return (
      <div className="flex h-[10px] w-full items-center gap-1 overflow-hidden rounded-[5px]">
        <span className="h-full rounded-l-[5px]" style={{ width: `${homeV}%`, background: HOME }} />
        {neutral > 0 && <span className="h-full" style={{ width: `${neutral}%`, background: MUTED }} />}
        <span className="h-full rounded-r-[5px]" style={{ width: `${awayV}%`, background: AWAY }} />
      </div>
    );
  }
  const total = homeV + awayV;
  const homePct = total <= 0 ? 50 : (homeV / total) * 100;
  return (
    <div className="flex h-[10px] w-full items-center gap-1 overflow-hidden rounded-[5px]">
      <span className="h-full rounded-l-[5px]" style={{ width: `${homePct}%`, background: HOME }} />
      <span className="h-full flex-1 rounded-r-[5px]" style={{ background: AWAY }} />
    </div>
  );
};

const CardGlyphs = ({ yellow = 0, red = 0 }: { yellow?: number; red?: number }) => (
  <span className="flex items-center gap-0.5">
    {Array.from({ length: yellow }).map((_, i) => (
      <MiniCard key={`y${i}`} color="#FFF944" />
    ))}
    {Array.from({ length: red }).map((_, i) => (
      <MiniCard key={`r${i}`} color="#EA1955" />
    ))}
  </span>
);

export const TopStatsCard = ({
  stats,
  homeLogo,
  awayLogo,
}: {
  stats: MatchTopStat[];
  homeLogo?: string;
  awayLogo?: string;
}) => (
  <div className="flex flex-col gap-4">
    <div className="flex items-center justify-center gap-12">
      <Logo src={homeLogo} alt="" className="h-12 w-12 text-[36px]" />
      <span className="font-oxanium text-[15.5px] font-semibold text-[#F1F9FF]">VS</span>
      <Logo src={awayLogo} alt="" className="h-12 w-12 text-[36px]" />
    </div>
    {stats.map((stat) => (
      <div key={stat.label} className="flex flex-col items-center gap-1 px-3">
        <div className="flex w-full items-end justify-between">
          <span className="flex items-center gap-1 font-oxanium text-[14px] font-semibold text-[#00E676]">
            {stat.home}
            {stat.kind === "cards" && <CardGlyphs yellow={stat.homeYellow} red={stat.homeRed} />}
          </span>
          <span className="font-oxanium text-[12px] uppercase tracking-[0.6px] text-[#9FBAD4]">{stat.label}</span>
          <span className="flex items-center gap-1 font-oxanium text-[14px] font-semibold text-[#00CFFF]">
            {stat.kind === "cards" && <CardGlyphs yellow={stat.awayYellow} red={stat.awayRed} />}
            {stat.away}
          </span>
        </div>
        <StatBar stat={stat} />
      </div>
    ))}
  </div>
);

// ─── Match Momentum ─────────────────────────────────────────────────────────────
const MomentumChart = ({
  momentum,
  homeLogo,
  awayLogo,
}: {
  momentum: MatchMomentum;
  homeLogo?: string;
  awayLogo?: string;
}) => {
  const W = 265;
  const H = 120;
  const mid = H / 2;
  const maxMin = momentum.fullTimeMinute ?? 90;
  const halfMin = momentum.halfTimeMinute ?? 45;
  const xFor = (minute: number) => (Math.min(minute, maxMin) / maxMin) * W;
  const barW = Math.max(2, W / Math.max(momentum.points.length, 1) - 1);
  return (
    <div
      className="flex items-center gap-3 rounded-[8px] p-3"
      style={{ background: CARD, border: `0.5px solid ${HAIRLINE}` }}
    >
      <div className="flex flex-col items-center justify-center gap-8">
        <Logo src={homeLogo} alt="" className="h-8 w-8 text-[24px]" />
        <Logo src={awayLogo} alt="" className="h-8 w-8 text-[24px]" />
      </div>
      <div className="flex-1">
        <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" preserveAspectRatio="none">
          <line x1={0} y1={mid} x2={W} y2={mid} stroke={HAIRLINE} strokeWidth={1} />
          {momentum.points.map((p, i) => {
            const x = xFor(p.minute);
            const h = Math.min(Math.abs(p.value), 1) * (mid - 4);
            const up = p.value >= 0;
            return (
              <rect
                key={i}
                x={x - barW / 2}
                y={up ? mid - h : mid}
                width={barW}
                height={h}
                rx={1}
                fill={up ? "rgba(0,230,118,0.25)" : "rgba(0,207,255,0.25)"}
                stroke={up ? HOME : AWAY}
                strokeWidth={0.5}
              />
            );
          })}
          {(momentum.goals ?? []).map((g, i) => (
            <circle key={`g${i}`} cx={xFor(g.minute)} cy={mid} r={3} fill={g.side === "home" ? HOME : AWAY} />
          ))}
          <text x={2} y={H + 14} fill={MUTED} fontSize={10} fontFamily="Oxanium">
            0'
          </text>
          <text x={xFor(halfMin) - 8} y={H + 14} fill={MUTED} fontSize={10} fontFamily="Oxanium">
            HT
          </text>
          <text x={W - 16} y={H + 14} fill={MUTED} fontSize={10} fontFamily="Oxanium">
            FT
          </text>
        </svg>
      </div>
    </div>
  );
};

/**
 * A momentum series worth drawing. The provider has no statistics for many friendlies and
 * lower leagues; the engine now answers `momentum: null` for those, but an all-zero series
 * (what it sent before) would still paint as a flat line with goal dots, so it counts as none.
 */
export const hasMomentumSignal = (momentum?: MatchMomentum): momentum is MatchMomentum =>
  !!momentum && momentum.points.some((p) => p.value !== 0);

export const MatchDataCard = ({
  momentum,
  stats,
  live,
  homeLogo,
  awayLogo,
}: {
  momentum?: MatchMomentum;
  stats?: MatchTopStat[];
  live: boolean;
  homeLogo?: string;
  awayLogo?: string;
}) => (
  <SectionCard
    title={
      <span className="flex items-center gap-1.5">
        {live && <span className="h-1.5 w-1.5 rounded-full" style={{ background: "#EA1955" }} />}
        {live && <span className="text-[#EA1955]">LIVE&nbsp;-&nbsp;</span>}
        <span>Match Data</span>
      </span>
    }
  >
    <div className="flex flex-col gap-6">
      {!hasMomentumSignal(momentum) && !(stats && stats.length > 0) && (
        <p className="py-2 text-center font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">
          No data to show for this match.
        </p>
      )}
      {hasMomentumSignal(momentum) && (
        <div>
          <p className="mb-3 font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#F1F9FF]">
            Match Momentum
          </p>
          <MomentumChart momentum={momentum} homeLogo={homeLogo} awayLogo={awayLogo} />
        </div>
      )}
      {stats && stats.length > 0 && (
        <div>
          <p className="mb-4 font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#F1F9FF]">
            Top Stats
          </p>
          <TopStatsCard stats={stats} homeLogo={homeLogo} awayLogo={awayLogo} />
        </div>
      )}
    </div>
  </SectionCard>
);

// ─── Events ─────────────────────────────────────────────────────────────────
const EventIcon = ({ type }: { type: MatchOverviewEvent["type"] }) => {
  switch (type) {
    case "goal":
      return <SoccerBall size={16} weight="fill" className="text-[#F1F9FF]" />;
    case "own-goal":
      return <SoccerBall size={16} weight="fill" className="text-[#EA1955]" />;
    case "missed-pen":
      return <XCircle size={16} weight="fill" className="text-[#EA1955]" />;
    case "sub":
      return <ArrowsLeftRight size={16} className="text-[#9FBAD4]" />;
    case "yellow":
      return <MiniCard color="#FFF944" />;
    case "red":
      return <MiniCard color="#EA1955" />;
    case "var":
      return <span className="font-oxanium text-[10px] font-bold text-[#9FBAD4]">VAR</span>;
    default:
      return <Circle size={10} weight="fill" className="text-[#9FBAD4]" />;
  }
};

const EventDivider = ({ label, emphasis = false }: { label: string; emphasis?: boolean }) => (
  <div className="flex items-center gap-[10px]">
    <span className="h-[2px] flex-1 rounded-[2px]" style={{ background: HAIRLINE }} />
    <span
      className={`font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] ${
        emphasis ? "text-[#F1F9FF]" : "text-[#9FBAD4]"
      }`}
    >
      {label}
    </span>
    <span className="h-[2px] flex-1 rounded-[2px]" style={{ background: HAIRLINE }} />
  </div>
);

/**
 * Sort key for a timeline minute, stoppage time included: "45+2" has to land
 * after "45" but before "46", so the added minutes are a fractional tiebreak.
 */
export const eventMinuteOrder = (minute: string) => {
  const [, base, added] = /^(\d+)(?:\D+(\d+))?/.exec(minute) ?? [];
  if (!base) return Number.POSITIVE_INFINITY;
  return Number(base) + (added ? Number(added) / 1000 : 0);
};

/** "90+4'" → { base: 90, added: 4 }. The design draws the added minutes as a pill. */
const splitMinute = (minute: string) => {
  const [, base, added] = /^(\d+)(?:\D+(\d+))?/.exec(minute) ?? [];
  return { base: base ? Number(base) : null, added: added ? Number(added) : null };
};

type EventBlock = "firstHalf" | "firstHalfAdded" | "secondHalf" | "secondHalfAdded" | "extraTime" | "shootout";

/**
 * The feed stamps shootout kicks "120+N'", N being the kick's place in the
 * shootout, so they read as extra-time stoppage unless the match went to
 * penalties. Only penalty rows count: a card shown during the shootout is still
 * a booking at 120+N.
 */
const isShootoutKick = (e: MatchOverviewEvent, shootout: boolean) => {
  if (!shootout || (e.type !== "goal" && e.type !== "missed-pen")) return false;
  const { base, added } = splitMinute(e.minute);
  return base != null && base >= 120 && added != null;
};

const eventBlock = (e: MatchOverviewEvent, shootout: boolean): EventBlock => {
  if (isShootoutKick(e, shootout)) return "shootout";
  const { base, added } = splitMinute(e.minute);
  if (base == null || base < 45) return "firstHalf";
  if (base === 45) return added ? "firstHalfAdded" : "firstHalf";
  if (base < 90) return "secondHalf";
  if (base === 90) return added ? "secondHalfAdded" : "secondHalf";
  return "extraTime";
};

/**
 * The timeline sends prose ("Goal — E. Shomurodov (Uzbekistan) · assist: …",
 * "OUT ⇢ IN (Team)"); the design shows only the player. The team suffix and the
 * assist are dropped, and a substitution splits into the pair it names. Text
 * that does not follow the pattern is shown as it came.
 */
const parseEventText = (e: MatchOverviewEvent) => {
  const text = e.primary.replace(/\s·\s.*$/, "").replace(/\s\([^()]*\)$/, "");
  if (e.type === "sub") {
    const [out, into] = text.split(/\s*⇢\s*/);
    if (into) return { name: into, out };
    return { name: text, out: e.secondary };
  }
  const [label, name] = text.split(/\s+—\s+/);
  if (!name) return { name: text };
  if (e.type === "goal" && /^penalty/i.test(label)) return { name: `${name} (P)` };
  if (e.type === "own-goal") return { name: `${name} (OG)` };
  return { name };
};

const EventMinute = ({ minute, kick = false }: { minute: string; kick?: boolean }) => {
  const { base, added } = splitMinute(minute);
  // A shootout kick has no clock: its circle carries the kick number.
  if (kick) {
    return (
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-full font-oxanium text-[14px] font-semibold leading-[22px] text-[#9FBAD4]"
        style={{ border: "1px solid rgba(241,249,255,0.2)" }}
      >
        {added}
      </span>
    );
  }
  return (
    <div className={`relative flex size-9 shrink-0 items-center justify-center ${added ? "mb-2" : ""}`}>
      <span
        className="flex size-9 items-center justify-center rounded-full font-oxanium text-[14px] font-semibold leading-[22px] text-[#9FBAD4]"
        style={{ border: "1px solid rgba(241,249,255,0.2)" }}
      >
        {base != null ? `${String(base).padStart(2, "0")}’` : minute}
      </span>
      {added != null && (
        <span
          className="absolute left-1/2 top-[27px] flex h-4 w-6 -translate-x-1/2 items-center justify-center rounded-[4px] bg-[#0b151f] font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#9FBAD4]"
          style={{ border: "1px solid rgba(241,249,255,0.2)" }}
        >
          +{added}
        </span>
      )}
    </div>
  );
};

const EventGlyph = ({ type }: { type: MatchOverviewEvent["type"] }) => {
  // The two glyphs the frame draws come from its own exports; the rest keep
  // the app's icons, since the design has no row for them.
  if (type === "goal") return <img src={soccerBallIcon} alt="" width={16} height={16} className="size-4 shrink-0" />;
  if (type === "sub") return <img src={arrowsLeftRightIcon} alt="" width={16} height={16} className="size-4 shrink-0" />;
  return <span className="flex size-4 shrink-0 items-center justify-center"><EventIcon type={type} /></span>;
};

/**
 * Events (Figma 2221:6065).
 *
 * Order: the API sends one ascending list. Live reads newest first (Kick Off
 * closes the card); a finished match reads top to bottom, Kick Off to the
 * full-time score. Both are the same sequence, one reversed.
 *
 * Row: the minute circle sits on the card's centre line, a 12px connector and
 * the glyph beside it, then the player: home events to the left, away to the
 * right. Goals carry the running score; substitutions show who came on (in the
 * side's colour) over who went off. Stoppage time is a `+N` pill under the
 * minute, fenced off by an "added" divider. A shootout closes the sequence
 * behind a "Penalties" divider, numbered by kick, with its own tally in place of
 * the match score.
 */
export const EventsCard = ({
  events,
  finished,
  finalScore,
  secondHalfAddedTime,
  shootout = false,
}: {
  events: MatchOverviewEvent[];
  finished: boolean;
  /** Rendered in the closing divider of a finished match, e.g. "3-2". */
  finalScore?: string;
  /** Minutes announced for second-half stoppage, when the feed knows them. */
  secondHalfAddedTime?: number | null;
  /** The match went to penalties (status P or PEN): 120+N goal rows are kicks. */
  shootout?: boolean;
}) => {
  const chronological = [...events].sort(
    (a, b) => eventMinuteOrder(a.minute) - eventMinuteOrder(b.minute),
  );

  // The running score, counted in match order: the side on a goal row is the
  // side it counts for, own goals included.
  const scoreAfter = new Map<MatchOverviewEvent, string>();
  // Shootout kicks keep a tally of their own and leave the match score alone.
  const tally = { match: { home: 0, away: 0 }, shootout: { home: 0, away: 0 } };
  for (const e of chronological) {
    if (e.type !== "goal" && e.type !== "own-goal") continue;
    const count = isShootoutKick(e, shootout) ? tally.shootout : tally.match;
    count[e.side] += 1;
    scoreAfter.set(e, `${count.home} - ${count.away}`);
  }

  const renderEvent = (e: MatchOverviewEvent, key: string | number) => {
    const isHome = e.side === "home";
    const kick = isShootoutKick(e, shootout);
    const parsed = parseEventText(e);
    // Every shootout kick is a penalty, so the "(P)" mark says nothing there.
    const name = kick ? parsed.name.replace(/\s\(P\)$/, "") : parsed.name;
    const { out } = parsed;
    const score = scoreAfter.get(e);
    const sideColour = isHome ? "#00E676" : "#00CFFF";
    const label =
      e.type === "sub" ? (
        <div className="flex flex-col font-oxanium text-[12px] font-normal leading-[18px]">
          <span style={{ color: sideColour }}>{name}</span>
          {out && <span className="text-[#9FBAD4]">{out}</span>}
        </div>
      ) : e.type === "yellow" || e.type === "red" ? (
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">{name}</span>
      ) : (
        <div className="flex flex-col font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF]">
          <span>{name}</span>
          {score && <span>{score}</span>}
        </div>
      );
    const connector = <span className="h-[2px] w-3 shrink-0 rounded-[2px] bg-[rgba(241,249,255,0.2)]" />;

    return (
      <div key={key} className="grid grid-cols-[1fr_36px_1fr] items-center gap-2">
        <div className="flex min-w-0 items-center justify-end gap-1 text-right">
          {isHome && (
            <>
              <div className="mr-1 min-w-0">{label}</div>
              <EventGlyph type={e.type} />
              {connector}
            </>
          )}
        </div>
        <EventMinute minute={e.minute} kick={kick} />
        <div className="flex min-w-0 items-center gap-1 text-left">
          {!isHome && (
            <>
              {connector}
              <EventGlyph type={e.type} />
              <div className="ml-1 min-w-0">{label}</div>
            </>
          )}
        </div>
      </div>
    );
  };

  const byBlock = (block: EventBlock) => chronological.filter((e) => eventBlock(e, shootout) === block);
  const firstHalf = byBlock("firstHalf");
  const firstHalfAdded = byBlock("firstHalfAdded");
  const secondHalf = byBlock("secondHalf");
  const secondHalfAdded = byBlock("secondHalfAdded");
  const extraTime = byBlock("extraTime");
  const shootoutKicks = byBlock("shootout");
  const anyFirst = firstHalf.length + firstHalfAdded.length > 0;
  const anySecond =
    secondHalf.length + secondHalfAdded.length + extraTime.length + shootoutKicks.length > 0;

  // One chronological sequence of rows and dividers; live reverses it.
  const rows: ReactNode[] = [<EventDivider key="ko" label="Kick Off" />];
  firstHalf.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `h1-${i}`)));
  if (firstHalfAdded.length > 0) {
    rows.push(<EventDivider key="h1-added" label="Added time" />);
    firstHalfAdded.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `h1a-${i}`)));
  }
  if (anyFirst && anySecond) rows.push(<EventDivider key="ht" label="Half time" />);
  secondHalf.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `h2-${i}`)));
  if (secondHalfAdded.length > 0) {
    rows.push(
      <EventDivider
        key="h2-added"
        label={secondHalfAddedTime ? `+${secondHalfAddedTime}’ added` : "Added time"}
      />,
    );
    secondHalfAdded.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `h2a-${i}`)));
  }
  if (extraTime.length > 0) {
    rows.push(<EventDivider key="et" label="Extra time" />);
    extraTime.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `et-${i}`)));
  }
  if (shootoutKicks.length > 0) {
    rows.push(<EventDivider key="pens" label="Penalties" />);
    shootoutKicks.forEach((e, i) => rows.push(renderEvent(e, e.id ?? `pen-${i}`)));
  }
  if (finished) {
    const pens = shootoutKicks.length > 0 ? ` (${tally.shootout.home}-${tally.shootout.away} pens)` : "";
    rows.push(
      <EventDivider key="ft" label={finalScore ? `FT ${finalScore}${pens}` : `Full time${pens}`} emphasis />,
    );
  }

  return (
    <SectionCard title={<span className="block text-center">Events</span>}>
      <div className="flex flex-col gap-4">{finished ? rows : rows.reverse()}</div>
    </SectionCard>
  );
};

// ─── Player Ratings ───────────────────────────────────────────────────────────
const ratingColor = (r: number) => (r >= 7 ? HOME : r >= 6 ? "#FFF944" : "#FF9500");

const RatingAvatar = ({ player }: { player: MatchPlayerRating }) => (
  <div className="relative h-14 w-12 shrink-0">
    <div className="mx-auto h-10 w-10 overflow-hidden rounded-full" style={{ background: "rgba(241,249,255,0.1)" }}>
      {player.photo && <img src={player.photo} alt="" width={40} height={40} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
    </div>
    <span
      className="absolute bottom-0 left-1/2 flex h-4 min-w-[34px] -translate-x-1/2 items-center justify-center rounded-[4px] px-1 font-oxanium text-[12px] font-semibold"
      style={{ background: ratingColor(player.rating), color: "#071019" }}
    >
      {player.rating.toFixed(1)}
    </span>
  </div>
);

const RatingRow = ({ player, align }: { player: MatchPlayerRating; align: "left" | "right" }) => {
  const info = (
    <div className={`flex flex-col ${align === "right" ? "items-end text-right" : "items-start"}`}>
      {player.mvp && (
        <span
          className="font-oxanium text-[10px] font-semibold uppercase tracking-[0.2px]"
          style={{
            background: "linear-gradient(90deg,#00CFFF,#D4FF00)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
          }}
        >
          MVP
        </span>
      )}
      <span className="font-oxanium text-[12px] font-semibold text-[#F1F9FF]">{player.name}</span>
      <span className="font-oxanium text-[10px] tracking-[0.2px] text-[#9FBAD4]">{player.position}</span>
    </div>
  );
  return (
    <div className={`flex items-center gap-2 ${align === "right" ? "justify-end" : ""}`}>
      {align === "left" && <RatingAvatar player={player} />}
      {info}
      {align === "right" && <RatingAvatar player={player} />}
    </div>
  );
};

export const PlayerRatingsCard = ({
  ratings,
}: {
  ratings: { home: MatchPlayerRating[]; away: MatchPlayerRating[] };
}) => (
  <SectionCard title="Players Ratings">
    <div className="mb-3 flex items-center justify-between px-2">
      <span className="flex items-center gap-1.5 font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#00E676]">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: HOME }} /> Home
      </span>
      <span className="flex items-center gap-1.5 font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#00CFFF]">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: AWAY }} /> Away
      </span>
    </div>
    <div className="flex items-start justify-between">
      <div className="flex flex-1 flex-col gap-3">
        {ratings.home.map((p, i) => (
          <RatingRow key={i} player={p} align="left" />
        ))}
      </div>
      <div className="mx-2 w-px self-stretch" style={{ background: HAIRLINE }} />
      <div className="flex flex-1 flex-col gap-3">
        {ratings.away.map((p, i) => (
          <RatingRow key={i} player={p} align="right" />
        ))}
      </div>
    </div>
  </SectionCard>
);

// ─── Highlights ────────────────────────────────────────────────────────────────
export const HighlightCard = ({ highlight }: { highlight: MatchHighlight }) => (
  <SectionCard>
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5">
        <Medal size={16} weight="fill" className="text-[#00E676]" />
        <span className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-[#F1F9FF]">
          Highlights
        </span>
      </div>
      {highlight.postedAgo && <span className="font-oxanium text-[10px] text-[#9FBAD4]">{highlight.postedAgo}</span>}
    </div>
    <div className="mt-3">
      <div className="relative h-[150px] w-full overflow-hidden rounded-[8px]" style={{ background: HAIRLINE }}>
        {highlight.thumbnail && <img src={highlight.thumbnail} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        <span
          className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
          style={{ background: "rgba(7,16,25,0.6)" }}
        >
          <Play size={20} weight="fill" className="text-[#F1F9FF]" />
        </span>
      </div>
      <p className="mt-3 font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">{highlight.title}</p>
    </div>
  </SectionCard>
);

// ─── Next Match ───────────────────────────────────────────────────────────────
const NextFixtureRow = ({ fixture }: { fixture: MatchNextFixture }) => (
  <div className="py-3">
    <p className="mb-2 font-oxanium text-[12px] font-semibold text-[#00E676]">{fixture.competition}</p>
    <div className="flex items-center justify-between">
      <div className="flex w-[94px] flex-col items-center gap-1">
        <Logo src={fixture.homeLogo} alt="" className="h-8 w-8 text-[24px]" />
        <span className="w-full truncate text-center font-oxanium text-[12px] text-[#F1F9FF]">{fixture.homeTeam}</span>
      </div>
      <div className="flex flex-col items-center">
        <span className="font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{fixture.date}</span>
        <span className="font-oxanium text-[10px] text-[#9FBAD4]">
          {fixture.time} {fixture.timezone}
        </span>
      </div>
      <div className="flex w-[94px] flex-col items-center gap-1">
        <Logo src={fixture.awayLogo} alt="" className="h-8 w-8 text-[24px]" />
        <span className="w-full truncate text-center font-oxanium text-[12px] text-[#F1F9FF]">{fixture.awayTeam}</span>
      </div>
    </div>
  </div>
);

export const NextMatchCard = ({ fixtures }: { fixtures: MatchNextFixture[] }) => (
  <SectionCard title="Next Match">
    <div>
      {fixtures.map((f, i) => (
        <div key={i} style={i > 0 ? { borderTop: `0.5px solid ${HAIRLINE}` } : undefined}>
          <NextFixtureRow fixture={f} />
        </div>
      ))}
    </div>
  </SectionCard>
);

// ─── Who will win? (poll + AI recommends) ───────────────────────────────────────
const VOTE_ACTIVE = {
  background: "#00E676",
  border: "0.5px solid rgba(0,230,118,0.5)",
  boxShadow: "0 0 12px rgba(0,230,118,0.8), 0 0 20px rgba(0,230,118,0.6)",
} as const;
const VOTE_IDLE = { background: "rgba(0,230,118,0.1)", border: "0.5px solid rgba(0,230,118,0.5)" } as const;

/*
  How decisively the 5D rating separates the sides — the badge that replaced `mode`, which
  could only ever read "Predicted" once the value read was withdrawn. Unlike /picks/smart,
  this surface publishes on level fixtures too, so `level` really does occur and is the state
  worth labelling: the model sees no separation, and the rationale says as much.

  Colour tracks how much the badge is claiming: neutral slate when the sides are level,
  through the header's neon blue, up to the green used for the favourite read.
*/
const AI_RECOMMEND_CONVICTIONS = {
  level: { label: "Level", color: "#9FBAD4" },
  narrow: { label: "Narrow", color: "#00CFFF" },
  ahead: { label: "Ahead", color: "#00CFFF" },
  clear: { label: "Clear", color: "#00E676" },
} as const;

const AIRecommendConvictionBadge = ({ conviction }: { conviction: Conviction }) => {
  const { label, color } = AI_RECOMMEND_CONVICTIONS[conviction];
  return (
    <span
      className="rounded-[4px] px-[5px] py-[1px] font-oxanium text-[9px] font-semibold uppercase leading-[13px] tracking-[0.4px]"
      style={{ color, border: `0.5px solid ${color}`, background: `${color}1A` }}
    >
      {label}
    </span>
  );
};

const AI_PANEL_SHELL =
  "relative flex min-h-[68px] w-full items-start justify-between rounded-[10px] px-3 pb-2 pt-2";
const AI_PANEL_BACKGROUND = {
  background: "linear-gradient(to bottom, rgba(0,207,255,0.1), rgba(212,255,0,0.1))",
} as const;

/**
 * The `/ai-recommend` read: a selection, why the model made it, and — only when there is a
 * live quote — a price to stake against.
 *
 * Three states the endpoint distinguishes, all of which have to look different:
 *
 *  - open with a price: bookable, so the whole panel is the CTA.
 *  - open with `odds: null`: the pricing engine has not opened this market. The selection and
 *    the rationale are still the model's read, so they render; the price and the Bet button
 *    do not exist. Deliberately no fallback to the match's own 1X2 quote — that price was
 *    not the one this pick was made against, and the user would be staking on the difference.
 *  - closed with a price: an indicative snapshot, not bookable. Greyed, labelled "Closed".
 */
const AIRecommendPanel = ({
  recommend,
  matchLabel,
  matchId,
  kickoffTime,
}: {
  recommend: MatchAIRecommendResponse;
  matchLabel: string;
  matchId: string;
  kickoffTime: number;
}) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  const { selectionLabel, odds, rationale, conviction, bettingClosed } = recommend;

  if (selectionLabel == null) return null;

  const body = (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[10px]"
        style={{
          padding: "0.5px",
          background: "linear-gradient(180deg, #00CFFF 0%, #D4FF00 100%)",
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      <div className="relative flex min-w-0 flex-1 flex-col items-start gap-[6px]">
        <div className="flex items-center gap-[6px]">
          <Sparkle size={15} weight="regular" className="shrink-0 text-[#00CFFF]" />
          <span
            className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px]"
            style={{
              background: "linear-gradient(90deg, #00CFFF, #D4FF00)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            AI recommends
          </span>
          {conviction && <AIRecommendConvictionBadge conviction={conviction} />}
        </div>
        <div className="flex w-full min-w-0 items-center gap-3 px-5">
          <span className="min-w-0 flex-1 truncate text-left font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            {selectionLabel}
          </span>
          {odds != null && (
            <span className="shrink-0 font-oxanium text-[20px] font-bold leading-9 text-[#00E676]">
              {formatScaledOdds(odds)}
            </span>
          )}
        </div>
        {rationale && (
          <p className="line-clamp-2 w-full px-5 text-left font-oxanium text-[10px] font-normal leading-[15px] tracking-[0.2px] text-[#9FBAD4]">
            {rationale}
          </p>
        )}
      </div>
      {odds != null && (
        <span className="relative flex h-[53px] w-[52px] shrink-0 items-center justify-center font-oxanium text-[16px] font-semibold leading-6 text-[#00E676]">
          {bettingClosed ? "Closed" : "Bet →"}
        </span>
      )}
    </>
  );

  if (odds == null || bettingClosed) {
    return (
      <div
        className={`${AI_PANEL_SHELL} ${odds == null ? "" : "opacity-50 grayscale"}`}
        style={AI_PANEL_BACKGROUND}
      >
        {body}
      </div>
    );
  }

  return (
    <button
      onClick={() => openDrawer(matchLabel, selectionLabel, odds, matchId, kickoffTime)}
      className={AI_PANEL_SHELL}
      style={AI_PANEL_BACKGROUND}
    >
      {body}
    </button>
  );
};

const WhoWillWinCard = ({
  match,
  showAIRecommends,
}: {
  match: Match;
  showAIRecommends: boolean;
}) => {
  const openDrawer = useAppStore((s) => s.openDrawer);
  const queryClient = useQueryClient();
  const { data: pollData } = useQuery({ queryKey: ["matchPoll", match.id], queryFn: () => getMatchPoll(match.id) });
  const { data: aiRecommend } = useQuery({
    queryKey: ["matchAIRecommend", match.id],
    queryFn: () => getMatchAIRecommend(match.id),
    enabled: showAIRecommends,
  });
  const voteMutation = useMutation({
    mutationFn: (option: "home" | "draw" | "away") => postMatchPollVote(match.id, option),
    onSuccess: (data) => queryClient.setQueryData(["matchPoll", match.id], data),
  });
  const deleteVoteMutation = useMutation({
    mutationFn: () => deleteMatchPollVote(match.id),
    onSuccess: (data) => queryClient.setQueryData(["matchPoll", match.id], data),
  });

  const live = isActuallyLive(match);
  const voted = pollData?.yourVote ?? null;
  const pollIsClosed = pollData?.isClosed === true;
  const showResults = live || pollIsClosed || voted !== null;
  const canVote = !live && !pollIsClosed && pollData != null;
  const voteTotal = pollData?.totalVotes ?? 0;
  const pct = pollData?.percentages ?? { home: 0, draw: 0, away: 0 };
  const isVoting = voteMutation.isPending || deleteVoteMutation.isPending;
  const votedLabel = voted === "home" ? match.homeTeam : voted === "away" ? match.awayTeam : voted === "draw" ? "Draw" : null;

  const options: { key: "home" | "draw" | "away"; label: string }[] = [
    { key: "home", label: "Home" },
    { key: "draw", label: "X" },
    { key: "away", label: "Away" },
  ];

  return (
    <SectionCard>
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full items-start justify-between">
          <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
            Who will win?
          </p>
          {showResults && (
            <p className="font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">
              Total Votes: {voteTotal.toLocaleString()}
            </p>
          )}
        </div>

        <div className="flex w-full max-w-[272px] items-center justify-between">
          <div className="flex h-[39px] w-[39px] items-center justify-center rounded-[6.5px] bg-white/[0.03]">
            <Logo src={match.homelogo} alt={`${match.homeTeam} logo`} className="h-9 w-9 text-[26px]" />
          </div>
          <span className="w-[63px] text-center font-oxanium text-[15.5px] font-semibold leading-[23px] text-[#F1F9FF]">
            VS
          </span>
          <div className="flex h-[39px] w-[39px] items-center justify-center rounded-[6.5px] bg-white/[0.03]">
            <Logo src={match.awayLogo} alt={`${match.awayTeam} logo`} className="h-9 w-9 text-[26px]" />
          </div>
        </div>

        {canVote && (
          <div className="flex h-12 w-full gap-[6px]">
            {options.map((o) => (
              <button
                key={o.key}
                onClick={() => (voted === o.key ? deleteVoteMutation.mutate() : voteMutation.mutate(o.key))}
                disabled={isVoting}
                className="flex min-w-0 flex-1 items-center justify-center rounded-[8px] px-[6px] transition-all disabled:opacity-60"
                style={voted === o.key ? VOTE_ACTIVE : VOTE_IDLE}
              >
                <span
                  className={`font-oxanium text-[16px] font-semibold leading-6 ${
                    voted === o.key ? "text-[#0B151F]" : "text-[#00E676]"
                  }`}
                >
                  {o.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {!canVote && votedLabel && (
          <div className="flex items-center gap-2">
            <FlagBanner size={20} className="text-[#00E676]" />
            <span className="font-oxanium text-[12px] text-[#9FBAD4]">
              You voted <span className="font-semibold text-[#F1F9FF]">{votedLabel}</span>
            </span>
          </div>
        )}

        {showResults && (
          <div className="flex w-full flex-col gap-[5px]">
            <div className="flex h-[10px] w-full gap-[2px] overflow-hidden rounded-[5px]">
              <div className="h-full rounded-l-[5px] bg-[#00E676]" style={{ width: `${pct.home}%` }} />
              <div className="h-full bg-[#9FBAD4]" style={{ width: `${pct.draw}%` }} />
              <div className="h-full rounded-r-[5px] bg-[#00CFFF]" style={{ width: `${pct.away}%` }} />
            </div>
            <div className="flex w-full items-start justify-between">
              <span className="text-[10px] font-bold leading-[15px] text-[#00E676]">{pct.home}% Home</span>
              <span className="text-[10px] leading-[15px] text-[#9FBAD4]">{pct.draw}% Draw</span>
              <span className="text-[10px] font-bold leading-[15px] text-[#00CFFF]">{pct.away}% Away</span>
            </div>
          </div>
        )}

        {showAIRecommends && aiRecommend != null && (
          <AIRecommendPanel
            recommend={aiRecommend}
            matchLabel={`${match.homeTeam} vs ${match.awayTeam}`}
            matchId={match.id}
            kickoffTime={match.earliestKickoff ?? match.kickoffUtc}
          />
        )}
      </div>
    </SectionCard>
  );
};

// ─── Composition ───────────────────────────────────────────────────────────────
export type MatchPhase = "prematch" | "live" | "postmatch";

export const resolveMatchPhase = (match: Match): MatchPhase =>
  isMatchFinished(match) ? "postmatch" : isActuallyLive(match) ? "live" : "prematch";

const formatOverviewDate = (date: string | null) => {
  if (!date) return "TBD";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "2-digit" }).format(parsed);
};

/*
  The preview is editorial — standings, form, team news, head-to-head, venue, weather — so
  the card carries no odds, no tip and no betting CTA. Generation can degrade to excerpt-only
  (`headline: null`), so the matchup stands in for the headline rather than dropping the card.
*/
export const adaptBriefing = (briefing: MatchBriefingResponse | undefined, match: Match): MatchOfficialPost | null => {
  if (briefing?.status !== "ready") return null;
  const title = briefing.headline?.trim() || (briefing.excerpt?.trim() ? `${match.homeTeam} vs ${match.awayTeam}` : "");
  if (!title) return null;
  return {
    title,
    body: briefing.excerpt ?? undefined,
    fullBody: briefing.body ?? undefined,
    image: briefing.imageUrl ?? undefined,
  };
};

const weatherIcon = (main: string) => {
  const normalized = main.toLowerCase();
  if (normalized.includes("rain") || normalized.includes("drizzle")) return "🌧️";
  if (normalized.includes("snow")) return "🌨️";
  if (normalized.includes("thunder")) return "⛈️";
  if (normalized.includes("cloud")) return "☁️";
  if (normalized.includes("clear")) return "☀️";
  return "🌤️";
};

const adaptInfo = (info?: MatchInfoResponse): MatchStadiumInfo | null => {
  if (!info) return null;
  const place = [info.stadium.city, info.stadium.country].filter(Boolean).join(", ");
  const hasInfo = info.stadium.name || place || info.stadium.capacity != null || info.stadium.surface || info.referee || info.weather;
  if (!hasInfo) return null;
  return {
    name: info.stadium.name ?? "Venue TBA",
    city: place || undefined,
    capacity: info.stadium.capacity ?? undefined,
    surface: info.stadium.surface ?? undefined,
    referee: info.referee?.name,
    weatherIcon: info.weather ? weatherIcon(info.weather.main) : undefined,
    weatherTemp: info.weather?.tempC != null ? `${info.weather.tempC}°C` : info.weather?.main,
  };
};

const adaptForm = (response: MatchFormResponse | undefined, match: Match) => {
  if (!response || (response.home.length === 0 && response.away.length === 0)) return null;
  const teamForm = (
    entries: MatchFormResponse["home"],
    team: string,
    logo: string,
  ): MatchTeamForm => ({
    team,
    logo,
    results: entries.map((entry) => ({
      result: entry.result,
      homeGoals: entry.venue === "home" ? entry.teamScore : entry.opponentScore,
      awayGoals: entry.venue === "home" ? entry.opponentScore : entry.teamScore,
      wasHome: entry.venue === "home",
      opponentLogo: entry.opponent.logo,
      opponentName: entry.opponent.name,
    })),
  });
  return {
    home: teamForm(response.home, match.homeTeam, match.homelogo),
    away: teamForm(response.away, match.awayTeam, match.awayLogo),
  };
};

const adaptH2h = (response?: MatchH2hResponse): MatchHeadToHead | null => {
  const value = response?.h2h;
  if (!value) return null;
  return {
    homeWins: value.homeTeamWins,
    draws: value.draws,
    awayWins: value.awayTeamWins,
    lastMeeting: value.lastMeeting
      ? {
          competition: value.lastMeeting.league ?? "Competition",
          date: value.lastMeeting.date ?? "Date unavailable",
          homeTeam: value.lastMeeting.homeTeam,
          awayTeam: value.lastMeeting.awayTeam,
          homeLogo: value.lastMeeting.homeLogo,
          awayLogo: value.lastMeeting.awayLogo,
          homeScore: value.lastMeeting.homeScore,
          awayScore: value.lastMeeting.awayScore,
        }
      : undefined,
  };
};

const adaptStandings = (response: MatchStandingsResponse | undefined, match: Match): MatchStandingRow[] => {
  if (!response) return [];
  return ([
    response.home ? { entry: response.home, team: match.homeTeam, logo: match.homelogo } : null,
    response.away ? { entry: response.away, team: match.awayTeam, logo: match.awayLogo } : null,
  ] as const).filter((item): item is NonNullable<typeof item> => item !== null).map(({ entry, team, logo }) => ({
    team,
    logo,
    competition: entry.leagueName,
    ranking: entry.rank,
    played: entry.played,
    won: entry.win,
    drawn: entry.draw,
    lost: entry.lose,
    goalsFor: entry.goalsFor,
    goalsAgainst: entry.goalsAgainst,
    goalDiff: entry.goalsDiff,
    points: entry.points,
  }));
};

const adaptStats = (response?: MatchStatsResponse): MatchTopStat[] => {
  const stats = response?.stats;
  if (!stats) return [];
  const rows: MatchTopStat[] = [];
  const add = (label: string, pair: { home: number; away: number } | null, suffix = "") => {
    if (pair) rows.push({ label, home: `${pair.home}${suffix}`, away: `${pair.away}${suffix}`, homeValue: pair.home, awayValue: pair.away });
  };
  if (stats.ballPossession) {
    rows.push({
      label: "Ball Possession",
      home: `${stats.ballPossession.home}%`,
      away: `${stats.ballPossession.away}%`,
      homeValue: stats.ballPossession.home,
      awayValue: stats.ballPossession.away,
      kind: "possession",
    });
  }
  add("Expected Goals (xG)", stats.expectedGoals);
  add("Total Shots", stats.totalShots);
  add("Shots on Target", stats.shotsOnTarget);
  add("Corners", stats.corners);
  if (stats.fouls) {
    rows.push({
      label: "Fouls",
      home: String(stats.fouls.home),
      away: String(stats.fouls.away),
      homeValue: stats.fouls.home,
      awayValue: stats.fouls.away,
      kind: "cards",
      homeYellow: stats.yellowCards?.home,
      awayYellow: stats.yellowCards?.away,
      homeRed: stats.redCards?.home,
      awayRed: stats.redCards?.away,
    });
  }
  return rows;
};

/**
 * Map a timeline event onto an icon variant. The API's coarse `type` needs
 * refining in two places:
 *  - `card` carries the colour in `card`; a second yellow draws as a red, which
 *    is what we want. Cached responses predating that field fall back to the
 *    icon — never the text, which contains the team name.
 *  - `goal` also covers own goals and missed penalties; the icon (❌) and the
 *    text distinguish them, and drawing all three as a scored goal is wrong.
 */
export const timelineEventType = (
  event: MatchTimelineEvent,
): MatchOverviewEvent["type"] => {
  const text = event.text.toLowerCase();
  switch (event.type) {
    case "subst":
      return "sub";
    case "card": {
      const colour = event.card ?? (event.icon.includes("🟥") ? "red" : "yellow");
      return colour === "yellow" ? "yellow" : "red";
    }
    case "goal":
      if (event.icon.includes("❌") || text.includes("missed penalty")) return "missed-pen";
      if (text.includes("own goal")) return "own-goal";
      return "goal";
    case "var":
      return "var";
    default:
      return "other";
  }
};

export const adaptTimeline = (response?: MatchTimelineResponse): MatchOverviewEvent[] =>
  response?.events.map((event) => ({
    id: event.id,
    minute: event.min,
    side: event.side,
    type: timelineEventType(event),
    primary: event.text,
  })) ?? [];

const adaptNextMatches = (response?: MatchNextMatchResponse): MatchNextFixture[] => {
  if (!response) return [];
  return [response.home, response.away].filter((entry): entry is NonNullable<typeof entry> => entry !== null).map((entry) => ({
    competition: entry.league.name,
    homeTeam: entry.homeTeam.name,
    awayTeam: entry.awayTeam.name,
    homeLogo: entry.homeTeam.logo,
    awayLogo: entry.awayTeam.logo,
    date: formatOverviewDate(entry.date),
    time: entry.date ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(entry.date)) : "TBD",
    timezone: "",
  }));
};

// The API returns raw signed momentum weights (e.g. -32..54); the chart expects
// values in [-1, 1], so normalise by the largest absolute value in the series.
export const adaptMomentum = (response?: MatchMomentumResponse): MatchMomentum | undefined => {
  const momentum = response?.momentum;
  if (!momentum || momentum.points.length === 0) return undefined;
  const peak = Math.max(...momentum.points.map((p) => Math.abs(p.value)), 0);
  const scale = peak > 0 ? 1 / peak : 0;
  return {
    points: momentum.points.map((p) => ({ minute: p.minute, value: p.value * scale })),
    fullTimeMinute: momentum.maxMinute,
    goals: momentum.goals,
  };
};

export const adaptRatings = (
  response?: MatchRatingsResponse,
): { home: MatchPlayerRating[]; away: MatchPlayerRating[] } | undefined => {
  const ratings = response?.ratings;
  if (!ratings) return undefined;
  const map = (entry: MatchRatingEntry): MatchPlayerRating => ({
    name: entry.name,
    position: entry.position,
    rating: entry.rating,
    photo: entry.photo,
    mvp: entry.mvp,
  });
  if (ratings.home.length === 0 && ratings.away.length === 0) return undefined;
  return { home: ratings.home.map(map), away: ratings.away.map(map) };
};

export const adaptHighlight = (response?: MatchHighlightResponse): MatchHighlight | undefined => {
  const highlight = response?.highlight;
  if (!highlight || !highlight.title) return undefined;
  return {
    title: highlight.title,
    thumbnail: highlight.thumbnail,
    videoUrl: highlight.videoUrl,
    postedAgo: highlight.postedAgo,
  };
};

export const MatchOverview = ({ match }: { match: Match }) => {
  const phase = resolveMatchPhase(match);
  const showPrematchResources = phase !== "live";
  const showLiveResources = phase !== "prematch";
  // Every scored fixture now gets a preview, so `pending` (generation queued) is a normal
  // first response rather than a rare one — poll until it lands instead of waiting for a
  // remount. `unavailable` is terminal: stop.
  const { data: briefing } = useQuery({
    queryKey: ["matchBriefing", match.id],
    queryFn: () => getMatchBriefing(match.id),
    enabled: showPrematchResources,
    refetchInterval: (query) => (query.state.data?.status === "pending" ? 30_000 : false),
  });
  const { data: info } = useQuery({ queryKey: ["matchInfo", match.id], queryFn: () => getMatchInfo(match.id), enabled: showPrematchResources });
  const { data: formResponse } = useQuery({ queryKey: ["matchForm", match.id], queryFn: () => getMatchForm(match.id), enabled: showPrematchResources });
  const { data: h2hResponse } = useQuery({ queryKey: ["matchH2h", match.id], queryFn: () => getMatchH2h(match.id), enabled: showPrematchResources });
  const { data: standingsResponse } = useQuery({ queryKey: ["matchStandings", match.id], queryFn: () => getMatchStandings(match.id), enabled: showPrematchResources });
  const { data: statsResponse } = useQuery({ queryKey: ["matchStats", match.id], queryFn: () => getMatchStats(match.id), enabled: showLiveResources, refetchInterval: phase === "live" ? 15_000 : false });
  const { data: timelineResponse } = useQuery({ queryKey: ["matchTimeline", match.id], queryFn: () => getMatchTimeline(match.id), enabled: showLiveResources, refetchInterval: phase === "live" ? 15_000 : false });
  const { data: nextMatchResponse } = useQuery({ queryKey: ["matchNextMatch", match.id], queryFn: () => getMatchNextMatch(match.id), enabled: phase === "postmatch" });
  const { data: momentumResponse } = useQuery({ queryKey: ["matchMomentum", match.id], queryFn: () => getMatchMomentum(match.id), enabled: showLiveResources, refetchInterval: phase === "live" ? 15_000 : false });
  const { data: ratingsResponse } = useQuery({ queryKey: ["matchRatings", match.id], queryFn: () => getMatchRatings(match.id), enabled: phase === "postmatch" });
  const { data: highlightResponse } = useQuery({ queryKey: ["matchHighlight", match.id], queryFn: () => getMatchHighlight(match.id), enabled: phase === "postmatch" });

  const briefingPost = adaptBriefing(briefing, match);
  const stadiumInfo = adaptInfo(info);
  const matchForm = adaptForm(formResponse, match);
  const headToHead = adaptH2h(h2hResponse);
  const standingRows = adaptStandings(standingsResponse, match);
  const topStats = adaptStats(statsResponse);
  const timelineEvents = adaptTimeline(timelineResponse);
  const nextFixtures = adaptNextMatches(nextMatchResponse);
  const momentum = adaptMomentum(momentumResponse);
  const playerRatings = adaptRatings(ratingsResponse);
  const highlightReel = adaptHighlight(highlightResponse);

  const poll = <WhoWillWinCard key="poll" match={match} showAIRecommends={phase === "prematch"} />;

  const officialPost = briefingPost ? (
    <OfficialPostCard key="official" post={briefingPost} />
  ) : null;
  const stadium = stadiumInfo ? <StadiumInfoCard key="stadium" stadium={stadiumInfo} /> : null;
  const form = matchForm ? (
      <FormCard key="form" home={matchForm.home} away={matchForm.away} />
    ) : null;
  const h2h = headToHead ? (
    <HeadToHeadCard key="h2h" h2h={headToHead} homeLogo={match.homelogo} awayLogo={match.awayLogo} />
  ) : null;
  const standings = standingRows.length > 0 ? (
      <StandingsCard key="standings" standings={standingRows} />
    ) : null;
  // A started match whose momentum has answered (null when the provider has no statistics) still gets the card, saying
  // there is no data, rather than leaving a hole (or, before, a flat line).
  const matchDataAnswered = showLiveResources && momentumResponse !== undefined;
  const matchData = topStats.length > 0 || momentum || matchDataAnswered ? (
      <MatchDataCard
        key="matchData"
        momentum={momentum}
        stats={topStats}
        live={phase === "live"}
        homeLogo={match.homelogo}
        awayLogo={match.awayLogo}
      />
    ) : null;
  const events = timelineEvents.length > 0 ? (
      <EventsCard
        key="events"
        events={timelineEvents}
        finished={phase === "postmatch"}
        shootout={match.status.short === "P" || match.status.short === "PEN"}
        finalScore={
          match.homeScore != null && match.awayScore != null
            ? `${match.homeScore}-${match.awayScore}`
            : undefined
        }
        // `extra` is the stoppage of the period the feed is in, so it only names the
        // second half's once the match ended there, or is in that added time now.
        secondHalfAddedTime={
          match.status.short === "FT" || (match.status.short === "2H" && (match.status.elapsed ?? 0) >= 90)
            ? match.status.extra
            : null
        }
      />
    ) : null;
  const ratings = playerRatings ? (
      <PlayerRatingsCard key="ratings" ratings={playerRatings} />
    ) : null;
  const highlight = highlightReel ? (
      <HighlightCard key="highlight" highlight={highlightReel} />
    ) : null;
  const nextMatch = nextFixtures.length > 0 ? (
      <NextMatchCard key="next" fixtures={nextFixtures} />
    ) : null;

  let sections: ReactNode[];
  if (phase === "prematch") {
    sections = [poll, officialPost, stadium, form, h2h, standings];
  } else if (phase === "live") {
    sections = [matchData, events, poll];
  } else {
    sections = [highlight, ratings, matchData, events, nextMatch, stadium, form, h2h, standings, poll];
  }

  return <>{sections.filter(Boolean)}</>;
};

export default MatchOverview;
