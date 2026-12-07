/**
 * Per-selection model metrics — the Confirm Bet tiles (Market Edge / Risk Level /
 * AI Confidence) and the card badges (🔥 HOT / 💎 VALUE).
 *
 * WHY THIS EXISTS
 * All five of those numbers used to be invented on the client:
 *
 *   - Market Edge / Risk Level / AI Confidence were the literals "+17%",
 *     "Moderate" and "72%" — the same three values on every bet ever placed,
 *     including bets the model actively dislikes.
 *   - 💎 VALUE was `max(odds) - min(odds) >= 1.5`, i.e. "the outcomes are
 *     spread out", which is a statement about the favourite being short, not
 *     about the price being wrong. On the x1000 odds grid the same expression
 *     is `1670 >= 1.5` — always true — so every card would have shown 💎.
 *   - 🔥 HOT read a field the API hardcoded to false.
 *
 * The matches API now computes all of it. `isHot`, `isValue` and `value` come
 * off `GET /matches` and `GET /matches/:matchId`, and this module's job is to
 * read them safely and to answer one question the API cannot: *which* of the
 * per-selection entries applies to the bet in front of the user.
 *
 * TWO DERIVATIONS BEHIND ONE SHAPE
 * 1X2 tiles are built from the 5D rating gap, because the model's probability
 * magnitude is not calibrated (it returns roughly the same number on any
 * selection). Their *sign* is real; their *magnitude* is indicative. Handicap
 * and over/under still come off the probability ladder, so those keep a real
 * `pai`. `normalizeRatingOutcomeValue` and `normalizeProbabilityOutcomeValue`
 * flatten both into `OutcomeValue`, and only the latter sets `pai` — which is
 * why a parlay containing a 1X2 leg has no hit probability at all.
 *
 * THE ONE RULE WORTH REPEATING
 * A market is `null` whenever betting is closed, the market is unpriced, or the
 * fixture has no 5D analysis. Hide the tiles in that case — never substitute a
 * default. A wrong-but-plausible edge is worse than no edge, because the user
 * stakes money against it.
 */

import { encodeBetMarket, type BetMarketContext } from "@/lib/betMarketEncoding";

/** Traffic-light bucket for the Risk Level tile. */
export type RiskLevel = "low" | "moderate" | "high";

/**
 * How decisively the 5D rating separates the two sides. The single vocabulary shared by
 * `/matches` (Confirm Bet tiles), `/picks/smart` and `/ai-recommend`, so the three screens
 * can never disagree about the same fixture.
 *
 * Thresholds live server-side (`scoring/rating-gap.ts`): `level` under 1 rating point,
 * `narrow` under 3, `ahead` under 8, `clear` at 8 or more. Never re-derive them here — a
 * client copy drifts the first time the bands are retuned.
 */
export type Conviction = "level" | "narrow" | "ahead" | "clear";

/**
 * Metrics for one selection the user can stake on — the three Confirm Bet tiles.
 *
 * The API serves two different derivations behind this one shape, and the difference
 * matters to what a caller may do with the numbers:
 *
 *  - 1X2 is derived from the rating gap. `conviction` is set and `pai` is null. The *sign*
 *    of `edgePct` is real (positive when the model's rating backs this selection); the
 *    *magnitude* of both numbers is indicative, not measured. Render them; never compute
 *    from them.
 *  - Handicap and over/under are still derived from the model probability ladder, so they
 *    carry `pai` and no `conviction`. Only these may enter a parlay product.
 */
export interface OutcomeValue {
  /** "AI Confidence" tile, 0–100. */
  confidencePct: number;
  /** "Market Edge" tile, signed percent. Negative when the read runs against the pick. */
  edgePct: number;
  /** "Risk Level" tile. */
  riskLevel: RiskLevel;
  /** 1X2 only — null on handicap and over/under. */
  conviction: Conviction | null;
  /**
   * Model probability this selection wins (0–1). Handicap and over/under only; null on
   * 1X2, whose magnitudes are indicative. The only field a parlay product may read.
   */
  pai: number | null;
}

export interface OneXTwoValue {
  home: OutcomeValue;
  draw: OutcomeValue;
  away: OutcomeValue;
}

export interface HandicapValue {
  /** The home handicap, as quoted (e.g. `"-1.5"`). Main line only. */
  line: string;
  home: OutcomeValue;
  away: OutcomeValue;
}

export interface OverUnderValue {
  /** Always the 2.5 baseline — the only line the tendency ladder calibrates for. */
  line: string;
  over: OutcomeValue;
  under: OutcomeValue;
}

/**
 * Metrics keyed by on-chain `MarketType`, mirroring `markets` so the same key
 * reads the price and the metrics. A market is `null` when unpriced, when
 * betting is closed, or when the model has no defensible probability for it.
 */
export interface MatchValue {
  MATCH_ODDS_1X2: OneXTwoValue | null;
  HANDICAP: HandicapValue | null;
  OVER_UNDER: OverUnderValue | null;
}

/** At or above this model probability the selection is Low risk. */
export const RISK_LOW_MIN_PAI = 0.5;

/** Below this model probability the selection is High risk. */
export const RISK_HIGH_MAX_PAI = 0.25;

/**
 * Risk bucketed from the model probability, mirroring `riskLevelForPai` in
 * `goalfi-backend/matches-api/src/api/matches/match-value.ts`.
 *
 * Only used for parlays, where there is no server-side bucket to read. Deriving
 * it from the same number as the win chance is what stops the two tiles
 * contradicting each other ("72% chance" next to "High risk").
 */
export function riskLevelForPai(pai: number): RiskLevel {
  if (!Number.isFinite(pai)) return "high";
  if (pai >= RISK_LOW_MIN_PAI) return "low";
  if (pai < RISK_HIGH_MAX_PAI) return "high";
  return "moderate";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normalizeRiskLevel(value: unknown): RiskLevel | null {
  return value === "low" || value === "moderate" || value === "high" ? value : null;
}

function normalizeConviction(value: unknown): Conviction | null {
  return value === "level" || value === "narrow" || value === "ahead" || value === "clear"
    ? value
    : null;
}

/**
 * A 1X2 selection's tiles, or null when the block is incomplete.
 *
 * The three tile fields are load-bearing: a block missing any of them cannot fill the row,
 * so it is dropped rather than part-rendered. `conviction` is expected but not required —
 * it labels the row, it does not fill a tile.
 */
export function normalizeRatingOutcomeValue(raw: unknown): OutcomeValue | null {
  if (!isRecord(raw)) return null;

  const confidencePct = finiteNumber(raw.confidencePct);
  const edgePct = finiteNumber(raw.edgePct);
  const riskLevel = normalizeRiskLevel(raw.riskLevel);
  if (confidencePct === null || edgePct === null || riskLevel === null) return null;

  return {
    confidencePct: Math.round(confidencePct),
    edgePct: Math.round(edgePct),
    riskLevel,
    conviction: normalizeConviction(raw.conviction),
    // Deliberately null: the 1X2 magnitudes are indicative, so no caller may multiply,
    // average or otherwise compute with them.
    pai: null,
  };
}

/**
 * A handicap or over/under selection's tiles, or null when the block is incomplete.
 *
 * These markets are still priced off the model probability ladder, so `pai` is real and
 * `confidencePct` is that probability as a percentage.
 */
export function normalizeProbabilityOutcomeValue(raw: unknown): OutcomeValue | null {
  if (!isRecord(raw)) return null;

  const pai = finiteNumber(raw.pai);
  const winChancePct = finiteNumber(raw.winChancePct);
  const edgePct = finiteNumber(raw.edgePct);
  const riskLevel = normalizeRiskLevel(raw.riskLevel);
  if (pai === null || winChancePct === null || edgePct === null || riskLevel === null) return null;
  if (pai <= 0 || pai > 1) return null;

  return {
    confidencePct: Math.round(winChancePct),
    edgePct: Math.round(edgePct),
    riskLevel,
    conviction: null,
    pai,
  };
}

/** A quoted line, as a plain string: `"2.5"` and `2.5` both read as `"2.5"`. */
function normalizeLine(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function normalizeOneXTwo(raw: unknown): OneXTwoValue | null {
  if (!isRecord(raw)) return null;
  const home = normalizeRatingOutcomeValue(raw.home);
  const draw = normalizeRatingOutcomeValue(raw.draw);
  const away = normalizeRatingOutcomeValue(raw.away);
  // All three or nothing, matching the backend: a partial block would show
  // tiles for one outcome and blanks for another on the same market.
  if (!home || !draw || !away) return null;
  return { home, draw, away };
}

function normalizeHandicap(raw: unknown): HandicapValue | null {
  if (!isRecord(raw)) return null;
  const line = normalizeLine(raw.line);
  const home = normalizeProbabilityOutcomeValue(raw.home);
  const away = normalizeProbabilityOutcomeValue(raw.away);
  if (line === null || !home || !away) return null;
  return { line, home, away };
}

function normalizeOverUnder(raw: unknown): OverUnderValue | null {
  if (!isRecord(raw)) return null;
  const line = normalizeLine(raw.line);
  const over = normalizeProbabilityOutcomeValue(raw.over);
  const under = normalizeProbabilityOutcomeValue(raw.under);
  if (line === null || !over || !under) return null;
  return { line, over, under };
}

const EMPTY_MATCH_VALUE: MatchValue = {
  MATCH_ODDS_1X2: null,
  HANDICAP: null,
  OVER_UNDER: null,
};

/**
 * Read the `value` block off a match payload. Always returns an object so
 * consumers can index it without a null check; every market inside is null
 * until the API proves otherwise.
 */
export function normalizeMatchValue(raw: unknown): MatchValue {
  if (!isRecord(raw)) return EMPTY_MATCH_VALUE;
  return {
    MATCH_ODDS_1X2: normalizeOneXTwo(raw.MATCH_ODDS_1X2),
    HANDICAP: normalizeHandicap(raw.HANDICAP),
    OVER_UNDER: normalizeOverUnder(raw.OVER_UNDER),
  };
}

/** True when at least one market carries metrics. */
export function hasAnyMatchValue(value: MatchValue | null | undefined): boolean {
  if (!value) return false;
  return value.MATCH_ODDS_1X2 !== null || value.HANDICAP !== null || value.OVER_UNDER !== null;
}

/**
 * Two quoted lines are the same line. Compared on magnitude because the only
 * line the frontend carries is the one `encodeBetMarket` parsed out of the
 * selection text, and that is unsigned ("AH Sparta Praha -1.5" -> "1.5") — the
 * side is already in the selection index. Handicap lines are quoted
 * home-relative, so `-1.5` and the away side of the same line are one market.
 */
function sameLine(a: string, b: string): boolean {
  const left = Number.parseFloat(a);
  const right = Number.parseFloat(b);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  return Math.abs(Math.abs(left) - Math.abs(right)) < 1e-9;
}

const ONE_X_TWO_KEYS = ["home", "draw", "away"] as const;

/**
 * The metrics for the selection the user is about to stake on.
 *
 * The selection is carried through the bet flow as display text ("Away Win",
 * "Over 2.5", "AH Sparta Praha -1.5"), so it is decoded with the same
 * `encodeBetMarket` that builds the /sign-bet payload — the tiles and the
 * signed ticket therefore always describe the same selection.
 *
 * Returns null — hide the tiles — when the market is unpriced or closed, when
 * the selection could not be attributed to a side, or, for handicap and
 * totals, when the served line is not the line the user picked. The API only
 * carries the main handicap line and the 2.5 total, so a bet on any other line
 * has no metrics rather than the neighbouring line's.
 */
export function resolveOutcomeValue(
  value: MatchValue | null | undefined,
  selection: string,
  context?: BetMarketContext,
): OutcomeValue | null {
  if (!value || !selection.trim()) return null;

  const encoding = encodeBetMarket(selection, context);
  if (encoding.ambiguous) return null;

  switch (encoding.marketTypeKey) {
    case "MATCH_ODDS_1X2": {
      const market = value.MATCH_ODDS_1X2;
      const key = ONE_X_TWO_KEYS[encoding.selectionIndex];
      return market && key ? market[key] : null;
    }
    case "HANDICAP": {
      const market = value.HANDICAP;
      if (!market || !sameLine(market.line, encoding.line)) return null;
      return encoding.selectionIndex === 1 ? market.away : market.home;
    }
    case "OVER_UNDER": {
      const market = value.OVER_UNDER;
      if (!market || !sameLine(market.line, encoding.line)) return null;
      return encoding.selectionIndex === 1 ? market.under : market.over;
    }
    default:
      return null;
  }
}

/**
 * A parlay's chance of landing: the product of its legs' model probabilities,
 * mirroring `parlayHitProbability` in the smart-parlay math. Independent legs
 * multiply — three coin-flips are 12.5%, not 50% — which is exactly why the
 * hardcoded "71%" was so far out on a 14.71x ticket.
 *
 * Null unless every leg resolved: a product over a subset of the legs would
 * overstate the parlay, and overstating it is the failure mode that matters.
 * A 1X2 leg never resolves, because `OutcomeValue.pai` is null there — its
 * tiles are rating-derived with indicative magnitudes, and multiplying those
 * would manufacture a precise-looking number out of nothing. Such a parlay
 * shows no probability tiles at all, which is the honest answer.
 */
export function parlayHitProbability(legPais: readonly (number | null)[]): number | null {
  if (legPais.length === 0) return null;
  if (legPais.some((pai) => pai === null || !Number.isFinite(pai) || pai <= 0 || pai > 1)) {
    return null;
  }
  return (legPais as readonly number[]).reduce((acc, pai) => acc * pai, 1);
}

// ── Display helpers ─────────────────────────────────────────────────────────

const RISK_LABELS: Record<RiskLevel, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
};

/** Traffic-light colours: green / amber / red, matching the app's status palette. */
const RISK_COLORS: Record<RiskLevel, string> = {
  low: "#00E676",
  moderate: "#FF9500",
  high: "#EA1955",
};

export function riskLevelLabel(level: RiskLevel): string {
  return RISK_LABELS[level];
}

export function riskLevelColor(level: RiskLevel): string {
  return RISK_COLORS[level];
}

/** `22` -> `"+22%"`, `-27` -> `"-27%"`. The sign is the whole point of the tile. */
export function formatEdgePct(edgePct: number): string {
  if (!Number.isFinite(edgePct)) return "—";
  const rounded = Math.round(edgePct);
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

/** Green above the market, red below it. */
export function edgePctColor(edgePct: number): string {
  return edgePct < 0 ? "#EA1955" : "#00E676";
}
