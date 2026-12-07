import type { BuzzTopic, FeedItem, FeedTransferDetail, Match, MatchAnalysisRow, MatchAnalysisRowKey, MatchAnalysisSection, MatchAnalysisSectionKey, ParlayLeg, MatchFixtureStatus, TransferCardStatus } from "@/types/domain";
import {
  getAccessToken,
  getRefreshToken,
  setTokens,
  clearTokens,
  refreshTokensOnce,
  handleSessionRevoked,
  SESSION_REVOKED_CODE,
  isSessionRevokedError,
  API_ORIGIN,
} from "@/lib/auth";
import { useAppStore } from "@/store/useAppStore";
import {
  signBet,
  type SignBetPayload as RiskEngineSignPayload,
  type SignBetResponse as RiskEngineSignResponse,
} from "@/services/riskEngine";
import type { TicketMatchStatus } from "@/lib/ticketMatchStatus";
import { parseProfileResponse, profileSchemas } from "@/lib/profileValidation";
import { ApiHttpError } from "@/lib/apiHttpError";
import { reportFallback } from "@/lib/fallback";
import { coerceScaledOdds, payoutBaseUnits, usdcFromNumber, type ScaledOdds } from "@/lib/odds";
import { fetchWithTimeout, RequestTimeoutError } from "@/lib/fetchWithTimeout";
import { normalizeMatchValue, type Conviction } from "@/lib/matchValue";
import type { ProfileParlayLegDetail } from "@/lib/parlayLegDetails";

const API_BASE = `${API_ORIGIN}/api/v1`;
const MATCHES_API_BASE = API_BASE;

const TRANSIENT_GET_STATUSES = new Set([502, 503, 504]);
const MAX_GET_ATTEMPTS = 3;
const GET_RETRY_BASE_DELAY_MS = 250;

type RawOdds = { home?: unknown; draw?: unknown; away?: unknown } | null | undefined;
type RawHandicapOdds = { home?: unknown; away?: unknown; line?: unknown };
type RawOverUnderOdds = { over?: unknown; under?: unknown; line?: unknown };

interface RawMatch extends Omit<
  Match,
  "kickoffUtc" | "earliestKickoff" | "odds" | "handicapOdds" | "overUnderOdds" | "radarHome" | "radarAway" | "correctScoreOdds" | "specSheet" | "oddsDebug" | "sections" | "status" | "homeTeamId" | "awayTeamId" | "leagueId" | "isHot" | "isValue" | "value"
> {
  /** Badges the matches API computes; absent on an older deploy, never inferred here. */
  isHot?: unknown;
  isValue?: unknown;
  /** Per-selection model metrics keyed by `MarketType`. */
  value?: unknown;
  kickoffUtc?: number;
  earliestKickoff?: number;
  /** Correct UTC unix timestamp provided by the API (seconds). */
  timestamp?: number;
  /** Odds keyed by on-chain `MarketType` — the field the matches API quotes from. */
  markets?: unknown;
  odds?: RawOdds | unknown;
  handicapOdds?: RawHandicapOdds[] | null;
  overUnderOdds?: RawOverUnderOdds[] | null;
  radarHome?: number[];
  radarAway?: number[];
  correctScoreOdds?: Match["correctScoreOdds"];
  specSheet?: Match["specSheet"];
  /** Analysis-tab dimension breakdown; validated field by field in `normalizeSections`. */
  sections?: unknown;
  oddsDebug?: Match["oddsDebug"];
  status?: MatchFixtureStatus;
  homeTeamId: string | number;
  awayTeamId: string | number;
  leagueId: string | number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Every odds value below leaves this module as a **scaled integer** (2.78 -> 2780) —
 * see `src/lib/odds.ts`. `coerceScaledOdds` also absorbs the pre-quantization decimal
 * shape, so the app renders correct prices on either side of the backend cutover, and
 * drops anything that is not a tradeable price rather than rendering a bogus button.
 */
function normalizeOdds(value: unknown): Match["odds"] {
  if (!isRecord(value)) return null;
  const home = coerceScaledOdds(value.home);
  const draw = coerceScaledOdds(value.draw);
  const away = coerceScaledOdds(value.away);
  if (home === null || draw === null || away === null) return null;

  return { home, draw, away };
}

/**
 * Lines arrive as `"2.5"` today, but a keyed-odds payload built straight off the
 * contract enums is just as likely to send the number. Accept both.
 */
function normalizeLine(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function normalizeHandicapOddsLine(value: unknown): Match["handicapOdds"][number] | null {
  if (!isRecord(value)) return null;
  const home = coerceScaledOdds(value.home);
  const away = coerceScaledOdds(value.away);
  const line = normalizeLine(value.line);
  if (home === null || away === null || line === null) return null;

  return { home, away, line };
}

function normalizeHandicapOdds(value: unknown): Match["handicapOdds"] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeHandicapOddsLine).filter((line): line is Match["handicapOdds"][number] => line !== null);
}

function normalizeOverUnderOddsLine(value: unknown): Match["overUnderOdds"][number] | null {
  if (!isRecord(value)) return null;
  const over = coerceScaledOdds(value.over);
  const under = coerceScaledOdds(value.under);
  const line = normalizeLine(value.line);
  if (over === null || under === null || line === null) return null;

  return { over, under, line };
}

function normalizeOverUnderOdds(value: unknown): Match["overUnderOdds"] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeOverUnderOddsLine).filter((line): line is Match["overUnderOdds"][number] => line !== null);
}

/**
 * Contract `MarketType` keys the matches API quotes its odds under. Both the label and
 * the raw enum index are accepted, mirroring what the risk engine takes on /sign-bet.
 *
 * The API delivers this as the top-level `markets` field:
 *   markets: {
 *     MATCH_ODDS_1X2: { home, draw, away } | null,
 *     OVER_UNDER:     [{ line, over, under }],
 *     HANDICAP:       [{ line, home, away }],
 *   }
 *
 * `odds` / `handicapOdds` / `overUnderOdds` are still emitted alongside it but are
 * deprecated, and a keyed object under `odds` was an interim shape. This reader takes
 * `markets` first and falls back through both older layouts per market, so no deploy is
 * coupled to the backend dropping the deprecated fields.
 */
const KEYED_ODDS_ALIASES = {
  matchOdds: ["MATCH_ODDS_1X2", "0"],
  overUnder: ["OVER_UNDER", "1"],
  handicap: ["HANDICAP", "2"],
} as const;

const ALL_KEYED_ODDS_KEYS = Object.values(KEYED_ODDS_ALIASES).flat() as readonly string[];

/** True when `odds` is the new enum-keyed object rather than a flat 1X2 record. */
function isKeyedOddsRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return ALL_KEYED_ODDS_KEYS.some((key) => value[key] !== undefined);
}

function pickKeyedOdds(record: Record<string, unknown>, aliases: readonly string[]): unknown {
  for (const alias of aliases) {
    if (record[alias] !== undefined && record[alias] !== null) return record[alias];
  }
  return undefined;
}

/** A single line object is as valid as a list of them — normalise to a list. */
function toLineArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return [value];
  return [];
}

const ANALYSIS_SECTION_KEYS = new Set<MatchAnalysisSectionKey>([
  "core_power", "defense", "context", "mentality", "market",
]);

const ANALYSIS_ROW_KEYS = new Set<MatchAnalysisRowKey>([
  "attacking_group_health", "xgd_dominance", "recent_form", "h2h_record",
  "defensive_lineup_integrity", "fatigue", "home_away_record", "conditions",
  "motivation", "vibe", "implied_probability",
]);

/**
 * The Analysis tab's dimension breakdown, as the match payload carries it.
 *
 * `home` / `away` are display-ready strings and are passed through untouched — they already
 * carry their unit, sign or word ("10.0", "+1.18", "5W 1D", "Fresh", "55%"), and parsing them
 * back into numbers is exactly the mistake this shape exists to prevent.
 *
 * `advantage` is only ever the scorer's own verdict. Anything that is not the literal "home"
 * or "away" — including a snapshot written before the field existed — becomes `null`, which
 * renders both columns neutral. It is never inferred from the strings: "Fresh" vs "Tired" and
 * "4-1-1" vs "1-1-4" cannot be ranked client-side.
 *
 * `key` is likewise optional. Snapshots are frozen at kickoff and only fixtures still to be
 * played get rescored, so the pre-rework documents — no `key`, older titles, raw 0-100 values
 * — stay on finished matches for good. They render as plain, unhighlighted rows.
 */
function normalizeSections(value: unknown): MatchAnalysisSection[] {
  if (!Array.isArray(value)) return [];
  const sections: MatchAnalysisSection[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    if (typeof raw.title !== "string" || !Array.isArray(raw.rows)) continue;
    const weight = typeof raw.weight === "number" && Number.isFinite(raw.weight) ? raw.weight : 0;
    const rows: MatchAnalysisRow[] = [];
    for (const rawRow of raw.rows) {
      if (!isRecord(rawRow)) continue;
      if (typeof rawRow.label !== "string") continue;
      if (typeof rawRow.home !== "string" || typeof rawRow.away !== "string") continue;
      rows.push({
        key: ANALYSIS_ROW_KEYS.has(rawRow.key as MatchAnalysisRowKey)
          ? (rawRow.key as MatchAnalysisRowKey)
          : undefined,
        label: rawRow.label,
        home: rawRow.home,
        away: rawRow.away,
        advantage: rawRow.advantage === "home" || rawRow.advantage === "away" ? rawRow.advantage : null,
      });
    }
    if (rows.length === 0) continue;
    sections.push({
      key: ANALYSIS_SECTION_KEYS.has(raw.key as MatchAnalysisSectionKey)
        ? (raw.key as MatchAnalysisSectionKey)
        : undefined,
      title: raw.title,
      weight,
      rows,
    });
  }
  return sections;
}

function normalizeMatch(match: RawMatch): Match {
  const radarHome = Array.isArray(match.radarHome) && match.radarHome.length === 5
    ? match.radarHome
    : [0, 0, 0, 0, 0];
  const radarAway = Array.isArray(match.radarAway) && match.radarAway.length === 5
    ? match.radarAway
    : [0, 0, 0, 0, 0];

  // `strengthScore` is its own 5D output, not the radar average — keep it only when
  // both sides are finite numbers so the UI can fall back rather than print NaN.
  const rawStrength: unknown = match.strengthScore;
  const strengthScore =
    isRecord(rawStrength) &&
    typeof rawStrength.home === "number" && Number.isFinite(rawStrength.home) &&
    typeof rawStrength.away === "number" && Number.isFinite(rawStrength.away)
      ? { home: rawStrength.home, away: rawStrength.away }
      : null;

  const aiSummary = typeof match.aiSummary === "string" ? match.aiSummary.trim() : "";

  // `markets` is the quoted source of truth; the keyed-`odds` interim shape and the
  // deprecated flat fields are read only where it leaves a market empty.
  const keyedOdds = isKeyedOddsRecord(match.markets)
    ? (match.markets as Record<string, unknown>)
    : isKeyedOddsRecord(match.odds)
      ? match.odds
      : null;

  let odds = keyedOdds
    ? normalizeOdds(pickKeyedOdds(keyedOdds, KEYED_ODDS_ALIASES.matchOdds))
    : normalizeOdds(match.odds);
  let handicapOdds = keyedOdds
    ? normalizeHandicapOdds(toLineArray(pickKeyedOdds(keyedOdds, KEYED_ODDS_ALIASES.handicap)))
    : normalizeHandicapOdds(match.handicapOdds);
  let overUnderOdds = keyedOdds
    ? normalizeOverUnderOdds(toLineArray(pickKeyedOdds(keyedOdds, KEYED_ODDS_ALIASES.overUnder)))
    : normalizeOverUnderOdds(match.overUnderOdds);

  if (keyedOdds) {
    if (!odds) odds = normalizeOdds(match.odds);
    if (handicapOdds.length === 0) handicapOdds = normalizeHandicapOdds(match.handicapOdds);
    if (overUnderOdds.length === 0) overUnderOdds = normalizeOverUnderOdds(match.overUnderOdds);
  }

  // There is deliberately no fallback to `oddsDebug` here. Those are raw upstream
  // Pinnacle/Betfair prices: not de-vigged, not margined, and above all not quoted —
  // the risk engine would never sign a ticket at one. Rendering them as a bettable
  // button is the "number on screen isn't the number that settles" bug in its purest
  // form. A market with no quoted price shows "Odds unavailable" instead.

  // The API's `timestamp` is the correct UTC unix timestamp — use it directly.
  // Do NOT reconstruct from matchDate + kickoff strings (they are local-time,
  // not UTC, and toKickoffUtc had no way to know the timezone).
  if (!(typeof match.timestamp === "number" && Number.isFinite(match.timestamp))) {
    console.warn(`[api] match ${match.id} missing timestamp – kickoffUtc will be wrong`);
  }
  const hasTimestamp = typeof match.timestamp === "number" && Number.isFinite(match.timestamp);
  if (!hasTimestamp) reportFallback("match-missing-timestamp", `match ${String(match.id)} has no kickoff timestamp; using now`);
  const kickoffUtc = hasTimestamp ? (match.timestamp as number) : Math.floor(Date.now() / 1000);
  const earliestKickoff = (typeof match.earliestKickoff === "number" && Number.isFinite(match.earliestKickoff))
    ? match.earliestKickoff
    : kickoffUtc;

  const rawMarketStatus = typeof (match as { marketStatus?: unknown }).marketStatus === "string"
    ? ((match as { marketStatus: string }).marketStatus.toUpperCase())
    : undefined;
  const marketStatus = rawMarketStatus === "OPEN" || rawMarketStatus === "SUSPENDED" || rawMarketStatus === "CLOSED"
    ? rawMarketStatus
    : undefined;

  const rawResultStatus = (match as { regularTimeResultStatus?: unknown }).regularTimeResultStatus;
  const regularTimeResultStatus =
    rawResultStatus === "available" || rawResultStatus === "pending" || rawResultStatus === "non_standard" || rawResultStatus === "refund"
      ? rawResultStatus
      : undefined;

  if (!match.status) reportFallback("match-missing-status", `match ${String(match.id)} has no status; assuming Not Started`);
  const status = match.status ?? { long: "Not Started", short: "NS", elapsed: null, extra: null };

  return {
    ...(match as Omit<Match, "kickoffUtc" | "earliestKickoff" | "odds" | "handicapOdds" | "overUnderOdds" | "radarHome" | "radarAway" | "correctScoreOdds" | "specSheet" | "oddsDebug" | "sections" | "isHot" | "isValue" | "value">),
    // The badges and the tiles are the API's judgement, not a client heuristic:
    // anything that is not an explicit `true` is not a badge, and a `value`
    // block that fails to parse leaves every market null so the tiles hide.
    isHot: match.isHot === true,
    isValue: match.isValue === true,
    value: normalizeMatchValue(match.value),
    kickoffUtc,
    earliestKickoff,
    marketStatus,
    regularTimeResultStatus,
    odds,
    handicapOdds,
    overUnderOdds,
    oddsDebug: match.oddsDebug,
    status,
    radarHome,
    radarAway,
    strengthScore,
    aiSummary,
    correctScoreOdds: Array.isArray(match.correctScoreOdds) ? match.correctScoreOdds : [],
    homeTeamId: String(match.homeTeamId),
    awayTeamId: String(match.awayTeamId),
    leagueId: String(match.leagueId),
    specSheet: Array.isArray(match.specSheet) ? match.specSheet : [],
    sections: normalizeSections(match.sections),
    yellowCards: match.yellowCards ?? { home: 0, away: 0 },
    redCards: match.redCards ?? { home: 0, away: 0 },
  };
}

function authHeaders(token?: string | null): Record<string, string> {
  const t = token ?? getAccessToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function clearAuthSession() {
  clearTokens();
  useAppStore.getState().clearAuth();
}

export const SESSION_EXPIRED_TEXT = "Session expired. Please sign in again.";
export const SESSION_REVOKED_TEXT = "You've been signed out. Please sign in again.";

/** A 401 whose body says SESSION_REVOKED: the user logged out somewhere. Never refreshed. */
async function isRevokedResponse(res: Response): Promise<boolean> {
  try {
    const body = await res.clone().json();
    return isRecord(body) && body.code === SESSION_REVOKED_CODE;
  } catch {
    return false;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function fetchWithTransientRetry(
  makeRequest: () => Promise<Response>,
  method: string,
): Promise<Response> {
  const canRetry = method === "GET";

  for (let attempt = 1; attempt <= MAX_GET_ATTEMPTS; attempt += 1) {
    try {
      const response = await makeRequest();
      if (
        !canRetry ||
        !TRANSIENT_GET_STATUSES.has(response.status) ||
        attempt === MAX_GET_ATTEMPTS
      ) {
        return response;
      }
    } catch (error) {
      // A request that hung for the whole deadline is not retried here: three silent attempts
      // would be a 75s wait. The caller (and react-query) decide whether to try again.
      if (!canRetry || attempt === MAX_GET_ATTEMPTS || error instanceof RequestTimeoutError) throw error;
    }

    await wait(GET_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
  }

  // The loop always returns or throws. This keeps TypeScript's control-flow
  // analysis honest if the retry constants are changed later.
  throw new Error("Request retry loop exhausted");
}

async function requestWithRetry<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  const method = (init?.method ?? "GET").toUpperCase();

  const makeRequest = (accessToken: string | null) =>
    fetchWithTimeout(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(accessToken),
        ...(init?.headers || {}),
      },
      credentials: "include",
    });

  let res = await fetchWithTransientRetry(() => makeRequest(token), method);

  // ── 401 → try refresh once, unless the session was revoked ─────────────
  if (res.status === 401 && await isRevokedResponse(res)) {
    handleSessionRevoked();
    useAppStore.getState().clearAuth();
    throw new Error(SESSION_REVOKED_TEXT);
  }

  if (res.status === 401) {
    const rt = getRefreshToken();
    if (rt) {
      try {
        const { accessToken, refreshToken } = await refreshTokensOnce(rt);
        setTokens(accessToken, refreshToken);
        res = await fetchWithTransientRetry(() => makeRequest(accessToken), method);
      } catch (error) {
        if (isSessionRevokedError(error)) {
          handleSessionRevoked();
          useAppStore.getState().clearAuth();
          throw new Error(SESSION_REVOKED_TEXT);
        }
        clearAuthSession();
        throw new Error(SESSION_EXPIRED_TEXT);
      }
    } else {
      clearAuthSession();
      throw new Error(SESSION_EXPIRED_TEXT);
    }
  }

  if (res.status === 401) {
    if (await isRevokedResponse(res)) {
      handleSessionRevoked();
      useAppStore.getState().clearAuth();
      throw new Error(SESSION_REVOKED_TEXT);
    }
    clearAuthSession();
    throw new Error(SESSION_EXPIRED_TEXT);
  }

  if (!res.ok) {
    let message = `API error (${res.status})`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch {
      // no-op
    }
    // Typed, so callers can tell "this route does not exist on this backend" from "this
    // route broke". Collapsing both into a bare Error is what put an unretryable Try
    // again button under the Career Growth Center. See `lib/apiHttpError.ts`.
    throw new ApiHttpError(res.status, message, url);
  }

  try {
    return await res.json() as T;
  } catch (error) {
    const method = init?.method ?? "GET";
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON response from ${method} ${url}: ${detail}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestWithRetry<T>(`${API_BASE}${path}`, init);
}

async function requestMatches<T>(path: string, init?: RequestInit): Promise<T> {
  return requestWithRetry<T>(`${MATCHES_API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers || {}),
    },
  });
}

export interface FeedResponse {
  items: FeedItem[];
  matchAlerts?: string[];
  /** Tagged by `type`; today only `smart_parlay`, shaped like `GET /parlay/smart`'s `parlay`. */
  recommendations?: FeedRecommendation[];
}

export type FeedRecommendation =
  | { type: "smart_parlay"; parlay: NonNullable<SmartParlayResponse["parlay"]> }
  | { type: string; [key: string]: unknown };

export interface MatchesResponse {
  matches: Match[];
}

export interface MatchTimelineEvent {
  id: string;
  min: string;
  icon: string;
  text: string;
  side: "home" | "away";
  type: "goal" | "card" | "subst" | "var" | "other";
  /**
   * Authoritative card colour, `null` on non-card rows. Never infer the colour
   * from `text` — it carries the team name, so "Lincoln Red Imps FC" used to
   * turn every booking into a sending-off.
   */
  card?: "yellow" | "red" | "second-yellow" | null;
}

export interface MatchTimelineResponse {
  events: MatchTimelineEvent[];
  /** When the stored events snapshot was last read from upstream, or null. */
  lastSyncedAt?: string | null;
  /** When that snapshot last actually changed, or null. */
  lastChangedAt?: string | null;
}

export interface MatchAIRecommendResponse {
  matchId: string;
  selectionLabel: string | null;
  /** One-line justification for the selection. Null when there is no pick. */
  rationale: string | null;
  /**
   * How decisively the 5D rating separates the sides — the badge slot beside the selection.
   *
   * This replaced `mode`, which could only ever read `predicted` once the value read was
   * withdrawn. Unlike `/picks/smart`, this surface publishes on level fixtures too, so
   * `level` does occur and is the state worth labelling: the model has no real separation
   * between the sides. Null when there is no pick, or the fixture has no usable strength.
   */
  conviction: Conviction | null;
  /**
   * Price to show beside the selection, scaled x1000. Three states:
   *
   *  - `bettingClosed: false`, odds present — the live house quote, bookable.
   *  - `bettingClosed: false`, odds null — betting is open but this market has no live
   *    quote. Hide the price and the Bet button; selection and rationale still render.
   *    Never substitute a price from another surface.
   *  - `bettingClosed: true`, odds present — indicative 5D snapshot, not bookable.
   */
  odds: number | null;
  /**
   * True when no bet can be placed right now (locked, live, finished). A SUSPENDED market
   * is not "closed" — it arrives as `bettingClosed: false` with `odds: null`.
   */
  bettingClosed: boolean;
}

export interface MatchPrediction {
  homePct: number;
  drawPct: number;
  awayPct: number;
  totalVotes: number;
}

export interface MatchPollResponse {
  matchId: string;
  totalVotes: number;
  counts: {
    home: number;
    draw: number;
    away: number;
  } | null;
  percentages: {
    home: number;
    draw: number;
    away: number;
  } | null;
  closesAt: string;
  isClosed: boolean;
  resultsRevealed: boolean;
  yourVote: "home" | "draw" | "away" | null;
}

/**
 * Player rating. The backend owns the tier bucketing so the pill colour stays
 * consistent with whatever scale it rated on; `source` says whether the value
 * came from this match or is a season average shown as a stand-in pre-match.
 */
export interface MatchLineupRating {
  value: number;
  tier: "poor" | "below" | "average" | "good";
  source: "match" | "season";
}

export interface MatchLineupClub {
  id: string;
  name: string;
  logo: string | null;
}

export interface MatchLineupPlayer {
  /**
   * Null when the provider lists a player without an id. The row is still a real
   * player (name, number, position, grid set) but has no profile to open, so never
   * key on `id` alone — use {@link lineupPlayerKey}.
   */
  id: string | null;
  name: string;
  number: number;
  /** API-Football position code, e.g. "G" | "D" | "M" | "F". */
  position: string;
  /** Human-readable position, e.g. "Goalkeeper" — prefer this for display. */
  positionLabel?: string | null;
  /** "row:col" slot on the pitch; null for bench players. */
  grid?: string | null;
  /** Player headshot URL (falls back to a silhouette when absent). */
  photo?: string | null;
  /** Performance rating shown on the "Performance" stat tab. */
  rating?: MatchLineupRating | null;
  /** Age in years — "Age" stat tab. */
  age?: number | null;
  /** Height in centimetres — "Height" stat tab. */
  heightCm?: number | null;
  /** Current club — "Club" stat tab. */
  club?: MatchLineupClub | null;
  /** In-match events shown as badges on the pitch marker (live matches). */
  events?: MatchLineupPlayerEvents;
}

/** Stable React key for a lineup row; `id` can be null (see {@link MatchLineupPlayer.id}). */
export const lineupPlayerKey = (p: Pick<MatchLineupPlayer, "id" | "grid" | "number" | "name">): string =>
  p.id ?? `${p.grid ?? ""}:${p.number}:${p.name}`;

/** Live in-match events attached to a lineup player. All counters, never null. */
export interface MatchLineupPlayerEvents {
  /** Goals scored (renders that many soccer-ball badges, capped at display). */
  goals: number;
  ownGoals: number;
  yellowCards: number;
  redCards: number;
  /** Second yellow → implies a red; counted separately by the API. */
  secondYellowCards: number;
  missedPenalties: number;
  /** Minute the player came on, or null if they started / stayed on the bench. */
  subbedInMinute: number | null;
  /** Minute the player went off, or null if they were never subbed off. */
  subbedOutMinute: number | null;
}

export interface MatchLineupTeam {
  id: string | null;
  name: string;
  logo: string | null;
  formation: string | null;
  /** Which way this team attacks on the vertical pitch. */
  attackDirection: "down" | "up";
}

/** A completed substitution — one row under the panel's "Substitutions" list. */
export interface LineupSubstitution {
  minute: number | null;
  playerIn: { id: string | null; name: string };
  playerOut: { id: string | null; name: string };
}

/** An unavailable player — "Injuries & Suspensions" list. */
export interface MatchLineupAbsence {
  playerId: string | null;
  name: string;
  number?: number | null;
  photo?: string | null;
  position?: string | null;
  type: "injury" | "suspension";
  /** Free-text cause, e.g. "Thigh Injury" / "Red Card". */
  reason?: string | null;
  rating?: MatchLineupRating | null;
}

/**
 * Banner state for the Lineup tab. Derived server-side from the per-side
 * sources plus whether the match has kicked off.
 *
 * - `confirmed`   — both sides are this fixture's official XI.
 * - `probable`    — not kicked off yet and a side is missing its official XI, so
 *                   the XI shown for it is genuinely a prediction.
 * - `unavailable` — kicked off (or finished) and upstream never published an
 *                   official XI. What is shown is a stand-in for missing data,
 *                   NOT a prediction — never label this "Predicted".
 */
export type MatchLineupStatus = "confirmed" | "probable" | "unavailable";

/**
 * Where one side's XI and bench actually came from. Resolved per side because
 * the two teams fall back independently — one can be official while the other
 * is a stand-in.
 *
 * - `official`       — this fixture's published lineup.
 * - `previous_match` — that team's XI from its most recent finished match. The
 *                      backend suppresses this fixture's per-player events and
 *                      match ratings for such a side, so nothing from this match
 *                      is attributed to players who may not have played it.
 * - `none`           — nothing to show; that side's arrays are empty.
 */
export type MatchLineupSource = "official" | "previous_match" | "none";

export interface MatchLineupResponse {
  status: MatchLineupStatus;
  /** Provenance of `homeLineup`/`homeBench`. See {@link MatchLineupSource}. */
  homeSource: MatchLineupSource;
  /** Provenance of `awayLineup`/`awayBench`. See {@link MatchLineupSource}. */
  awaySource: MatchLineupSource;
  homeTeam: MatchLineupTeam;
  awayTeam: MatchLineupTeam;
  /** @deprecated duplicated in `homeTeam.formation`. */
  homeFormation?: string | null;
  /** @deprecated duplicated in `awayTeam.formation`. */
  awayFormation?: string | null;
  homeLineup: MatchLineupPlayer[];
  awayLineup: MatchLineupPlayer[];
  homeBench?: MatchLineupPlayer[];
  awayBench?: MatchLineupPlayer[];
  homeCoach?: { id: string; name: string; photo: string } | null;
  awayCoach?: { id: string; name: string; photo: string } | null;
  homeSubstitutions?: LineupSubstitution[];
  awaySubstitutions?: LineupSubstitution[];
  homeAbsences?: MatchLineupAbsence[];
  awayAbsences?: MatchLineupAbsence[];
}

/** @deprecated use {@link MatchLineupResponse}. */
export type MatchLineupsResponse = MatchLineupResponse;

// ─── Match Overview (Figma: Match detail – Overview, prematch / live / postmatch) ───
export interface MatchStadiumInfo {
  name: string;
  city?: string;
  capacity?: number;
  surface?: string;
  referee?: string;
  refereePhoto?: string;
  weatherIcon?: string;
  weatherTemp?: string;
}

/** A single past result in a team's "Form – the last 5" strip (most recent first). */
export interface MatchFormResult {
  result: "W" | "D" | "L";
  homeGoals: number;
  awayGoals: number;
  /** True when the subject team played this fixture at home. */
  wasHome: boolean;
  opponentLogo?: string;
  opponentName?: string;
}

export interface MatchTeamForm {
  team: string;
  logo?: string;
  results: MatchFormResult[];
}

export interface MatchHeadToHead {
  homeWins: number;
  draws: number;
  awayWins: number;
  lastMeeting?: {
    competition: string;
    date: string;
    homeTeam: string;
    awayTeam: string;
    homeLogo?: string;
    awayLogo?: string;
    homeScore: number;
    awayScore: number;
  };
}

export interface MatchStandingRow {
  team: string;
  logo?: string;
  competition: string;
  ranking: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}

/** One row in the live/postmatch "Top Stats" comparison. */
export interface MatchTopStat {
  label: string;
  home: string;
  away: string;
  /** Numeric weights driving the bar widths (defaults to parsing `home`/`away`). */
  homeValue?: number;
  awayValue?: number;
  /** `possession` renders a neutral middle segment; `cards` renders card glyphs. */
  kind?: "default" | "possession" | "cards";
  homeYellow?: number;
  homeRed?: number;
  awayYellow?: number;
  awayRed?: number;
}

/** A momentum sample. `value` in [-1, 1]; positive favours home, negative away. */
export interface MatchMomentumPoint {
  minute: number;
  value: number;
}

export interface MatchMomentum {
  points: MatchMomentumPoint[];
  halfTimeMinute?: number;
  fullTimeMinute?: number;
  goals?: { minute: number; side: "home" | "away" }[];
}

export interface MatchOverviewEvent {
  id?: string;
  minute: string;
  side: "home" | "away";
  // The timeline endpoint lumps own goals and missed penalties in under
  // `type: "goal"`; they are split out here so they don't render as a goal.
  type: "goal" | "own-goal" | "missed-pen" | "yellow" | "red" | "sub" | "var" | "other";
  primary: string;
  secondary?: string;
}

export interface MatchPlayerRating {
  name: string;
  position: string;
  rating: number;
  photo?: string;
  mvp?: boolean;
}

export interface MatchHighlight {
  title: string;
  thumbnail?: string;
  videoUrl?: string;
  postedAgo?: string;
}

export interface MatchOfficialPost {
  title: string;
  body?: string;
  fullBody?: string;
  image?: string;
  postedAgo?: string;
  relatedMatch?: string;
}

export interface MatchNextFixture {
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  date: string;
  time: string;
  timezone: string;
}

// Match overview resources are intentionally independent. A fixture can have
// form data without weather, or live stats without a briefing, so callers must
// not treat one missing resource as failure of the whole overview.
export interface TeamFormEntry {
  fixtureId: number;
  date: string | null;
  venue: "home" | "away";
  teamScore: number;
  opponentScore: number;
  result: "W" | "D" | "L";
  opponent: { id: number | null; name: string; logo: string };
}

export interface MatchFormResponse {
  matchId: string;
  home: TeamFormEntry[];
  away: TeamFormEntry[];
}

export interface H2hLastMeetingView {
  date: string | null;
  league: string | null;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string;
  awayLogo: string;
  homeScore: number;
  awayScore: number;
}

export interface MatchH2hResponse {
  matchId: string;
  h2h: {
    totalMeetings: number;
    homeTeamWins: number;
    draws: number;
    awayTeamWins: number;
    lastMeeting: H2hLastMeetingView | null;
  } | null;
}

export interface StandingsEntryView {
  leagueName: string;
  leagueLogo: string;
  group: string | null;
  rank: number;
  played: number;
  win: number;
  draw: number;
  lose: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsDiff: number;
  points: number;
}

export interface MatchStandingsResponse {
  matchId: string;
  home: StandingsEntryView | null;
  away: StandingsEntryView | null;
}

export interface MatchInfoResponse {
  matchId: string;
  stadium: {
    name: string | null;
    city: string | null;
    country: string | null;
    capacity: number | null;
    surface: string | null;
  };
  referee: { name: string; country: string | null } | null;
  weather: { main: string; tempC: number | null } | null;
}

export type MatchStatPair = { home: number; away: number } | null;

export interface MatchStatsResponse {
  matchId: string;
  stats: {
    ballPossession: MatchStatPair;
    expectedGoals: MatchStatPair;
    totalShots: MatchStatPair;
    shotsOnTarget: MatchStatPair;
    shotsInsideBox: MatchStatPair;
    corners: MatchStatPair;
    fouls: MatchStatPair;
    yellowCards: MatchStatPair;
    redCards: MatchStatPair;
  } | null;
  lastSyncedAt: string | null;
}

export interface NextMatchEntry {
  fixtureId: number;
  date: string | null;
  league: { id: number | null; name: string; logo: string };
  homeTeam: { id: number | null; name: string; logo: string };
  awayTeam: { id: number | null; name: string; logo: string };
}

export interface MatchNextMatchResponse {
  matchId: string;
  home: NextMatchEntry | null;
  away: NextMatchEntry | null;
}

/**
 * AI GoalFi Official — the pre-match preview. Editorial copy about the fixture only
 * (standings, form, team news, head-to-head, venue, weather): it carries no odds, no tip
 * and no selection, so the card must not render a betting CTA. The betting read lives on
 * the Analysis tab (`aiSummary`) and on `/ai-recommend`.
 */
export interface MatchBriefingResponse {
  matchId: string;
  /** ready → render; pending → generation queued, poll; unavailable → hide the card. */
  status: "ready" | "pending" | "unavailable";
  /** Null when generation degraded to excerpt-only — fall back to the matchup. */
  headline: string | null;
  excerpt: string | null;
  body: string | null;
  imageUrl: string | null;
  generatedAt: string | null;
}

// Post-match player ratings. `ratings` is null until the fixture has graded data.
export interface MatchRatingEntry {
  playerId: number;
  name: string;
  photo: string;
  position: string;
  rating: number;
  mvp: boolean;
}

export interface MatchRatingsResponse {
  matchId: string;
  ratings: {
    home: MatchRatingEntry[];
    away: MatchRatingEntry[];
    isFinal: boolean;
    lastSyncedAt: string | null;
  } | null;
}

// Live/post-match momentum samples. `value` is a RAW signed weight (positive
// favours home) — callers normalise it before charting. `momentum` is null
// until the fixture produces data.
export interface MatchMomentumResponse {
  matchId: string;
  momentum: {
    points: { minute: number; value: number }[];
    goals: { minute: number; side: "home" | "away" }[];
    maxMinute: number;
    isLive: boolean;
    isFinal: boolean;
    lastSyncedAt: string | null;
  } | null;
}

// Post-match highlight reel. `highlight` is null when none is available yet.
export interface MatchHighlightResponse {
  matchId: string;
  highlight: {
    title?: string;
    thumbnail?: string;
    videoUrl?: string;
    postedAgo?: string;
  } | null;
}

export interface MatchesMarqueeResponse { items: string[] }

export interface MatchSpecSheetRow {
  label: string;
  home: string;
  away: string;
  /**
   * Which side the engine scores ahead on this row. **Currently always `false`** — the scorer
   * never sets it. Nothing derives an advantage client-side to fill the gap: most rows are not
   * numerically comparable ("2W 3D" vs "2W 2D 1L", "Clear" vs "Clear"), and on the ones that
   * are, higher is not reliably better. Deciding who is ahead is the scorer's judgement, so the
   * UI renders both sides neutral until the engine expresses one.
   */
  homeAdv: boolean;
}

export interface MatchRateComment {
  user: string;
  text: string;
  likes: number;
}

export interface MatchRateCommentsResponse {
  comments: MatchRateComment[];
}

export interface BuzzTopicsResponse {
  topics: BuzzTopic[];
}

export interface SmartParlayPick {
  id: string;
  title: string;
  legs: { match: string; pick: string }[];
  multiplier: number;
}

export interface SmartParlaysResponse {
  picks: SmartParlayPick[];
}

/** Fixture context every `/picks/*` card carries. */
export interface PickCardMatch {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  league: string;
  leagueId: number;
  kickoffAt: string;
  bettingClosesAt: string;
}

/**
 * `GET /picks/smart` — the 1x2 card: which side the 5D rating favours, and by how much.
 *
 * It carries no probability, no value coefficient and no confidence percentage. All three
 * were arithmetic on an uncalibrated probability, so "Market undervalued by N%" and "AI
 * confidence 95%" were reporting an artefact of that mapping as a finding. What the model
 * does support is the ordering, which `strengthScore` and `ratingGap` state directly.
 */
export interface SmartPickCard extends PickCardMatch {
  pick: {
    pickId: string;
    market: "1x2";
    /** The higher-rated side. Never `draw` — the card only renders when the sides separate. */
    selection: "home" | "away";
    team: string | null;
    /** Card "Market" label: "Home Win" | "Away Win". */
    selectionLabel: string;
    /** Live price, scaled x1000. Also the One-Click Bet display price. */
    odds: number;
    /** Expected Strength Score per side — the same pair the match Analysis tab shows. */
    strengthScore: { home: number; away: number };
    /** Leader minus trailer, 1 decimal. */
    ratingGap: number;
    /** Render the card's emphasis from this rather than thresholding `ratingGap` here. */
    conviction: Conviction;
    /**
     * Ready-to-render line stating why this side was picked, e.g. "Rated clearly ahead —
     * 79.0 to 68.3". The leading number is always the picked side. Print it as served: the
     * band adjectives are owned server-side alongside the Analysis tab's, so a locally
     * composed line drifts from that tab the first time the bands are retuned.
     */
    note: string;
  };
}

/** `GET /picks/ou` — the over/under card. Still priced off the goal-tendency ladder. */
export interface OverUnderPickCard extends PickCardMatch {
  pick: {
    pickId: string;
    market: "ou";
    selection: "over" | "under";
    /** e.g. "Over 2.5". */
    selectionLabel: string;
    /** The priced line — the 2.5 baseline. */
    line: string;
    /** Goal Tendency Score (attack − defense radar sub-scores), 1 decimal. */
    goalTendencyScore: number;
    /** "Goal Temp" gauge: tendency mapped onto 0–100. */
    heatIndex: number;
    /** "Goal Fest" | "Attacking Tilt" | "Tight Contest" | "Defensive Grind". */
    styleLabel: string;
    winCondition: { goals: number; direction: string };
    /** Templated card copy. Render as served. */
    insight: string;
    /** Live price, scaled x1000. */
    odds: number;
    /** Ladder probability (0–1) for the picked side. */
    pai: number;
    valueCoefficient: number;
    undervaluedPct: number;
    tier: string;
    confidence: number;
  };
}

export interface SmartPicksResponse {
  picks: SmartPickCard[];
  meta?: {
    limit?: number;
    candidatePoolSize?: number;
  };
}

export interface OverUnderPicksResponse {
  picks: OverUnderPickCard[];
  meta?: {
    limit?: number;
    candidatePoolSize?: number;
  };
}

export interface SmartParlayLeg {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  leagueId: number;
  kickoffAt: string;
  bettingClosesAt: string;
  market: string;
  selection: string;
  selectionLabel: string;
  line: string | null;
  odds: number;
  tier: string;
  valueCoefficient: number;
  pai: number;
}

/** Banded server-side from `estimatedHitProbability`: low ≥ 15%, medium ≥ 8%, high < 8%. */
export type SmartParlayRiskLevel = "low" | "medium" | "high";

export interface SmartParlayResponse {
  parlay: {
    parlayId: string;
    title: string;
    legs: SmartParlayLeg[];
    combinedOdds: number;
    /** Market-derived (margin removed), not the AI's — never label it "AI". */
    estimatedHitProbability?: number;
    riskLevel?: SmartParlayRiskLevel;
    generatedAt: string;
    expiresAt: string;
  } | null;
  meta?: {
    requestedLegs?: number;
    candidatePoolSize?: number;
  };
}

export interface OutrightMarket {
  id: string;
  title: string;
  pool: string;
  leader?: string;
  icon?: string;
}

export interface OutrightMarketsResponse {
  markets: OutrightMarket[];
}

export interface ProfileOverviewResponse {
  profile: {
    displayName: string;
    walletAddress: string;
    badge: string;
    rankLabel: string;
    progressToNextTierPct: number;
  };
  wallet: {
    usdcAvailable: number;
    roiPct: number;
  };
  social: {
    followers: number;
    following: number;
  };
}

export type BetStatus = "pending" | "active" | "settling" | "won" | "lost" | "refunded";

/**
 * A placed bet as the app carries it. `odds` is the price the ticket was signed at,
 * scaled x1000; the money fields are USDC base units. The wire format is still JSON
 * numbers — `toProfileBet` is where that ends.
 */
export interface ProfileSingleBet {
  ticketId: string;
  match: string;
  /** The fixture id the bet is on (risk-engine `matchId`, falling back to `matchIds[0]`). */
  matchId?: string;
  /** The wire `marketType` — an enum key ("OVER_UNDER") or the vault enum value (1). */
  marketType?: string;
  selection: string;
  odds: ScaledOdds;
  stake: bigint;
  potentialPayout: bigint;
  status: BetStatus;
  /** The fixture's live state (`matchStatus`); absent when the fixture isn't on record. */
  matchStatus?: TicketMatchStatus;
}

export interface ProfileParlayBet {
  ticketId: string;
  match: string;
  legs: number;
  legsWon?: number;
  odds: ScaledOdds;
  stake: bigint;
  potentialPayout: bigint;
  status: BetStatus;
  matchIds: string[];
  /** Each leg's recorded pick — see `parseParlayLegDetails`. Absent on parlays older than #81. */
  legDetails?: ProfileParlayLegDetail[];
  /** What settlement paid (`paidOut`, risk-engine #105), once settled — see `settledParlayPayout`. */
  paidPayout?: bigint;
  /** What an open ticket with a void leg can now pay (`repricedPayout`, #105). */
  repricedPayout?: bigint;
}

export interface ProfileBetsResponse {
  active: {
    singles: ProfileSingleBet[];
    parlays: ProfileParlayBet[];
  };
  finished: {
    singles: ProfileSingleBet[];
    parlays: ProfileParlayBet[];
  };
}

export interface ProfileQuest {
  id: string;
  title: string;
  progress: string;
  fill: string;
  xp?: string;
}

export interface ProfileQuestsResponse {
  quests: ProfileQuest[];
}

export interface ProfileFollowsResponse {
  teams: string[];
  kols: string[];
  topics?: string[];
}

export interface BetQuotePayload {
  walletAddress: string;
  matchId: string;
  market: string;
  selection: string;
  odds: number;
  stake: number;
  chainId: number;
}

export interface BetQuoteResponse {
  quoteId: string;
  matchId: string;
  market: string;
  selection: string;
  odds: number;
  stake: number;
  potentialPayout: number;
  expiresAt: number;
  contractParams: {
    matchId: string;
    betType: string;
    amount: string;
    odds: string;
    kickoffTime: string;
    deadline: string;
  };
  eip712: {
    domain: {
      name: string;
      version: string;
      chainId: number;
      verifyingContract: `0x${string}`;
    };
    types: Record<string, { name: string; type: string }[]>;
    primaryType: string;
    message: Record<string, unknown>;
  };
  engineSignature: `0x${string}`;
}

export interface InstantExitQuoteResponse {
  quoteId: string;
  shares: number;
  navPerShare: number;
  grossAssets: number;
  penaltyBps: number;
  penaltyAssets: number;
  netAssets: number;
  minAssetsOut: number;
  slippageToleranceBps: number;
  engineSignature: `0x${string}`;
  expiresAt: number;
}

export interface OracleSettlePayload {
  matchId: string;
  winningOutcome: number;
  scoreline?: string;
}

export interface OracleSettleResponse {
  status: string;
  matchId: string;
  winningOutcome: number;
  scoreline?: string;
  txHash: `0x${string}`;
  oracleSignature: `0x${string}`;
  settledAt: number;
}


export type { RiskEngineSignPayload, RiskEngineSignResponse };

export const getFeedData = () => request<FeedResponse>("/feed");
export const getFeedNews = () => request<FeedItem[]>("/feed/news");
export const getFeedHighlights = () => request<FeedItem[]>("/feed/highlights");
/**
 * Transfer cards, newest 12. With no argument the feed is a blend of confirmed transfers
 * and rumors, capped server-side at 50% rumors per page; pass a status to pin it to one
 * kind. The same underlying deal never appears twice — a confirmed transfer replaces its
 * rumor upstream.
 */
export const getFeedTransfers = (status?: TransferCardStatus) =>
  request<FeedItem[]>(status ? `/feed/transfers?status=${status}` : "/feed/transfers");

/**
 * One card plus its detail-sheet fields. `id` is opaque and doubles as the path param;
 * 404 means the card is unknown (a rumor resolved into a confirmed card keeps a different
 * id, so a stale id can legitimately disappear).
 */
export const getFeedTransferDetail = (id: string) =>
  request<FeedTransferDetail>(`/feed/transfers/${encodeURIComponent(id)}`);
export interface Competition {
  id: string;
  code: string;
  name: string;
  country: string | null;
}

export interface CompetitionsResponse {
  competitions: Competition[];
}

export const getCompetitions = () => request<CompetitionsResponse>("/competitions");

export const getMatchesData = async (
  date: string,
  filters?: { isLive?: boolean; isFavorited?: boolean; isHot?: boolean; leagues?: string[] },
) => {
  const params = new URLSearchParams({ date });
  params.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (filters?.isLive) params.set("isLive", "true");
  if (filters?.isFavorited && getAccessToken()) params.set("isFavorited", "true");
  // The HOT ODDS tab filters server-side — the heat signal (24h odds movement,
  // vote counts, league weighting) only exists there.
  if (filters?.isHot) params.set("isHot", "true");
  if (filters?.leagues?.length) params.set("leagues", filters.leagues.join(","));
  const response = await requestMatches<{ matches: RawMatch[] }>(
    `/matches?${params.toString()}`,
  );
  return {
    matches: response.matches.map((match) => normalizeMatch(match)),
  };
};
export const getMatchesMarquee = (limit = 5) => {
  const params = new URLSearchParams({
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    limit: String(limit),
  });
  return requestMatches<MatchesMarqueeResponse>(`/matches/marquee?${params.toString()}`);
};
// The store's timezone preference is "auto" until the user picks one, and "Local" in older
// saves; the backend only accepts an IANA name and answers anything else with a 400.
const toIanaTimezone = (timezone?: string): string =>
  timezone && timezone !== "auto" && timezone !== "Local"
    ? timezone
    : Intl.DateTimeFormat().resolvedOptions().timeZone;

export const getMatchData = async (matchId: string, timezone?: string) => {
  const params = new URLSearchParams({ timezone: toIanaTimezone(timezone) });
  const match = await requestMatches<RawMatch>(`/matches/${matchId}?${params.toString()}`);
  return normalizeMatch(match);
};
/** One cart selection, exactly the four fields `/sign-bet` takes for it (#113, #56). */
export interface SelectionStatusInput {
  matchId: string | number;
  marketType: "MATCH_ODDS_1X2" | "OVER_UNDER" | "HANDICAP";
  selectionIndex: number;
  /** 0 for 1X2. */
  lineValue: number;
}

export type SelectionMarketStatus = "OPEN" | "SUSPENDED" | "CLOSED";

export interface SelectionStatusResult extends SelectionStatusInput {
  status: SelectionMarketStatus;
  /** MATCH_CLOSED | MARKET_SUSPENDED | NOT_PRICED | SELECTION_NOT_FOUND | UNSUPPORTED_MARKET; null when OPEN. */
  reason: string | null;
  /** Current price x1000, what /sign-bet expects; null unless OPEN. */
  odds: number | null;
}

const SELECTION_STATUSES = new Set<SelectionMarketStatus>(["OPEN", "SUSPENDED", "CLOSED"]);

/**
 * POST /matches/selections/status: the live state of 1–20 cart selections, in request order.
 * Sends only the four selection fields (anything else is a 400). A 404 means the backend does
 * not serve it yet; callers treat that as "no information" (`isEndpointUnavailable`).
 */
export async function postSelectionStatuses(selections: SelectionStatusInput[]): Promise<SelectionStatusResult[]> {
  if (selections.length === 0) return [];
  const body = {
    selections: selections.map(({ matchId, marketType, selectionIndex, lineValue }) => ({
      matchId, marketType, selectionIndex, lineValue,
    })),
  };
  const response = await requestMatches<unknown>("/matches/selections/status", {
    method: "POST",
    body: JSON.stringify(body),
  });
  const rows = isRecord(response) && Array.isArray(response.selections) ? response.selections : [];
  return selections.map((sent, index) => {
    const row = rows[index];
    const status = isRecord(row) && typeof row.status === "string" ? row.status.toUpperCase() : "";
    const odds = isRecord(row) && typeof row.odds === "number" && Number.isFinite(row.odds) && row.odds > 0 ? Math.round(row.odds) : null;
    return {
      ...sent,
      // A row we cannot read says nothing about the market: treat it as open, without a price.
      status: SELECTION_STATUSES.has(status as SelectionMarketStatus) ? (status as SelectionMarketStatus) : "OPEN",
      reason: isRecord(row) && typeof row.reason === "string" ? row.reason : null,
      odds: status === "OPEN" ? odds : null,
    };
  });
}

export const getMatchTimeline = (matchId: string) =>
  requestMatches<MatchTimelineResponse>(`/matches/${matchId}/timeline`);
export const getMatchAIRecommend = (matchId: string) =>
  requestMatches<MatchAIRecommendResponse>(`/matches/${matchId}/ai-recommend`);
export const postMatchPrediction = (matchId: string, selection: string) =>
  request<MatchPrediction>(`/matches/${matchId}/predict`, { method: "POST", body: JSON.stringify({ selection }) });

export const getMatchPoll = (matchId: string) =>
  requestMatches<MatchPollResponse>(`/matches/${matchId}/poll`);

export const postMatchPollVote = (matchId: string, option: "home" | "draw" | "away") =>
  requestMatches<MatchPollResponse>(`/matches/${matchId}/poll/vote`, {
    method: "POST",
    body: JSON.stringify({ option }),
  });

export const deleteMatchPollVote = (matchId: string) =>
  requestMatches<MatchPollResponse>(`/matches/${matchId}/poll/vote`, { method: "DELETE" });
export const getMatchLineup = (matchId: string) =>
  requestMatches<MatchLineupResponse>(`/matches/${matchId}/lineup`);
export const getMatchForm = (matchId: string) =>
  requestMatches<MatchFormResponse>(`/matches/${matchId}/form`);
export const getMatchH2h = (matchId: string) =>
  requestMatches<MatchH2hResponse>(`/matches/${matchId}/h2h`);
export const getMatchStandings = (matchId: string) =>
  requestMatches<MatchStandingsResponse>(`/matches/${matchId}/standings`);
export const getMatchInfo = (matchId: string) =>
  requestMatches<MatchInfoResponse>(`/matches/${matchId}/info`);
export const getMatchStats = (matchId: string) =>
  requestMatches<MatchStatsResponse>(`/matches/${matchId}/stats`);
export const getMatchNextMatch = (matchId: string) =>
  requestMatches<MatchNextMatchResponse>(`/matches/${matchId}/next-match`);
export const getMatchBriefing = (matchId: string) =>
  requestMatches<MatchBriefingResponse>(`/matches/${matchId}/briefing`);
export const getMatchRatings = (matchId: string) =>
  requestMatches<MatchRatingsResponse>(`/matches/${matchId}/ratings`);
export const getMatchMomentum = (matchId: string) =>
  requestMatches<MatchMomentumResponse>(`/matches/${matchId}/momentum`);
export const getMatchHighlight = (matchId: string) =>
  requestMatches<MatchHighlightResponse>(`/matches/${matchId}/highlight`);
export const getBuzzTopics = async (): Promise<BuzzTopicsResponse> =>
  parseProfileResponse(profileSchemas.buzzTopics, await request<unknown>("/buzz/topics"), "GET /api/v1/buzz/topics") as BuzzTopicsResponse;
export const getSmartParlays = () => request<SmartParlaysResponse>("/trade/smart-parlays");
export const getSmartPicks = (limit = 10) =>
  requestMatches<SmartPicksResponse>(`/picks/smart?${new URLSearchParams({ limit: String(limit) }).toString()}`);
// `/picks/handicap` is deliberately absent: the market is withdrawn and the endpoint now
// always serves an empty list, so the AI handicap card no longer has a data source.
export const getSmartOverUnderPicks = (limit = 10) =>
  requestMatches<OverUnderPicksResponse>(`/picks/ou?${new URLSearchParams({ limit: String(limit) }).toString()}`);
export const getSmartParlay = (legs = 3) =>
  requestMatches<SmartParlayResponse>(`/parlay/smart?${new URLSearchParams({ legs: String(legs) }).toString()}`);
export const getOutrightMarkets = () => request<OutrightMarketsResponse>("/trade/outrights");
export const getProfileOverview = async (): Promise<ProfileOverviewResponse> =>
  parseProfileResponse(profileSchemas.overview, await request<unknown>("/profile/overview"), "GET /api/v1/profile/overview") as ProfileOverviewResponse;
/**
 * The legacy /profile/bets endpoint still quotes decimal odds and float USDC amounts.
 * Convert once, here, so nothing downstream has to know which endpoint a bet came from
 * — every consumer sees scaled odds and base units.
 */
type WireProfileBet = { odds?: number; stake?: number; potentialPayout?: number };

function toProfileBetMoney(bet: WireProfileBet) {
  const odds = coerceScaledOdds(bet.odds) ?? 0;
  const stake = usdcFromNumber(bet.stake ?? 0);
  return {
    odds,
    stake,
    // Prefer the payout the backend recorded; fall back to the ticket's own arithmetic.
    potentialPayout: usdcFromNumber(bet.potentialPayout ?? 0) || payoutBaseUnits(stake, odds),
  };
}

export const getProfileBets = async (): Promise<ProfileBetsResponse> => {
  const wire = parseProfileResponse(
    profileSchemas.bets,
    await request<unknown>("/profile/bets"),
    "GET /api/v1/profile/bets",
  );

  const singles = (bets: typeof wire.active.singles): ProfileSingleBet[] =>
    bets.map((bet) => ({
      ...bet,
      ticketId: String(bet.ticketId),
      match: bet.match ?? "",
      selection: bet.selection ?? "",
      ...toProfileBetMoney(bet),
    }) as ProfileSingleBet);
  const parlays = (bets: typeof wire.active.parlays): ProfileParlayBet[] =>
    bets.map((bet) => ({
      ...bet,
      ticketId: String(bet.ticketId),
      match: bet.match ?? "",
      matchIds: (bet.matchIds ?? []).map(String),
      ...toProfileBetMoney(bet),
    }) as ProfileParlayBet);

  return {
    active: { singles: singles(wire.active.singles), parlays: parlays(wire.active.parlays) },
    finished: { singles: singles(wire.finished.singles), parlays: parlays(wire.finished.parlays) },
  };
};
export const getProfileQuests = async (): Promise<ProfileQuestsResponse> =>
  parseProfileResponse(profileSchemas.quests, await request<unknown>("/profile/quests"), "GET /api/v1/profile/quests") as ProfileQuestsResponse;

export const postBetQuote = (payload: BetQuotePayload) =>
  request<BetQuoteResponse>("/bet/quote", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getInstantExitQuote = (params: {
  shares: number;
  slippageToleranceBps: number;
  walletAddress?: string;
}) => {
  const search = new URLSearchParams({
    shares: String(params.shares),
    slippageToleranceBps: String(params.slippageToleranceBps),
    ...(params.walletAddress ? { walletAddress: params.walletAddress } : {}),
  });
  return request<InstantExitQuoteResponse>(`/vault/instant-exit-quote?${search.toString()}`);
};

export const postOracleSettle = (payload: OracleSettlePayload) =>
  request<OracleSettleResponse>("/oracle/settle", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const postRiskEngineSign = (payload: RiskEngineSignPayload): Promise<RiskEngineSignResponse> =>
  signBet(payload);

// ─── Favorites API ────────────────────────────────────────────────────────────

export interface FavoriteItem {
  id: number;
  name: string;
}

export interface FavoritesResponse {
  walletAddress: string;
  leagues: FavoriteItem[];
  teams: FavoriteItem[];
  matches: FavoriteItem[];
  updatedAt: string;
}

export const getFavorites = async (): Promise<FavoritesResponse> =>
  parseProfileResponse(profileSchemas.favorites, await request<unknown>("/profile/favorites"), "GET /api/v1/profile/favorites") as FavoritesResponse;
export const putFavoriteTeam = (teamId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/teams/${encodeURIComponent(teamId)}`, { method: "PUT" });
export const deleteFavoriteTeam = (teamId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/teams/${encodeURIComponent(teamId)}`, { method: "DELETE" });

export const putFavoriteMatch = (matchId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/matches/${encodeURIComponent(matchId)}`, { method: "PUT" });
export const deleteFavoriteMatch = (matchId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/matches/${encodeURIComponent(matchId)}`, { method: "DELETE" });

export const putFavoriteLeague = (leagueId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/leagues/${encodeURIComponent(leagueId)}`, { method: "PUT" });
export const deleteFavoriteLeague = (leagueId: string) =>
  request<{ ok: boolean }>(`/profile/favorites/leagues/${encodeURIComponent(leagueId)}`, { method: "DELETE" });

// ─── Profile API ──────────────────────────────────────────────────────────────

export const patchProfile = (data: { displayName?: string }) =>
  request<ProfileOverviewResponse>("/profile", {
    method: "PATCH",
    body: JSON.stringify(data),
  });
