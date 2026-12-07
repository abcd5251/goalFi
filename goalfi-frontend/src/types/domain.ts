import type { TicketMatchStatus } from "@/lib/ticketMatchStatus";
import type { ParlayLegResult } from "@/lib/parlaySettlement";
/**
 * Domain types shared across the app.
 *
 * These lived in `src/data/mockData.ts` alongside hand-written demo fixtures, which made
 * every consumer look like it was importing mock data when all but one of the imports were
 * `import type`. The fixtures are gone — matches, feed, buzz and AI recommendations all
 * come from the matches API now — so this is the type module it always was.
 */

import type { ScaledOdds } from "@/lib/odds";
import type { Conviction, MatchValue } from "@/lib/matchValue";

export type MatchFixtureStatus = {
  long: string;
  short: string;
  elapsed: number | null;
  extra: number | null;
};


/**
 * Stable machine ids for the Analysis tab's five dimensions. Key copy and ordering off
 * these, never off `title` — the English wording is editorial and changes without notice.
 */
export type MatchAnalysisSectionKey = "core_power" | "defense" | "context" | "mentality" | "market";

export type MatchAnalysisRowKey =
  | "attacking_group_health"
  | "xgd_dominance"
  | "recent_form"
  | "h2h_record"
  | "defensive_lineup_integrity"
  | "fatigue"
  | "home_away_record"
  | "conditions"
  | "motivation"
  | "vibe"
  | "implied_probability";

/**
 * Which side the row favours. `null` is a real value, not a gap: equal readings, and rows
 * like Conditions that are a property of the venue rather than of either team. The scorer
 * compares the underlying 0-100 scores, which is why it cannot be re-derived here — "Fresh"
 * vs "Tired" and "4-1-1" vs "1-1-4" are not comparable as strings.
 */
export type MatchAnalysisAdvantage = "home" | "away" | null;

export interface MatchAnalysisRow {
  /** Absent on snapshots written before the keyed rework — those fixtures have all kicked off. */
  key?: MatchAnalysisRowKey;
  label: string;
  /**
   * Display-ready, carrying its own unit, sign or word ("8.1", "+1.18", "5W 1D", "Tired",
   * "55%"). Render verbatim: never parse, round or reformat it.
   */
  home: string;
  away: string;
  advantage: MatchAnalysisAdvantage;
}

export interface MatchAnalysisSection {
  key?: MatchAnalysisSectionKey;
  title: string;
  /** Percentage points of the 5D total — render as `${weight}%`. The five sum to 100. */
  weight: number;
  rows: MatchAnalysisRow[];
}

export interface Match {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeTeamId: string;
  awayTeamId: string;
  homelogo: string;
  awayLogo: string;
  league: string;
  leagueId: string;
  leagueBadge: string;
  kickoff: string;
  kickoffUtc: number; // Unix timestamp in seconds (UTC)
  bettingClosesAt?: string | null; // ISO timestamp supplied by the matches API
  bettingClosed?: boolean;
  /**
   * Betting state from the matches API (#113/#56). SUSPENDED: paused (e.g. stale Pinnacle
   * odds), may reopen. CLOSED: betting is over, same as `bettingClosed`. Absent on a backend
   * that predates it — then nothing changes.
   */
  marketStatus?: "OPEN" | "SUSPENDED" | "CLOSED";
  /**
   * matches-api `regularTimeResultStatus` (#40): `non_standard` while a postponed/suspended
   * match's refund window is open, `refund` once it has passed. Not on `/profile/bets`.
   */
  regularTimeResultStatus?: "available" | "pending" | "non_standard" | "refund";
  /** Earliest kickoff across markets; drives all countdown / lockdown logic. */
  earliestKickoff?: number;
  isLive: boolean;
  minute?: number;
  status: MatchFixtureStatus;
  homeScore: number;
  awayScore: number;
  /**
   * Quoted 1X2 price, keyed `MATCH_ODDS_1X2` on the wire. `null` when the market is
   * closed or unpriced.
   *
   * Every odds value on this type is a `ScaledOdds` — an integer, decimal odds x1000
   * (2.78 -> 2780), the representation `placeBet.odds` takes on-chain. It is the
   * binding price: display it with `formatScaledOdds`, compute payouts from it with
   * `payoutBaseUnits`, and pass it to /sign-bet unmodified. See `src/lib/odds.ts`.
   */
  odds: { home: ScaledOdds; draw: ScaledOdds; away: ScaledOdds } | null;
  /** Quoted handicap prices, one entry per line (`HANDICAP`). Empty when closed. */
  handicapOdds: { home: ScaledOdds; away: ScaledOdds; line: string }[];
  /** Quoted totals prices, one entry per line (`OVER_UNDER`). Empty when closed. */
  overUnderOdds: { over: ScaledOdds; under: ScaledOdds; line: string }[];
  /** Not an on-chain MarketType, so it stays off `markets`. Currently always empty. */
  correctScoreOdds: { score: string; odds: ScaledOdds }[];
  oddsDebug?: {
    freshness?: {
      pinnacleFetchedAt?: string;
      betfairFetchedAt?: string;
      isFresh?: boolean;
    };
    h2h?: {
      betfair?: { back: { home: number; draw: number; away: number } };
      pinnacle?: { price: { home: number; draw: number; away: number } };
    };
    spreads?: {
      lines: {
        line: number;
        pinnacle?: { home: number; away: number };
        betfair?: { back: { home: number; away: number } };
      }[];
    };
    totals?: {
      lines: {
        line: number;
        pinnacle?: { over: number; under: number };
        betfair?: { back: { over: number; under: number } };
      }[];
    };
  };
  /** Only ever true when the request carried a Bearer token — false when logged out. */
  isFavorited: boolean;
  /**
   * 🔥 HOT — the odds have moved over the last 24h and/or the fixture is drawing
   * votes, weighted by league. Computed by the matches API; never derived here.
   */
  isHot: boolean;
  /**
   * 💎 VALUE — the model rates the best 1X2 outcome materially better than the
   * market prices it. Expect false essentially always: house prices are Pinnacle
   * devigged plus our margin, so clearing that line would need the 5D model to
   * beat Pinnacle by more than the margin. 🔥 HOT carries the live signal; this
   * stays a boolean for contract stability.
   *
   * Independent of `isHot`: a match can carry both, one, or neither. Both are
   * false once betting is closed, so live and finished fixtures never badge.
   * The display rule — HOT wins when both are true — lives in the card.
   */
  isValue: boolean;
  /**
   * Per-selection model metrics, keyed like `markets`, filling the Confirm Bet
   * tiles. Each market is null when betting is closed, the market is unpriced,
   * or the fixture has no 5D analysis — hide the tiles, never default them.
   */
  value: MatchValue;
  yellowCards: { home: number; away: number };
  redCards: { home: number; away: number };
  possession: { home: number; away: number } | null;
  shots: { home: number; away: number } | null;
  shotsOnTarget: { home: number; away: number } | null;
  radarHome: number[];
  radarAway: number[];
  /** 5D expected strength per side (0-100, one decimal). Not an average of the radar. */
  strengthScore?: { home: number; away: number } | null;
  /**
   * Analysis-tab read of the 5D numbers in this same payload: which side rates higher,
   * which dimension drives the gap, and whether the market agrees. Quotes no percentage
   * and never claims a price is wrong. Two or three sentences — render it whole, at its
   * natural height, never truncated or boxed to a fixed size. Empty until the backend
   * has one.
   */
  aiSummary?: string | null;
  specSheet: { label: string; home: string; away: string; homeAdv: boolean }[];
  /**
   * The Analysis tab's dimension breakdown, frozen at kickoff. Empty when the fixture has
   * no 5D snapshot — more than 14 days out, or scoring failed — in which case the tab shows
   * a placeholder rather than zeros.
   */
  sections: MatchAnalysisSection[];
}

/**
 * A transfer card is either an upstream-confirmed move (API-Football) or an AI-extracted
 * report verified against the source article. Both render from one component; `status`
 * selects the chrome.
 */
export type TransferCardStatus = "confirmed" | "rumor";

export type TransferDealType = "permanent" | "loan" | "loan_return" | "free" | "unknown";

/**
 * How far along a reported deal is. `completed` means the outlet reports it as done —
 * still a rumor by our definition, since API-Football has not carried it yet — and it is
 * the most common stage in practice, because the news cron runs every five minutes while
 * the transfers cron runs daily. Those cards convert to confirmed ones within about a day.
 */
export type RumorStage =
  | "interest"
  | "talks"
  | "advanced"
  | "agreed"
  | "medical"
  | "completed";

export interface FeedItem {
  id: string;
  // `ai-kickoff` (the AI handicap card) is gone: `/picks/handicap` is withdrawn and always
  // serves an empty list, so the card can never be populated.
  type: "flash" | "highlight" | "transfer" | "ai-confidence" | "ai-ou" | "ai-heatmap" | "ai-sniper" | "ai-combo" | "ai-buzz" | "ai-glory";
  headline?: string;
  timestamp?: string;
  /** Rumor cards put the article image here; arbitrary aspect ratio, and null is normal. */
  thumbnail?: string | null;
  caption?: string;
  videoDuration?: string;
  videoUrl?: string;
  embedUrl?: string;
  url?: string;
  trendingNow?: boolean;
  subLabel?: string;
  playerName?: string;
  fromClub?: string | null;
  toClub?: string | null;
  /**
   * Ready-to-display string in the source's own currency: "€30M", "£51.4M", "Loan",
   * "Free transfer", "Loan return". Currencies are never converted — rumors usually
   * quote £ and confirmed transfers €, and both render as served.
   *
   * Null means the source named nothing worth a line, and the card hides the whole row.
   * This is the common state, not the exception: only ~25% of confirmed cards carry a
   * money amount. It replaces the raw junk the endpoint used to serve ("N/A",
   * "Transfer"), which is how the old card came to print "TRANSFER FEE: TRANSFER".
   */
  fee?: string | null;
  /**
   * Which of the two transfer cards this is. `credibility` used to sit here, hardcoded
   * to 100 on every row, so the bar it drove was always full and measured nothing. The
   * reported-vs-confirmed distinction lives here instead, and the only real confidence
   * number — a rumor's — is served by the detail endpoint, where the source list can
   * justify it. Never render a confidence bar on a card.
   */
  status?: TransferCardStatus;
  /**
   * Player headshot, 150x150 with a background (not a transparent cutout). Display at
   * <=120 css-px or it softens. Null when upstream omitted the player id, and *always*
   * null on rumors — news never yields a player id — so an initials fallback is
   * mandatory, and the rumor layout uses the article thumbnail in that slot instead.
   */
  playerPhoto?: string | null;
  /** Club crests are NOT square (Spurs is 82x150). Contain in a fixed box, never crop. */
  fromClubLogo?: string | null;
  toClubLogo?: string | null;
  dealType?: TransferDealType;

  // ---- rumor cards only; null on every confirmed card ----
  stage?: RumorStage | null;
  /**
   * One sentence quoted verbatim from the article — the outlet's assertion about an
   * unconfirmed deal, never our copy — so it is styled as a quotation and attributed.
   * Null is possible; omit the block.
   */
  quote?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  /** >1 renders as "The Guardian +2 more". */
  sourceCount?: number | null;

  matchId?: string;
  matchLabel?: string;
  aiConfidence?: number;
  aiTeam?: string;
  /** Quoted price of the recommended selection, scaled x1000. */
  aiOdds?: ScaledOdds;
  aiMarketLabel?: string;
  aiWarning?: string;
  heatValue?: number;
  targetScore?: string;
  homeTeam?: string;
  awayTeam?: string;
  homeLogo?: string;
  awayLogo?: string;
  league?: string;
  selectionLabel?: string;
  /**
   * `/picks/smart` card copy, served ready to render, e.g. "Rated clearly ahead — 79.0 to
   * 68.3". Print it as-is; the band wording is owned server-side.
   */
  note?: string;
  /** How decisively the 5D rating separates the sides — the card's emphasis. */
  conviction?: Conviction;
  /** Expected Strength Score per side, as served by the pick. */
  strengthScore?: { home: number; away: number };
  /** Leader minus trailer, 1 decimal. */
  ratingGap?: number;
  /** Over/under ladder confidence (0–100). 1x2 picks publish no probability. */
  confidence?: number;
  line?: string | null;
  styleLabel?: string;
  goalTendencyScore?: number;
  heatIndex?: number;
  winCondition?: { goals: number; direction: string };
  insight?: string;
  bettingClosesAt?: string;
  kickoffAt?: string;
  parlayLegs?: {
    match: string;
    pick: string;
    odds?: ScaledOdds;
    tier?: string;
    /** The leg's fixture — what /sign-bet needs to place the parlay. */
    matchId?: string;
    kickoffAt?: string;
    explicitPick?: { market: string; selection: string; line: string | null };
  }[];
  /** Combined parlay price, scaled x1000 — the product of the quoted legs. */
  parlayMultiplier?: ScaledOdds;
  /** Smart parlay only: the market's chance every leg lands, 0–1 (not the AI's). */
  parlayHitProbability?: number;
  /** Smart parlay only: the server's Low / Medium / High band for `parlayHitProbability`. */
  parlayRiskLevel?: "low" | "medium" | "high";
  buzzQuestion?: string;
  gloryTitle?: string;
}

/** One outlet's report of a rumored deal, for the detail sheet's reporting timeline. */
export interface TransferSource {
  sourceName: string;
  url: string;
  publishedAt: string | null;
  title: string | null;
  stage: RumorStage | null;
}

/**
 * GET /feed/transfers/:id — the card plus what only the sheet shows.
 *
 * `confidence` is omitted from the card's own type on purpose: a bare percentage invites
 * "percent of what?" with no answer a card has room for, so it appears only here, beside
 * the source list that justifies it. `FeedItem.confidence` is the unrelated over/under
 * pick confidence, hence the `Omit`.
 */
export interface FeedTransferDetail extends Omit<FeedItem, "confidence"> {
  /** 10–95 for rumors, null for confirmed cards. */
  confidence?: number | null;
  sources?: TransferSource[];
  /** Set once real transfer data confirmed this rumor — the "we called it" moment. */
  resolvedAt?: string | null;
}

export interface BuzzTopic {
  id: string;
  kolName: string;
  kolAvatar: string;
  kolRole?: string;
  volLabel?: string;
  question: string;
  yesPrice: number;
  noPrice: number;
  comments: { user: string; text: string }[];
  commentCount: number;
  participants: number;
  endsIn: string;
  pool: number;
}

export interface ParlayLeg {
  id: string;
  matchId: string;
  matchLabel: string;
  /** Kickoff captured from the match that created this leg (Unix seconds UTC). */
  kickoffTime?: number;
  selection: string;
  /** The pick as the server named it (`/parlay/smart`), so no label needs parsing. */
  explicitPick?: { market: string; selection: string; line: string | null };
  /** The leg's quoted price, scaled x1000 — combine with `combineScaledOdds`. */
  odds: ScaledOdds;
  status?: "valid" | "invalid";
  /**
   * A placed parlay's per-leg result (spec §5), from `/profile/bets`
   * `legDetails[].status` (risk-engine #105). Always absent on cart legs.
   */
  result?: ParlayLegResult;
  /** A placed parlay's per-leg fixture state, from `/profile/bets` `legDetails[].matchStatus`. */
  matchStatus?: TicketMatchStatus;
}

export interface AIScoreDimension {
  corePower: number;
  defensive: number;
  environmental: number;
  mental: number;
  marketOdds: number;
  total: number;
}

export interface AIRecommendation {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string;
  awayLogo: string;
  league: string;
  leagueBadge: string;
  kickoff: string;
  kickoffUtc: number;
  homeScores: AIScoreDimension;
  awayScores: AIScoreDimension;
  scoreDiff: number;
  drawProbability: number;
  aiHomeWinRate: number;
  aiAwayWinRate: number;
  aiDrawWinRate: number;
  selection: "home" | "away" | "draw";
  selectionLabel: string;
  marketLabel: string;
  valueCoefficient: number;
  tier: "SS" | "S";
  marketHeat: number;
  rankScore: number;
  aiConfidence: number;
  aiBriefing: string;
  anomalyFactors: string[];
  homeOdds: number;
  drawOdds: number;
  awayOdds: number;
  odds: number;
}

// Pre-calculated 5D recommendations based on the scoring formula