/** Legacy EVM LP-withdraw payload (unused on Solana; kept so the old service signatures type-check). */
type SignedLpWithdrawPayload = Record<string, unknown>;
import {
  KNOWN_SIGN_BET_MARKET_TYPES,
  isKnownSignBetMarketType,
  marketTypeToContractValue,
} from "@/lib/betMarketEncoding";
import { parseProfileResponse, profileSchemas } from "@/lib/profileValidation";
import { reportFallback } from "@/lib/fallback";
import { ApiHttpError } from "@/lib/apiHttpError";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { MIN_ODDS_SCALED, coerceScaledOdds, decimalToScaledOdds, parseStakeBaseUnits, type ScaledOdds } from "@/lib/odds";

/**
 * The legacy EVM risk engine. The Solana build prices and books on-chain (`@/solana/quotes`), so there is
 * no default host: unset means "not served here" and calls fail as an unavailable endpoint, with no network call.
 */
const RISK_ENGINE_BASE: string | undefined = import.meta.env.VITE_RISK_ENGINE_BASE || undefined;

type JsonInteger = string | number | bigint;
const FALLBACK_WALLET = "0x0000000000000000000000000000000000000000" as const;
const AMOUNT_SCALE = 1_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeIntegerLike(value: unknown, fallback = "0"): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value).toString();
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    if (/^-?\d+$/.test(trimmed)) return trimmed;
    const asNumber = Number(trimmed);
    if (Number.isFinite(asNumber)) return Math.trunc(asNumber).toString();
  }
  return fallback;
}

function requireIntegerLike(value: unknown, field: string): string {
  if (typeof value === "bigint") return value.toString();

  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error(`${field} must be an integer`);
    }
    return value.toString();
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) throw new Error(`${field} is required`);
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error(`${field} must be an integer`);
    }
    return trimmed;
  }

  throw new Error(`${field} must be an integer`);
}

function requireIntegerArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${field} must be a non-empty array`);
  }

  return value.map((item, index) => requireIntegerLike(item, `${field}[${index}]`));
}

function requireMarketType(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error('marketType must be a string (for example "OVER_UNDER")');
  }

  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("marketType is required");
  }

  return trimmed;
}

/**
 * The engine signs `marketType: 0` (1X2) for any key it does not recognise, so an
 * unknown key would place an Over/Under or handicap stake as a match-result bet.
 * Fail before requesting a signature instead.
 */
function requireKnownMarketType(value: unknown): string {
  const trimmed = requireMarketType(value);
  if (!isKnownSignBetMarketType(trimmed)) {
    throw new Error(
      `marketType "${trimmed}" is not accepted by the risk engine — use one of ${KNOWN_SIGN_BET_MARKET_TYPES.join(", ")}`,
    );
  }

  return trimmed.trim().toUpperCase();
}

function requireHexAddress(value: unknown): `0x${string}` {
  if (typeof value !== "string" || !/^0x[a-fA-F0-9]{40}$/.test(value)) {
    throw new Error("user must be a valid 0x-prefixed address");
  }

  return value as `0x${string}`;
}

/**
 * Stakes must be strictly positive — a zero amount produces a signature for a
 * zero-value BetPlaced event, which the indexer rejects and the bet never
 * surfaces in the user's bet list.
 */
/**
 * A stake, as the user typed it, validated without ever becoming a float.
 *
 * `Number(...)` is deliberately absent: the digits are checked and forwarded verbatim,
 * so the engine receives exactly the amount shown on the confirmation screen. Round-
 * tripping through float64 is what let a displayed figure and a signed figure differ
 * in the first place.
 */
function requirePositiveAmount(value: unknown, field: string): string {
  const raw = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  if (!/^\d*\.?\d+$/.test(raw)) {
    throw new Error(`${field} must be a valid number`);
  }
  if (/^0*\.?0*$/.test(raw)) {
    throw new Error(`${field} must be greater than 0`);
  }
  return raw;
}

/**
 * The quoted price, on its way back out unmodified.
 *
 * /sign-bet takes the integer the matches API quoted (2780 = 2.78) — the same value
 * `placeBet.odds` takes on-chain. Rescaling it here would recreate the two-numbers bug
 * at the last possible moment, so this only validates. A decimal is accepted and
 * truncated purely as a transitional guard for any surface not yet migrated.
 */
function requireQuotedOdds(value: unknown, field: string): string {
  if (typeof value === "bigint") return value.toString();

  const parsed = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    throw new Error(`${field} must be a valid number`);
  }
  if (Number.isInteger(parsed) && parsed >= MIN_ODDS_SCALED) return String(parsed);
  if (parsed >= 1.01 && parsed < 100) return String(decimalToScaledOdds(parsed));

  throw new Error(`${field} must be quoted odds scaled x1000 (2780 = 2.78), got ${String(value)}`);
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`${field} must be a boolean`);
  }
  return value;
}

function normalizeHumanNumber(value: unknown, field: string): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed && /^-?\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
  }
  throw new Error(`${field} must be a valid number`);
}

function scaleUiNumber(value: number | string, scale: number, field: string): string {
  const parsed = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(parsed)) {
    throw new Error(`${field} must be a valid number`);
  }

  return Math.round(parsed * scale).toString();
}

function normalizeAmountRaw(value: unknown): string {
  if (typeof value === "string" && value.includes(".")) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return String(Math.round(parsed * AMOUNT_SCALE));
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return normalizeIntegerLike(value);

  if (Math.abs(parsed) <= 10_000) {
    return String(Math.round(parsed * AMOUNT_SCALE));
  }
  return String(Math.round(parsed));
}

function normalizeOddsScaled(value: unknown): string {
  if (typeof value === "string" && value.includes(".")) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return String(decimalToScaledOdds(parsed));
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return normalizeIntegerLike(value, "1000");

  // Settled tickets from the engine already carry the scaled integer. A decimal only
  // turns up on pre-quantization records; truncate it, never round up — the platform
  // must not restate a historical price above what it actually paid.
  if (Math.abs(parsed) <= 100) {
    return String(decimalToScaledOdds(parsed));
  }
  return String(Math.trunc(parsed));
}

function normalizeMatchIds(value: unknown): JsonInteger[] {
  if (Array.isArray(value)) {
    return value.map((v) => normalizeIntegerLike(v)).filter(Boolean);
  }

  if (typeof value === "string" && value.trim()) {
    const values = value
      .split(/[,\s]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length > 0) return values;
  }

  return [];
}

function normalizeCreatedAt(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }

  if (typeof value === "string" && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) {
      return asNum > 1e12 ? Math.floor(asNum / 1000) : Math.floor(asNum);
    }
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return Math.floor(parsed / 1000);
  }

  return Math.floor(Date.now() / 1000);
}

function preserveIntegerFields(raw: string): string {
  return raw
    .replace(/(["](?:ticketId|amount|odds|expiration|createdAt)["]\s*:\s*)(-?\d+)(?=\s*[,}])/g, '$1"$2"')
    .replace(/(["](?:selectionIndex|lineValue)["]\s*:\s*)(-?\d+)(?=\s*[,}])/g, '$1"$2"')
    .replace(/("matchIds"\s*:\s*\[)([\s\S]*?)(\])/g, (_match, prefix, values, suffix) =>
      prefix + values.replace(/(^|[\s,])(-?\d+)(?=\s*(?:,|$))/g, '$1"$2"') + suffix,
    );
}

/** Risk-engine HTTP failure, carrying the status so callers can treat 404 as "empty". */
export class RiskEngineHttpError extends Error {
  readonly status: number;
  /** Parsed error body, when the response carried JSON. */
  readonly body?: unknown;
  /** Cooldown hint from the faucet's 429 response, in seconds. */
  readonly retryAfterSeconds?: number;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "RiskEngineHttpError";
    this.status = status;
    this.body = body;

    const retryAfter = isRecord(body) ? body.retryAfterSeconds : undefined;
    if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0) {
      this.retryAfterSeconds = Math.ceil(retryAfter);
    }
  }
}

/**
 * The engine validates payloads with NestJS `class-validator`, whose 400 body carries
 * `message` as an ARRAY of field errors. Joining them keeps every rule visible instead
 * of rendering "a,b,c" (or "[object Object]") in the bet error banner.
 */
function errorMessageFromBody(body: unknown, status: number): string {
  const fallback = `Risk engine error (${status})`;
  if (!isRecord(body)) return fallback;

  const { message } = body;
  if (typeof message === "string" && message.trim()) return message.trim();
  if (Array.isArray(message)) {
    const parts = message.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).filter(Boolean);
    if (parts.length > 0) return parts.join("; ");
  }

  return typeof body.error === "string" && body.error.trim() ? body.error.trim() : fallback;
}

/**
 * What a parlay `/sign-bet` 409 asks the player to confirm. The engine answers
 * `ODDS_CHANGED` or `PAYOUT_CAPPED` with `{ code, message, latest }`, `latest` being the
 * fresh server quote (`serializeQuote` in risk-engine). The ticket was NOT signed: the
 * player confirms and the order is sent again.
 *
 * Odds on `latest.legs` are decimals (2.35); they become scaled integers here, exactly
 * (x1000, rounded to absorb float noise — the engine produced them by dividing an
 * integer by 1000). USDC amounts are human figures, converted without a float divide.
 */
export type SignBetConflict =
  | {
      /**
       * A single bet's price moved: `409 { code: "PRICE_CHANGED", quotedOdds }`, `quotedOdds`
       * being the scaled price (x1000) the engine would sign now. A parlay leg can answer it
       * too, but then `quotedOdds` is that one leg's price, not the ticket's.
       */
      code: "PRICE_CHANGED";
      quotedOdds?: ScaledOdds;
    }
  | {
      code: "ODDS_CHANGED";
      /** Latest total odds the engine would sign (x1000). */
      totalOdds?: ScaledOdds;
      /** Latest price of every leg, keyed by match. */
      legOdds?: { matchId: string; odds: ScaledOdds }[];
    }
  | {
      code: "PAYOUT_CAPPED";
      /** The payout the ticket will actually lock, USDC base units. */
      cappedPayout?: bigint;
      /** The stake at which the cap is reached (cap / odds), USDC base units. */
      maxEffectiveStake?: bigint;
    };

function humanUsdc(value: unknown): bigint | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  if (typeof value === "number" && !Number.isFinite(value)) return undefined;
  // toFixed fixes the binary64 value at USDC precision before digits are read (see usdcFromNumber).
  const text = typeof value === "number" ? value.toFixed(6) : value.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return undefined;
  return parseStakeBaseUnits(text);
}

function decimalOddsToScaled(value: unknown): ScaledOdds | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scaled = Math.round(value * 1000);
  return scaled >= MIN_ODDS_SCALED ? scaled : null;
}

/** The 409 conflict a failed `/sign-bet` carries, or null for any other error. */
export function parseSignBetConflict(error: unknown): SignBetConflict | null {
  if (!(error instanceof RiskEngineHttpError) || error.status !== 409 || !isRecord(error.body)) return null;
  const body = error.body;
  const latest = isRecord(body.latest) ? body.latest : {};

  if (body.code === "PRICE_CHANGED") {
    const quoted = coerceScaledOdds(body.quotedOdds);
    return { code: "PRICE_CHANGED", ...(quoted !== null && quoted >= MIN_ODDS_SCALED ? { quotedOdds: quoted } : {}) };
  }

  if (body.code === "ODDS_CHANGED") {
    const total = coerceScaledOdds(latest.combinedOddsScaled);
    const rawLegs = Array.isArray(latest.legs) ? latest.legs : [];
    const legOdds = rawLegs.flatMap((leg) => {
      const odds = isRecord(leg) ? decimalOddsToScaled(leg.odds) : null;
      return isRecord(leg) && odds !== null && leg.matchId !== undefined ? [{ matchId: String(leg.matchId), odds }] : [];
    });
    return {
      code: "ODDS_CHANGED",
      ...(total !== null ? { totalOdds: total } : {}),
      ...(legOdds.length > 0 && legOdds.length === rawLegs.length ? { legOdds } : {}),
    };
  }

  if (body.code === "PAYOUT_CAPPED") {
    const cappedPayout = humanUsdc(latest.estimatedPayout);
    const maxEffectiveStake = humanUsdc(latest.maxEffectiveStake);
    return {
      code: "PAYOUT_CAPPED",
      ...(cappedPayout !== undefined ? { cappedPayout } : {}),
      ...(maxEffectiveStake !== undefined ? { maxEffectiveStake } : {}),
    };
  }

  return null;
}

/**
 * A refused order may offer a smaller stake; accepting it still requires a fresh signature.
 * A single over the max-payout cap answers `PAYOUT_CAPPED` with `counterOffer.maxStake`
 * (the largest stake that fits at the current price) instead of a parlay's `latest` quote.
 */
export function parseStakeCounterOffer(error: unknown): bigint | null {
  if (!(error instanceof RiskEngineHttpError) || error.status !== 409 || !isRecord(error.body)) return null;
  const { code, counterOffer } = error.body;
  if (code !== "FORWARD_BOOKING_FULL" && code !== "RISK_LIMIT_EXCEEDED" && code !== "PAYOUT_CAPPED") return null;
  if (!isRecord(counterOffer)) return null;
  const stake = humanUsdc(counterOffer.maxStake);
  return stake !== undefined && stake >= 10_000n ? stake : null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!RISK_ENGINE_BASE) throw new ApiHttpError(501, "Risk engine is not configured for this deployment", path);
  const res = await fetchWithTimeout(`${RISK_ENGINE_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      // no-op — non-JSON error body
    }
    throw new RiskEngineHttpError(res.status, errorMessageFromBody(body, res.status), body);
  }

  const text = await res.text();
  const method = init?.method ?? "GET";
  if (!text) {
    throw new Error(`Empty response from ${method} ${path}`);
  }
  try {
    return JSON.parse(preserveIntegerFields(text)) as T;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON response from ${method} ${path}: ${detail}`);
  }
}

/**
 * One parlay leg's own pick. `placeBet` carries a single market for the whole ticket, so
 * without this the signer cannot record what each leg was, and ADR-006 settlement — which
 * decides every leg from its recorded pick — sends the ticket to manual review
 * (`parlay_leg_picks_unknown`) instead of settling it.
 */
export interface SignBetLegPickInput {
  marketType: string;
  selectionIndex: JsonInteger;
  /** Human line ("2.5", "-1.5"); 0 for 1X2. The engine scales it by 1000. */
  lineValue: number | string;
  /** This leg's quoted price, scaled x1000. The legs must multiply to the ticket's `odds` (±1%). */
  odds: ScaledOdds;
}

export interface SignBetLegInput {
  matchId: JsonInteger;
  kickoffTime: JsonInteger;
  /** Parlays: required on every leg. Ignored for singles, whose pick is the ticket's. */
  pick?: SignBetLegPickInput;
}

/** `legs[]` on POST /sign-bet — risk-engine `SignBetLegDto`, in `matchIds` order. */
export interface SignBetLegPayload {
  matchId: string;
  marketType: string;
  selectionIndex: string;
  lineValue: string;
  /** A JSON number: the DTO validates `legs[].odds` with `@IsNumber` and no transform. */
  odds: number;
}

export interface BuildSignBetPayloadFromUiInput {
  ticketId: JsonInteger;
  user: `0x${string}`;
  legs: SignBetLegInput[];
  /** Stake in whole USDC, exactly as typed ("100", "12.5"). Never a float. */
  stake: string;
  /** Quoted price, scaled x1000 (2780 = 2.78) — forwarded unmodified. */
  odds: ScaledOdds;
  marketType: string;
  selectionIndex?: JsonInteger;
  /** Human line, e.g. 3.5 or "3.5" — the engine applies its own 1000× scaling. */
  lineValue?: number | string;
  isParlay: boolean;
}

export interface ParseSignBetPayloadOptions {
  defaultTicketId?: JsonInteger;
}

export interface SignBetPayload {
  ticketId: string;
  user: `0x${string}`;
  matchIds: string[];
  amount: string;
  odds: string;
  marketType: string;
  selectionIndex: string;
  lineValue: string;
  kickoffTimes: string[];
  isParlay: boolean;
  /** Parlays only — each leg's own pick. See `SignBetLegPickInput`. */
  legs?: SignBetLegPayload[];
  /** Resend after a `PAYOUT_CAPPED` 409, once the player confirmed the capped payout. */
  acceptCappedPayout?: boolean;
  signal?: AbortSignal;
}

export interface SignBetResponse {
  signature: `0x${string}`;
  expiration: JsonInteger;
  expiresAt?: number;
  /** Engine clock (Unix seconds) when it signed. Lets the expiry check ignore a wrong device clock. */
  serverTime?: number;
  expiresInSeconds?: number;
  ticketId?: JsonInteger;
  message?: {
    ticketId: JsonInteger;
    user: `0x${string}`;
    matchIds: JsonInteger[];
    amount: JsonInteger;
    odds: JsonInteger;
    marketType?: string | JsonInteger;
    selectionIndex?: JsonInteger;
    lineValue?: JsonInteger;
    expiration: JsonInteger;
    isParlay: boolean;
  };
  contractParams?: {
    ticketId: JsonInteger;
    matchIds: JsonInteger[];
    amount: JsonInteger;
    odds: JsonInteger;
    marketType?: string | JsonInteger;
    selectionIndex?: JsonInteger;
    lineValue?: JsonInteger;
    expiration: JsonInteger;
    isParlay: boolean;
  };
}

export interface RelayedBetPayload {
  user: `0x${string}`;
  ticketId: string;
  matchIds: string[];
  amount: string;
  odds: string;
  marketType: string;
  selectionIndex: string;
  lineValue: string;
  expiration: string;
  isParlay: boolean;
  riskEngineSignature: `0x${string}`;
  userSignature: `0x${string}`;
}

export interface RelayedBetResponse {
  success?: boolean;
  message?: string;
  txHash?: `0x${string}`;
  [key: string]: unknown;
}

export interface BetTicket {
  ticketId: JsonInteger;
  user: `0x${string}`;
  matchIds: JsonInteger[];
  amount: JsonInteger;
  odds: JsonInteger;
  status: string;
  createdAt: number;
  isParlay: boolean;
}

export interface WithdrawalLockSummary {
  status: "NONE" | "LOCKED" | "CLAIMABLE";
  amount: string;
  releaseAt: string | null;
  secondsRemaining: number;
  claimable: boolean;
  queueId: string | null;
  pendingCount: number;
}

/** A single pending/releasing zero-fee withdrawal request (V5 atomic vault). */
export interface WithdrawalQueueEntry {
  id: string;
  amount: string;
  releaseAt: string;
  secondsRemaining: number;
  status: "PENDING" | "RELEASING";
  cancellable: boolean;
}

export interface RecentWithdrawalEntry {
  id: string;
  amount: string;
  status: "COMPLETED" | "FAILED" | "CANCELLED";
  completedAt: string | null;
  txHash: string | null;
}

export interface RiskEngineProfileWalletResponse {
  success?: boolean;
  wallet: string;
  availableCash: string;
  /** gUSDC free to withdraw or request (after freezes). */
  availableBalance: string;
  /** gUSDC currently frozen by active withdrawal requests. */
  frozenTotal: string;
  /** Active zero-fee withdrawal requests. */
  withdrawals: WithdrawalQueueEntry[];
  /** Recently completed, failed, or cancelled withdrawal requests. */
  recentWithdrawals: RecentWithdrawalEntry[];
  withdrawal: WithdrawalLockSummary;
  portfolio: {
    totalValue: string;
    totalWon: string;
    pnl: string;
  };
  /**
   * B6's additive Total Assets block — the four rows and their sum, plus a 24h change that
   * measures **platform performance only** (it does not move on a deposit or a new bet).
   *
   * Left as an opaque record on purpose. Every value is a signed decimal string, "-0.00"
   * included, `change24h` is nullable and `percentage` is independently nullable inside it;
   * `src/lib/totalAssetsChange.ts` owns that parsing so no caller reimplements the signed-zero
   * rule. Optional because an engine older than 2026-09-14 does not send it.
   */
  totalAssets?: Record<string, unknown>;
  activeBets: {
    totalValue: string;
    count: number;
  };
  vault: {
    currentValue: string;
    totalShares: string;
    /**
     * `estApy`, `estApyBoosted` and `rewardApr` used to live here and are now REMOVED from the
     * payload by the engine (api-issues #2). APR spec §1 retired the generic single number, and
     * the field contradicted itself in the field: "0.00" here against 2.5589 from
     * `/vault/platform-apr` for the same 30D window.
     *
     * Do not reintroduce them. Platform APR comes from `/vault/platform-apr` (authoritative)
     * and the per-wallet figure from `/vault/your-apr`, and each states its own basis. The old
     * combined `estApyBoosted` could not be read anyway: it lumped Line ② (lock acceleration,
     * haircuttable) with Line ③ ($GOAL emissions, not), so an LP could not see which risk they
     * were holding.
     */
    sharePrice: string;
    unpaidDividends?: string;
    totalDividendsPaid?: string;
  };
  vaultHealth: {
    globalTvl: string;
    safetyMeter: string;
    /**
     * The single NAV LPs deposit and withdraw at. With the Yield Buffer removed there is no
     * released/unreleased split, so this and `vault.sharePrice` describe the same number.
     */
    activeNav: string;
    /**
     * @deprecated Yield Buffer removed — the engine no longer sends this and nothing renders
     * it. Kept optional only so an un-upgraded backend still parses.
     */
    smoothingBuffer?: string;
    /**
     * Tier label for the reserve ratio: "Highest Protection" | "Standard" |
     * "Reduced" | "Full Shared Risk". Optional — older risk-engine builds omit it.
     */
    protectionLevel?: string;
    /** Reserve ratio in basis points — drives the gauge fill when present. */
    reserveRatioBps?: number;
    /**
     * T-value in basis points. Retired by LP Setup V1.4 (replaced by "LP fixed absorption
     * + reserve cap tiered by health", which V6.6 `finalizeMatchLoss` implements) and no
     * longer rendered. Kept on the type only because the engine still sends it.
     */
    tValueBps?: number;
  };
}

export interface RiskEngineProfileBet {
  ticketId?: JsonInteger;
  id?: JsonInteger;
  user?: `0x${string}`;
  matchIds?: JsonInteger[];
  /** Singles: the fixture the bet is on (the same id the matches feed uses). */
  matchId?: JsonInteger;
  /** Singles: "MATCH_ODDS_1X2" | "OVER_UNDER" | "HANDICAP" | "CUSTOM", or the enum value 0-3. */
  marketType?: string | number;
  amount?: JsonInteger;
  stake?: JsonInteger;
  odds?: JsonInteger;
  decimalOdds?: JsonInteger;
  status?: string;
  createdAt?: JsonInteger;
  timestamp?: JsonInteger;
  updatedAt?: JsonInteger;
  isParlay?: boolean;
  legsWon?: number;
  match?: string;
  selection?: string;
  /** Singles: the fixture's live state. Absent when the fixture isn't on record. */
  matchStatus?: { short: string; long: string; elapsed: number | null; isLive: boolean };
  /** Parlays only: each leg's recorded match, pick and signed odds (x1000). Absent before #81. */
  legDetails?: {
    matchId: JsonInteger;
    match: string;
    selection: string;
    odds: number;
    /**
     * This leg on its own pick (risk-engine #105): won / lost / void / pending. `void` = the
     * match produced no result, so the leg is dropped and the ticket repriced (ADR-006).
     */
    status?: "won" | "lost" | "void" | "pending" | string;
    /** This leg's fixture state. Absent when the fixture isn't on record. */
    matchStatus?: { short: string; long: string; elapsed: number | null; isLive: boolean };
  }[];
  /**
   * What settlement actually paid, in human USDC, from the vault's `BetSettled` event
   * (#105): the payout on a win — the REPRICED payout after a dropped leg — and 0 on a loss.
   * Absent until settled and indexed. Show this, not `potentialPayout`, on a finished bet.
   */
  paidOut?: number;
  /**
   * Parlays only, and only while a leg is void (#105): the signed payout divided by the
   * dropped legs' odds. On an open ticket it is what the ticket can now pay.
   */
  repricedPayout?: number;
}

export interface RiskEngineProfileBetsResponse {
  active: {
    singles: RiskEngineProfileBet[];
    parlays: RiskEngineProfileBet[];
  };
  finished: {
    singles: RiskEngineProfileBet[];
    parlays: RiskEngineProfileBet[];
  };
}

// ─── Wallet transaction history ───────────────────────────────────────────────

export type TransactionGroup = "BET" | "USDC" | "LP" | "DIVIDEND";

export type TransactionType =
  | "USDC_DEPOSIT"
  | "USDC_WITHDRAWAL"
  | "BET_PLACED"
  | "BET_WON"
  | "BET_LOST"
  | "BET_REFUNDED"
  | "LP_DEPOSIT"
  | "LP_WITHDRAWAL"
  | "DIVIDEND_PAYOUT";

export type TransactionStatus =
  | "ON_HOLD"
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED";

export type TransactionDirection = "credit" | "debit";

export interface TransactionItem {
  id: string;
  type: TransactionType;
  group: TransactionGroup;
  direction: TransactionDirection;
  /** USDC, 2-decimal string (e.g. "137.00"). Always unsigned — `direction` carries the sign. */
  amount: string;
  currency: "USDC";
  status: TransactionStatus;
  /** ISO-8601 moment the event occurred. */
  timestamp: string;
  txHash: string | null;
  meta?: Record<string, unknown>;
}

export interface TransactionHistoryResponse {
  success: boolean;
  wallet: string;
  items: TransactionItem[];
  /** Pass back as `?before=` for the next (older) page. `null` = end of the timeline. */
  nextCursor: string | null;
}

export type LpWithdrawPayload = SignedLpWithdrawPayload;

export interface DelayedWithdrawLpResponse {
  status: string; // "Queued"
  id: string;
  amount: string;
  releaseAt: string;
  availableBalance: string;
  frozenTotal: string;
}

export type CancelDelayedWithdrawPayload = SignedLpWithdrawPayload;

export interface CancelDelayedWithdrawResponse {
  status: string; // "Cancelled"
  id: string;
  unfrozen: string;
  availableBalance: string;
  frozenTotal: string;
}

export interface ClaimDelayedWithdrawResponse {
  status: string;
  amount: string;
  fee: string;
  count: number;
  txHashes: string[];
  warning?: string;
}

export type InstantWithdrawLpResponse = {
  [key: string]: unknown;
};

function normalizeTicket(raw: unknown, fallbackStatus: string): BetTicket | null {
  if (!isRecord(raw)) return null;

  const matchIds = normalizeMatchIds(raw.matchIds);
  const user =
    typeof raw.user === "string" && raw.user.startsWith("0x")
      ? (raw.user as `0x${string}`)
      : (reportFallback("ticket-missing-user", "ticket without a wallet address"), FALLBACK_WALLET);

  const statusRaw = typeof raw.status === "string" && raw.status.trim()
    ? raw.status.trim()
    : fallbackStatus;
  const status = statusRaw.toLowerCase();

  const createdAt = normalizeCreatedAt(raw.createdAt ?? raw.timestamp ?? raw.updatedAt);
  const ticketId = normalizeIntegerLike(raw.ticketId ?? raw.id ?? createdAt.toString(), createdAt.toString());
  const amount = normalizeAmountRaw(raw.amount ?? raw.stake ?? raw.totalValue ?? raw.totalStake);
  const odds = normalizeOddsScaled(raw.odds ?? raw.decimalOdds ?? raw.combinedOdds ?? raw.potentialOdds);
  const isParlay = typeof raw.isParlay === "boolean" ? raw.isParlay : matchIds.length > 1;

  return {
    ticketId,
    user,
    matchIds,
    amount,
    odds,
    status,
    createdAt,
    isParlay,
  };
}

export function buildSignBetPayloadFromUi(input: BuildSignBetPayloadFromUiInput): SignBetPayload {
  if (!Array.isArray(input.legs) || input.legs.length === 0) {
    throw new Error("At least one leg is required to sign a bet");
  }

  const marketType = requireKnownMarketType(input.marketType);
  const ticketId = requireIntegerLike(input.ticketId, "ticketId");
  const matchIds = input.legs.map((leg, index) => requireIntegerLike(leg.matchId, `matchIds[${index}]`));
  const kickoffTimes = input.legs.map((leg, index) => requireIntegerLike(leg.kickoffTime, `kickoffTimes[${index}]`));

  if (matchIds.length !== kickoffTimes.length) {
    throw new Error("matchIds and kickoffTimes must have the same length");
  }

  const isParlay = requireBoolean(input.isParlay, "isParlay");

  return {
    ticketId,
    user: requireHexAddress(input.user),
    matchIds,
    amount: requirePositiveAmount(input.stake, "stake"),
    odds: requireQuotedOdds(input.odds, "odds"),
    marketType,
    selectionIndex: requireIntegerLike(input.selectionIndex ?? 0, "selectionIndex"),
    // Human line ("3.5"), not a scaled integer — the engine multiplies by 1000.
    lineValue: normalizeHumanNumber(input.lineValue ?? 0, "lineValue"),
    kickoffTimes,
    isParlay,
    ...(isParlay ? { legs: buildSignBetLegs(input.legs, matchIds) } : {}),
  };
}

/**
 * Every parlay leg's pick, or a thrown error. A parlay signed without them still places,
 * but can never settle automatically — so a missing pick is refused here, before the
 * user signs, rather than discovered as a ticket stuck in manual review.
 */
function buildSignBetLegs(legs: SignBetLegInput[], matchIds: string[]): SignBetLegPayload[] {
  return legs.map((leg, index) => {
    const field = `legs[${index}]`;
    if (!leg.pick) {
      throw new Error(`${field} has no pick — every parlay leg must say what was picked`);
    }
    const odds = Number(requireQuotedOdds(leg.pick.odds, `${field}.odds`));
    return {
      // The same id the ticket's `matchIds[i]` carries: the signer rejects legs that
      // do not list the same matches in the same order.
      matchId: matchIds[index],
      marketType: requireKnownMarketType(leg.pick.marketType),
      selectionIndex: requireIntegerLike(leg.pick.selectionIndex, `${field}.selectionIndex`),
      lineValue: normalizeHumanNumber(leg.pick.lineValue ?? 0, `${field}.lineValue`),
      odds,
    };
  });
}

export function parseSignBetPayloadInput(raw: unknown, options?: ParseSignBetPayloadOptions): SignBetPayload {
  if (!isRecord(raw)) {
    throw new Error("sign-bet payload must be a JSON object");
  }

  const ticketIdValue = raw.ticketId ?? options?.defaultTicketId;
  if (ticketIdValue === undefined || ticketIdValue === null) {
    throw new Error("ticketId is required");
  }

  const matchIds = requireIntegerArray(raw.matchIds, "matchIds");
  const kickoffTimes = requireIntegerArray(raw.kickoffTimes, "kickoffTimes");

  if (matchIds.length !== kickoffTimes.length) {
    throw new Error("kickoffTimes length must match matchIds length");
  }

  return {
    ticketId: requireIntegerLike(ticketIdValue, "ticketId"),
    user: requireHexAddress(raw.user),
    matchIds,
    amount: normalizeHumanNumber(raw.amount, "amount"),
    odds: normalizeHumanNumber(raw.odds, "odds"),
    marketType: requireMarketType(raw.marketType),
    selectionIndex: requireIntegerLike(raw.selectionIndex ?? 0, "selectionIndex"),
    lineValue: normalizeHumanNumber(raw.lineValue ?? 0, "lineValue"),
    kickoffTimes,
    isParlay: requireBoolean(raw.isParlay, "isParlay"),
  };
}

export interface BetContext {
  ticketId: bigint;
  matchIds: bigint[];
  amount: bigint;
  odds: bigint;
  marketType: number;
  selectionIndex: number;
  lineValue: bigint;
  expiration: bigint;
  isParlay: boolean;
  signature: `0x${string}`;
}

export function resolveBetContextFromResponse(
  resp: SignBetResponse,
  fallbackMarket?: { marketType: number; selectionIndex: number; lineValue: bigint },
): BetContext {
  const msg = resp.contractParams ?? resp.message;

  if (!msg) {
    throw new Error(
      "sign-bet response missing both 'message' and 'contractParams'. " +
      "The risk-engine backend must return scaled values for the on-chain transaction.",
    );
  }

  const { ticketId, matchIds, amount, odds, marketType, selectionIndex, lineValue, expiration, isParlay } = msg;

  if (ticketId == null || amount == null || odds == null || expiration == null) {
    throw new Error(
      "sign-bet response message missing required fields (ticketId, amount, odds, expiration).",
    );
  }

  const scaledAmount = BigInt(amount);
  if (scaledAmount <= 0n) {
    throw new Error(
      "sign-bet response returned a zero amount — refusing to place a zero-value bet. " +
      "The indexer rejects zero-amount BetPlaced events, so the bet would never appear.",
    );
  }

  const fallbackSelectionIndex = fallbackMarket?.selectionIndex ?? 0;
  const fallbackLineValue = fallbackMarket?.lineValue ?? 0n;

  const resolvedMarketType = marketTypeToContractValue(
    marketType ?? fallbackMarket?.marketType ?? 0,
    fallbackMarket?.marketType ?? 0,
  );
  const resolvedSelectionIndex = Number(normalizeIntegerLike(selectionIndex, String(fallbackSelectionIndex)));

  // The signature covers marketType/selectionIndex, so whatever the engine signed
  // is what settles. If it does not match the pick the user confirmed, the ticket
  // would settle on a different market (e.g. an Over 3.5 stake priced at O/U odds
  // but resolved as a home win) — refuse instead of placing it.
  if (fallbackMarket) {
    if (resolvedMarketType !== fallbackMarket.marketType) {
      throw new Error(
        `The risk engine signed market type ${resolvedMarketType} for a bet placed on market type ${fallbackMarket.marketType}. ` +
        "Placing it would settle your bet on the wrong market, so it was cancelled.",
      );
    }

    if (resolvedSelectionIndex !== fallbackMarket.selectionIndex) {
      throw new Error(
        `The risk engine signed selection ${resolvedSelectionIndex} for a bet placed on selection ${fallbackMarket.selectionIndex}. ` +
        "Placing it would settle your bet on the wrong selection, so it was cancelled.",
      );
    }
  }

  return {
    ticketId: BigInt(ticketId),
    matchIds: (matchIds ?? []).map((id) => BigInt(id)),
    amount: scaledAmount,
    odds: BigInt(odds),
    marketType: resolvedMarketType,
    selectionIndex: resolvedSelectionIndex,
    lineValue: BigInt(normalizeIntegerLike(lineValue, fallbackLineValue.toString())),
    expiration: BigInt(expiration),
    isParlay: !!isParlay,
    signature: resp.signature,
  };
}

/**
 * Seconds left on a signature, measured on the engine's clock. The vault checks
 * `block.timestamp`, never the phone, so a device a few minutes fast must not read as expired.
 * `receivedAtMs` is a monotonic reading (`performance.now()`) taken when the response arrived;
 * `nowMs` is the same clock now. Without `serverTime` this falls back to the device clock.
 */
export function signatureSecondsLeft(
  resp: Pick<SignBetResponse, "serverTime">,
  expiration: bigint | number,
  receivedAtMs: number,
  nowMs: number,
  deviceNowMs: number = Date.now(),
): number {
  const server = Number(resp.serverTime);
  const serverNow =
    Number.isFinite(server) && server > 0 ? server + (nowMs - receivedAtMs) / 1000 : deviceNowMs / 1000;
  return Number(expiration) - serverNow;
}

export const signBet = async (payload: SignBetPayload): Promise<SignBetResponse> => {
  const { signal, ...bodyPayload } = payload;
  return request<SignBetResponse>("/sign-bet", {
    method: "POST",
    body: JSON.stringify(bodyPayload),
    signal,
  });
};

// ─── Parlay config and quote (risk-engine `parlay/`, V3.2 §2 and §9) ─────────

/** `GET /parlay/config` — the one source the frontend and the signer share. */
export interface ParlayConfig {
  allowedLegCounts: number[];
  /** Vault market keys parlays may use, e.g. `MATCH_ODDS_1X2`. */
  parlayAllowedMarkets: string[];
  /** Orders are refused above this price drop (0.01 = 1%). */
  oddsSlippageTolerance: number;
  quoteTtlSeconds: number;
  /** Seconds a signed order stays placeable. */
  signatureTtlSeconds: number;
  /** Betting closes this long before kickoff. */
  closeBeforeKickoffSec: number;
  postponeVoidAfterHours: number;
  /** Human USDC. */
  minStake: number;
  /** Human USDC; null = no maximum beyond the payout cap. */
  maxStake: number | null;
  /** Human USDC: the cap per ticket right now. */
  currentMaxPayout: number;
}

/** What a failed `/parlay/quote` or `/sign-bet` named: a V3.2 §2.6 error code. */
export type ParlayErrorCode =
  | "LEG_COUNT_INVALID"
  | "SAME_MATCH"
  | "MARKET_NOT_ALLOWED"
  | "MARKET_CLOSED"
  | "MATCH_CLOSED"
  | "ODDS_STALE"
  | "ODDS_INVALID"
  | "STAKE_OUT_OF_RANGE"
  | "FORWARD_BOOKING_FULL"
  | "PARLAY_LEGS_MISMATCH";

/** `POST /parlay/quote` body: one selection per leg, the stake in human USDC. */
export interface ParlayQuoteRequest {
  selections: { matchId: number; marketType: string; selectionIndex: number; lineValue: number }[];
  stake: number;
  /** The combined odds (x1000) the player last saw: a price drop beyond tolerance answers 409. */
  quotedCombinedOdds?: number;
}

/** The server quote (`serializeQuote`). `estimatedPayout` is authoritative — never multiply the odds. */
export interface ParlayQuote {
  legs: { matchId: number; marketType: string; selectionIndex: number; lineValue: number; odds: number }[];
  combinedOddsScaled: number;
  /** Total odds truncated to 2 dp, as shown. */
  displayOdds: number;
  stake: number;
  theoreticalPayout: number;
  maxPayout: number;
  capped: boolean;
  estimatedPayout: number;
  estimatedNetProfit: number;
  maxEffectiveStake: number;
  /** Unix seconds: when this quote stops being valid. */
  expiresAt: number;
}

/** Solana: config and quotes come from the chain (see `@/solana/quotes`). */
export const getParlayConfig = (): Promise<ParlayConfig> => import("@/solana/quotes").then((m) => m.solanaParlayConfig());

export const postParlayQuote = (body: ParlayQuoteRequest, _signal?: AbortSignal): Promise<ParlayQuote> =>
  import("@/solana/quotes").then((m) => m.solanaParlayQuote(body));

/** The §2.6 code a failed request carried, or null (network failure, other errors). */
export function parlayErrorCode(error: unknown): ParlayErrorCode | null {
  if (!(error instanceof RiskEngineHttpError) || !isRecord(error.body)) return null;
  const { code } = error.body;
  return typeof code === "string" && PARLAY_ERROR_CODES.has(code) ? (code as ParlayErrorCode) : null;
}

const PARLAY_ERROR_CODES = new Set<string>([
  "LEG_COUNT_INVALID",
  "SAME_MATCH",
  "MARKET_NOT_ALLOWED",
  "MARKET_CLOSED",
  "MATCH_CLOSED",
  "ODDS_STALE",
  "ODDS_INVALID",
  "STAKE_OUT_OF_RANGE",
  "FORWARD_BOOKING_FULL",
  "PARLAY_LEGS_MISMATCH",
]);

/** A quote the engine refused with ODDS_CHANGED: the fresh quote it carries, if readable. */
export function quoteFromOddsChanged(error: unknown): ParlayQuote | null {
  if (!(error instanceof RiskEngineHttpError) || error.status !== 409 || !isRecord(error.body)) return null;
  if (error.body.code !== "ODDS_CHANGED" || !isRecord(error.body.latest)) return null;
  return error.body.latest as unknown as ParlayQuote;
}

export const postRelayedBet = (payload: RelayedBetPayload): Promise<RelayedBetResponse> =>
  request<RelayedBetResponse>("/relayed-bet", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getProfileWallet = async (wallet: `0x${string}`): Promise<RiskEngineProfileWalletResponse> => {
  const path = `/profile/overview?${new URLSearchParams({ wallet }).toString()}`;
  return parseProfileResponse(profileSchemas.riskWallet, await request<unknown>(path), `GET ${path}`) as RiskEngineProfileWalletResponse;
};

export const getProfileBets = async (wallet: `0x${string}`): Promise<RiskEngineProfileBetsResponse> => {
  const path = `/profile/bets?${new URLSearchParams({ wallet }).toString()}`;
  return parseProfileResponse(profileSchemas.riskBets, await request<unknown>(path), `GET ${path}`) as RiskEngineProfileBetsResponse;
};

/**
 * Unified wallet transaction timeline (`GET /profile/transactions?wallet=`).
 *
 * Phase 1 on the risk-engine side sources real rows for bets (BET_PLACED / BET_WON /
 * BET_LOST) and LP withdrawals. USDC_DEPOSIT, USDC_WITHDRAWAL, LP_DEPOSIT, BET_REFUNDED
 * and DIVIDEND_PAYOUT are part of the response contract but stay empty until the
 * chain-indexer produces them — absence means "not indexed yet", not "no activity".
 */
export const getProfileTransactions = async (
  wallet: `0x${string}`,
  options?: { limit?: number; before?: string; types?: string[]; signal?: AbortSignal },
): Promise<TransactionHistoryResponse> => {
  const query = new URLSearchParams({ wallet });
  if (options?.limit) query.set("limit", String(options.limit));
  if (options?.before) query.set("before", options.before);
  if (options?.types?.length) query.set("types", options.types.join(","));

  const path = `/profile/transactions?${query.toString()}`;
  return parseProfileResponse(
    profileSchemas.transactions,
    await request<unknown>(path, { signal: options?.signal }),
    `GET ${path}`,
  ) as unknown as TransactionHistoryResponse;
};

export interface FaucetClaimResponse {
  success: boolean;
  wallet: string;
  /** Whole $GOAL dispensed, e.g. "1000". */
  amount: string;
  txHash: string;
}

/**
 * Testnet $GOAL faucet (`POST /faucet/goal`) — 1000 $GOAL per wallet, 24h cooldown.
 *
 * Throws `RiskEngineHttpError` with status 429 (cooldown active, `retryAfterSeconds`
 * set) or 503 (faucet empty / unconfigured).
 */
export const claimGoalFaucet = (wallet: `0x${string}`) =>
  request<FaucetClaimResponse>("/faucet/goal", {
    method: "POST",
    body: JSON.stringify({ wallet }),
  });

export const instantWithdrawLP = (payload: LpWithdrawPayload) =>
  request<InstantWithdrawLpResponse>("/vault/instant-withdraw-lp", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const delayedWithdrawLP = (payload: LpWithdrawPayload) =>
  request<DelayedWithdrawLpResponse>("/vault/delayed-withdraw-lp", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const cancelDelayedWithdrawLP = (payload: CancelDelayedWithdrawPayload) =>
  request<CancelDelayedWithdrawResponse>("/vault/cancel-delayed-withdraw", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const claimDelayedWithdraw = (payload: SignedLpWithdrawPayload) =>
  request<ClaimDelayedWithdrawResponse>("/vault/claim-delayed-withdraw", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getUserBets = async (wallet: `0x${string}`): Promise<BetTicket[]> => {
  const response = await request<BetTicket[] | RiskEngineProfileBetsResponse>(
    `/profile/bets?${new URLSearchParams({ wallet }).toString()}`,
  );

  if (Array.isArray(response)) return response;

  const pending = [
    ...(response.active?.singles ?? []),
    ...(response.active?.parlays ?? []),
  ]
    .map((bet) => normalizeTicket(bet, "pending"))
    .filter((bet): bet is BetTicket => bet !== null);
  const settled = [
    ...(response.finished?.singles ?? []),
    ...(response.finished?.parlays ?? []),
  ]
    .map((bet) => normalizeTicket(bet, "finished"))
    .filter((bet): bet is BetTicket => bet !== null);

  return [...pending, ...settled];
};

// ─── esGOAL rewards ───────────────────────────────────────────────────────────

export interface EsGoalAllocation {
  epoch: number;
  account: `0x${string}`;
  /**
   * Allocation in base units (18 decimals). `preserveIntegerFields` keeps this a
   * string so 18-decimal amounts survive JSON parsing without float rounding.
   */
  amount: JsonInteger;
  proof: `0x${string}`[];
}

/**
 * Fetch a wallet's esGOAL allocation for an epoch.
 *
 * Returns `null` on 404 — the documented "nothing to claim" response — so callers
 * can filter epochs without treating an empty allocation as an error.
 */
export async function fetchEsGoalAllocation(
  epoch: number,
  wallet: `0x${string}`,
): Promise<EsGoalAllocation | null> {
  try {
    return await request<EsGoalAllocation>(
      `/esgoal/allocation?${new URLSearchParams({ epoch: String(epoch), wallet }).toString()}`,
    );
  } catch (error) {
    if (error instanceof RiskEngineHttpError && error.status === 404) return null;
    throw error;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Line ② (Boosted Yield), $GOAL price and the DEX quote.
//
// These five endpoints landed in risk-engine after the $Goal tab shipped, and they are
// exactly the feeds `lib/boostMultiplier.ts` named as missing: a network-wide MP
// accumulator (`stats.totalMps`), an LP-equity figure (`stats.lpEquityUsd`) and a $GOAL
// price (`stats.goalUsdPrice`). With those present the boost and the boosted-yield
// figures are computable, so the em-dash states are no longer the honest answer.
//
// The engine computes `m` itself in `/vault/dividend-preview`, so the frontend reads its
// answer rather than re-deriving §5.5 Step 1 — one implementation of the maths, on the
// side that owns the ledger.
// ─────────────────────────────────────────────────────────────────────────────

/** Network-wide Line ② inputs behind `R_lock` (Whitepaper §5.5 Step 1). */
export interface DividendRateStats {
  /** Network-wide veGOAL, token units. */
  totalVeSupply: number;
  /** Network-wide Multiplier Points, token units. 0 until the accumulator backfills. */
  totalMps: number;
  goalUsdPrice: number;
  lpEquityUsd: number;
  activeTvlUsd: number;
  reserveUsd: number;
}

export interface DividendRateResponse {
  /** Raw `R_lock` = (network veGOAL + MPs, in USD) / LP Equity Value. */
  rLock: number;
  /** `R_lock` clamped to [5%, 25%]. */
  rEffective: number;
  /** `0.6 / R_effective`. */
  factor: number;
  /** True when the pool is cold-starting and `R` is pinned to the 5% floor. */
  coldStart: boolean;
  stats: DividendRateStats;
}

/** This wallet's Line ② weight and capped entitlement (§5.5 Steps 1–3). */
export interface DividendPreviewResponse {
  /** §5.5 Step 1's `m`, in [0.4, 1.0]. */
  m: number;
  principalUsd: number;
  /** Boosted-yield entitlement for the period, USDC. */
  entitlementUsd: number;
  /**
   * Present once the engine reports a pool-limited payout: `true` means the network's
   * demand exceeded the dividend pool and every LP takes a pro-rata haircut (§5.5 Step 3).
   */
  prorated?: boolean;
}

/**
 * The NAV curve, one point per settlement event (APR spec §3.3). `realtime` is the raw
 * movement only — the APR figure deliberately has no realtime window, because annualizing a
 * jump that happened seconds ago produces a meaningless number (spec §3.2).
 */
export interface NavCurveResponse {
  window: string;
  points: { nav: number; atUnix: number }[];
  /**
   * Last-settlement timestamp, unix seconds — the SAME value `/vault/platform-apr` carries
   * (api-issues #4). Spec §3.3 wants one "as of last settlement" label shared by the chart and
   * the figure beside it; before this field the frontend inferred it from the last point's
   * `atUnix` and hoped the two agreed. Optional so a pre-#4 engine still parses.
   */
  asOf?: number | null;
}

export interface PlatformAprResponse {
  asOf: number;
  defaultWindow: string;
  /** Annualized Line ① rate per window, as a decimal. `null` where the window has no data. */
  windows: Record<string, number | null>;
  /** Windows the engine flags as too short to be stable. */
  volatileWindows?: string[];
  /** NAV points behind the figures. Added 2026-09-14 with the 90D window. */
  pointCount?: number;
  /** Oldest NAV point, unix seconds — the real age of the pool's history. */
  oldestAtUnix?: number;
}

export interface GoalPriceResponse {
  /** $GOAL/USD, or `null` when no feed is configured or the answer is unusable. */
  goalUsdPrice: number | null;
  currency: string;
  /** Feed `updatedAt`, unix seconds. */
  asOf: number | null;
  configured: boolean;
  /**
   * True when the feed's last round is older than the engine's max age (24h default,
   * risk-engine #107). The price is still returned for display, but the engine refuses it
   * for valuation — so the UI must not present it as live.
   */
  stale?: boolean;
  /** Age of the last round in seconds, `null` when the feed carries no time. */
  ageSeconds?: number | null;
}

export interface GoalQuoteResponse {
  side: "buy" | "sell";
  amountIn: number;
  /** $GOAL out for a buy, USDC out for a sell. Meaningless while `configured` is false. */
  expectedOut: number;
  goalUsdPrice: number | null;
  feeBps: number;
  /** False until `GOAL_USDC_POOL` is set on the engine — Buy/Sell must stay disabled. */
  configured: boolean;
}

/**
 * `GET /vault/goal-swap-tx` — an **executable** swap, not an indicative quote.
 *
 * The engine resolves the pool's two tokens on-chain (so USDC is never hard-coded), prices the
 * trade off the live pool, and returns the router, the ERC-20 approval and the exact
 * `exactInputSingle` params with `amountOutMinimum` already reduced by `slippageBps`. The
 * frontend submits approval → swap against these values and derives none of them itself: a
 * client-side minimum-out computed from a separately-fetched quote can drift from the pool the
 * router will actually trade against, and the difference is the user's money.
 *
 * `configured: false` means the engine has no `GOAL_USDC_POOL` — Buy/Sell must stay disabled.
 */
export interface GoalSwapTxResponse {
  side: "buy" | "sell";
  configured: boolean;
  goalUsdPrice: number | null;
  /** Expected output in whole tokens, before slippage. */
  expectedOut: number;
  slippageBps: number;
  tokenIn: `0x${string}`;
  tokenOut: `0x${string}`;
  amountInRaw: string;
  expectedOutRaw: string;
  /** The floor the router enforces. Submit this verbatim. */
  amountOutMinimumRaw: string;
  router: `0x${string}`;
  poolFee: number;
  approval: { token: `0x${string}`; spender: `0x${string}`; amount: string };
  swap: {
    to: `0x${string}`;
    method: string;
    params: Record<string, string>;
    callData: `0x${string}`;
  };
}

export type GoalPriceWindow = "24H" | "7D" | "30D" | "1Y" | "All";

export interface GoalPricePoint {
  priceUsd: number;
  atUnix: number;
}

export interface GoalPriceHistoryResponse {
  window: GoalPriceWindow;
  asOf: number | null;
  points: GoalPricePoint[];
}

/**
 * Reserve protection labels, exactly as `/vault/health` spells them. They mirror the
 * contract's own `_reserveCapBps` tiers; the frontend renders the engine's label rather
 * than re-deriving it, because a re-derive is what once showed a 28% reserve as
 * "1.5% Standard" instead of "3% Maximum".
 */
export type ProtectionLabel =
  | "Maximum Protection"
  | "Standard Baseline"
  | "Reduced Protection"
  | "Fully Shared";

/**
 * `GET /vault/health` — the whole health card in one payload (LP Setup V1.7 §IV/§V).
 *
 * `activeTvlUsd` here is the **V1.7 ledger figure** (LP Equity + Retained Reserve), not the
 * contract's `getVaultSnapshot()[1]`: that on-chain derivation reads high by the vault's
 * unaccounted residue, which is not fixed and must never be hard-coded (ADR-001). Read Active
 * TVL from here and nowhere else.
 *
 * Reserve health is Retained Reserve ÷ Active TVL — Retained alone, because the Pending
 * Dividend Pool and the buyback carve-out are already spoken for and absorb nothing.
 */
export interface VaultHealthResponse {
  /** Display-only. Never a risk denominator: players inflate it by depositing gCash. */
  globalTvlUsd: number;
  /**
   * The sole legitimate risk denominator (V1.7 §V). Since risk-engine #106 this is the
   * contract's `getVaultSnapshot()[1]` — the figure the vault and the risk limits enforce.
   */
  activeTvlUsd: number;
  /**
   * The V1.7 ledger sum (LP Equity + Retained Reserve) that `activeTvlUsd` used to carry.
   * Reads high while settlement P&L is unbooked (ADR-003) — kept visible, never displayed
   * as Active TVL.
   */
  ledgerActiveTvlUsd?: number;
  lpEquityUsd: number;
  retainedReserveUsd: number;
  healthBps: number;
  healthPercent: number;
  /** Reserve loss-cover cap for the current tier, in bps of Active TVL. */
  capBps: number;
  capPercent: number;
  protectionLabel: ProtectionLabel | string;
  /** False only in the "Fully Shared" (<5%) tier, where the reserve contributes nothing. */
  protected: boolean;
  /** Whether Line ②'s ≥20% dividend gate is currently open (Token doc §5.5). */
  dividendGateOpen: boolean;
  /** The LP fixed first-loss rate, single-sourced with `/vault/risk-exposure`. */
  lpMandatoryAbsorptionBps: number;
}

export interface RiskExposureResponse {
  wallet: string;
  lpPositionUsd: number;
  mandatoryAbsorptionBps: number;
  residualRiskUsd: number;
}

export interface InstantExitFeeResponse {
  urBps: number;
  feeBps: number;
  feePercent: number;
  grossAssets?: number;
  feeAssets?: number;
  netAssets?: number;
}

/**
 * `GET /vault/instant-exit-quote` — the engine's signed quote for one instant exit at a
 * chosen slippage tolerance.
 *
 * This is the ONLY endpoint that knows what a tolerance is worth: `minAssetsOut` is the
 * engine's own floor for the quote, the number the LP is actually promised. The sheet
 * refuses to compute a floor itself, for the same reason `GoalTradeSheet` refuses to print
 * `expectedOut x 0.97` — a floor nothing has agreed to is worse than no floor.
 *
 * NOT DEPLOYED as of 2026-09-22: both the risk engine and the main API answer this path
 * with a 404, so `useInstantExitQuote` resolves to `unavailableReason` and the sheet
 * em-dashes the floor. `POST /vault/instant-withdraw-lp` also has no field for `quoteId`
 * or `engineSignature`, so even once the quote ships the tolerance stays advisory until
 * the withdraw payload can carry it — the sheet says so rather than implying enforcement.
 */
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
  /** Unix seconds. */
  expiresAt: number;
}

export interface EntryNavResponse {
  wallet: string;
  entryNav: number | null;
  currentNav: number | null;
  depositCount: number;
  totalDepositedUsd: number;
}

export type YourAprStatus = "live" | "building" | "no-position" | "pending-deposit-data";

export interface YourAprResponse {
  status: YourAprStatus;
  /** Total annualized return (decimal). Only non-null when `status` is `live`. */
  yourApr: number | null;
  navReturn: number | null;
  dividendReturn: number | null;
  holdingDays: number;
  /** For `building`: days left before the annualized figure is meaningful. */
  daysUntilLive?: number;
  /**
   * How the figure was computed (APR spec §4.2).
   *
   * `xirr` is the precise money-weighted return off dated cash flows. `simplified` is the
   * single-period approximation the engine falls back to when it has a net principal but no
   * dated deposit ledger — accurate enough to publish, but it must carry an "estimated"
   * disclaimer rather than the plain "(Live)" label, because it weights every deposit as if it
   * arrived at once. Absent on engines that predate the field; that is neither claim.
   */
  method?: "xirr" | "simplified";
}

export const getDividendRate = () => request<DividendRateResponse>("/vault/dividend-rate");

export const getDividendPreview = (wallet: `0x${string}`, line1Rate: number) =>
  request<DividendPreviewResponse>(
    `/vault/dividend-preview?${new URLSearchParams({
      wallet,
      line1Rate: String(line1Rate),
    }).toString()}`,
  );

export const getPlatformApr = () => request<PlatformAprResponse>("/vault/platform-apr");

export const getNavCurve = (window: string) =>
  request<NavCurveResponse>(
    `/vault/nav-curve?${new URLSearchParams({ window }).toString()}`,
  );

export const getGoalPrice = () => request<GoalPriceResponse>("/vault/goal-price");

export const getGoalQuote = (side: "buy" | "sell", amount: number) =>
  request<GoalQuoteResponse>(
    `/vault/goal-quote?${new URLSearchParams({ side, amount: String(amount) }).toString()}`,
  );

/**
 * Builds the executable swap.
 *
 * Returns `null` when the engine has neither a pool nor a $GOAL address configured: it answers
 * that case with a literal `null` body, which serialises as an empty 200. That is "Buy/Sell is
 * not available on this deployment", not a failure, so it must not surface as a thrown error —
 * every other failure still throws.
 */
export async function getGoalSwapTx(
  side: "buy" | "sell",
  amount: number,
  recipient: `0x${string}`,
  slippageBps?: number,
): Promise<GoalSwapTxResponse | null> {
  const query = new URLSearchParams({ side, amount: String(amount), recipient });
  if (slippageBps !== undefined && Number.isFinite(slippageBps)) {
    query.set("slippageBps", String(slippageBps));
  }
  try {
    return await request<GoalSwapTxResponse>(`/vault/goal-swap-tx?${query.toString()}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Empty response from")) return null;
    throw error;
  }
}

export const getGoalPriceHistory = (window: GoalPriceWindow) =>
  request<GoalPriceHistoryResponse>(
    `/vault/goal-price-history?${new URLSearchParams({ window }).toString()}`,
  );

export const getVaultHealth = () => request<VaultHealthResponse>("/vault/health");

export const getRiskExposure = (wallet: `0x${string}`) =>
  request<RiskExposureResponse>(
    `/vault/risk-exposure?${new URLSearchParams({ wallet }).toString()}`,
  );

export const getInstantExitFee = (amount?: number) => {
  const query = amount !== undefined && Number.isFinite(amount)
    ? `?${new URLSearchParams({ amount: String(amount) }).toString()}`
    : "";
  return request<InstantExitFeeResponse>(`/vault/instant-exit-fee${query}`);
};

/**
 * Lives here, beside `getInstantExitFee`, because every other `/vault/*` read does and
 * they share the risk-engine base. `lib/api.ts` has a same-named helper pointed at the
 * main API instead; that one is the Playground's debug probe and is left alone.
 */
export const getInstantExitQuote = (params: {
  shares: number;
  slippageToleranceBps: number;
  wallet?: `0x${string}`;
}) => {
  const query = new URLSearchParams({
    shares: String(params.shares),
    slippageToleranceBps: String(params.slippageToleranceBps),
  });
  if (params.wallet) query.set("walletAddress", params.wallet);
  return request<InstantExitQuoteResponse>(`/vault/instant-exit-quote?${query.toString()}`);
};

export const getEntryNav = (wallet: `0x${string}`) =>
  request<EntryNavResponse>(
    `/vault/entry-nav?${new URLSearchParams({ wallet }).toString()}`,
  );

export const getYourApr = (wallet: `0x${string}`) =>
  request<YourAprResponse>(`/vault/your-apr?${new URLSearchParams({ wallet }).toString()}`);

/**
 * One Line ② dividend payout, as the engine recorded it at distribution time.
 *
 * `amountUsd` is frozen when the batch runs, so a later $GOAL price move can never rewrite a
 * historical payout (APR spec §4.4). Line ② pays straight to the LP's balance, so `claimed`
 * is true on every row — there is no manual claim step to chase.
 */
export interface DividendDistribution {
  amountUsd: number;
  token: string;
  atUnix: number;
  roundId: number | null;
  tx: string | null;
  claimed: boolean;
  /**
   * §5.6's audit trail, persisted per round (B5). `entitlementUsd` is Step 1's individual cap —
   * `principal × Line ①'s rolling rate × 1.5 × (m − 0.4) ÷ 0.6`. `haircutRatio` is Step 2's
   * outcome: 1 when the pool covered every locked LP in full, below 1 when it did not and
   * everyone was pro-rated down. Null on rounds distributed before the engine persisted them.
   */
  entitlementUsd: number | null;
  haircutApplied: boolean | null;
  haircutRatio: number | null;
  periodStartUnix: number | null;
  periodEndUnix: number | null;
}

/**
 * A wallet's dividend record, which Token doc §XII requires beside the NAV curve: the Real
 * Yield track is "the NAV growth curve + the shareholder dividend pool's acceleration-dividend
 * records", and the curve alone only tells half of it — dividends never touch the share price.
 *
 * `accruedUsd` is the balance below LP Setup §IV's 5 USDC payout threshold, rolled forward to
 * the next Tuesday batch rather than dropped.
 */
export interface DividendLedgerResponse {
  wallet: string;
  distributions: DividendDistribution[];
  paidUsd: number;
  claimedUsd: number;
  accruedUsd: number;
}

/**
 * Line ③ — Sub-Ledger A's program state (Token doc §XII, §9.1.4).
 *
 * V3.4 replaced the annual decay table with three independently-accounted pools, so this is
 * pool arithmetic, not a calendar: Tiers 1 and 2A drain as new LPs arrive, and Tier 3 pays a
 * daily target that the 20% network-yield ceiling clips, carrying the remainder forward.
 *
 * `isRealYield: false` is the engine stating the thing §5.1 makes mandatory — this is the
 * platform handing out a pre-allocated pool, not yield the business earned.
 */
export interface Line3TierPool {
  capTokens: number;
  /** Tiers 1 and 2A report `paidTokens`; Tier 3 reports `distributedTokens`. */
  paidTokens?: number;
  distributedTokens?: number;
  remainingTokens: number;
}

export interface Line3StatusResponse {
  line: number;
  label: string;
  isRealYield: boolean;
  pools: {
    totalTokens: number;
    tier1: Line3TierPool;
    tier2: Line3TierPool;
    tier3: Line3TierPool;
  };
  distributedTokens: number;
  remainingTokens: number;
  progressPercent: number;
  rate: {
    /** Tier 3's reference daily baseline — explicitly not a promised schedule (§9.1.4). */
    dailyTargetTokens: number;
    /** Tokens the 20% ceiling has clipped and carried forward, not forfeited. */
    carriedTokens: number;
    apyCeilingPercent: number;
  };
  cadence: { accrual: string; payout: string; unlockDays: number };
  currentEpoch: number;
  /** Present only when a wallet was passed: their accrued-but-not-yet-published esGOAL. */
  wallet?: { address: string; pendingWei: string; pendingTokens: number };
}

/**
 * One Tier 1 / Tier 2A one-time award, as the engine recorded it (Token doc §9.1.2–9.1.3).
 *
 * `null` on the position response means "not awarded", which is NOT the same as "not
 * eligible": the award is granted by the weekly batch, and only if the qualifying position is
 * still in place when the batch runs. A deposit-and-withdraw inside the same week earns
 * nothing — that anti-churn rule is the cheapest sybil defence available on-chain, since
 * wallets cannot be linked (§VII).
 */
export interface EsGoalTierAward {
  /** Unix seconds the batch recorded the award, or null if the record predates the field. */
  awardedAt: number | null;
  amountWei: string;
  amountTokens: number;
  /** The award's USD value at grant time — frozen, like a dividend row. */
  rewardUsd: number;
  /** The deposit (Tier 1) or lock (Tier 2A) that qualified. */
  basisUsd: number;
  /** Tier 2A only: the lock term the coefficient was taken from. */
  termYears: number;
}

/**
 * `GET /esgoal/position?wallet=` (B2) — a wallet's whole Sub-Ledger A standing.
 *
 * The frontend must not compute any of this. In particular it must not compute what a wallet
 * *would* earn: every threshold, rate and cap behind Tiers 1 and 2A is env-tunable on the
 * engine and §VII flags all of them as uncalibrated starting points, so a hard-coded
 * "deposit $100 to earn 1%" would be a promise the engine can change without a redeploy.
 *
 * `tier3.networkWeightAsOf` doubles as the programme's liveness signal: it is the last accrual
 * timestamp, so `null` means no daily accrual has ever run. Worth checking before presenting
 * `nextBatchAt` as anything — that field is derived from the clock alone and names a Tuesday
 * whether or not the programme was ever started.
 */
export interface EsGoalPositionResponse {
  wallet: string;
  /** First-LP-deposit award. `null` until a batch grants it. */
  tier1: EsGoalTierAward | null;
  /** First-qualifying-lock award. `null` until a batch grants it. */
  tier2: EsGoalTierAward | null;
  tier3: {
    /** (principal + veGOAL USD) x m, in USD. */
    weightUsd: number;
    principalUsd: number;
    veGoalUsd: number;
    /** The Line ② boost multiplier, 0.4–1.0. */
    m: number;
    networkWeightUsd: number;
    /** Share of the network pool, or null until an accrual has cached a network figure. */
    sharePercent: number | null;
    /** Last accrual, unix seconds. `null` = the programme has never accrued. */
    networkWeightAsOf: number | null;
  };
  /** Accrued but not yet published in a Merkle root — not a claimable balance. */
  pending: { accruedWei: string; accruedTokens: number };
  /** Next Tuesday 03:00 UTC batch, from the clock. Not proof a batch will pay. */
  nextBatchAt: number;
  currentEpoch: number;
}

/**
 * `GET /esgoal/params` — the Tier 1 / 2A / 3 thresholds, rates and caps (Token doc §9.1, §VII).
 *
 * These live in the engine's env precisely because §VII flags every one of them as a
 * starting-point suggestion still to be calibrated, so they can change without a redeploy.
 * That is why the frontend reads them rather than hard-coding a "deposit $100, earn 1%" that
 * would silently start disagreeing with what the batch actually pays.
 *
 * Pure config — no DB or chain reads — so it is safe to cache hard. Live pool consumption and
 * per-wallet awards are deliberately NOT here; they stay on `/esgoal/status` and
 * `/esgoal/position?wallet=` so this one remains cacheable.
 */
export interface EsGoalTierParams {
  /** Always true while §VII is unsettled. Render these as current values, not as promises. */
  provisional: boolean;
  provisionalNote: string;
  tier1: {
    label: string;
    poolTokens: number;
    oneTime: boolean;
    minDepositUsd: number;
    rateBps: number;
    ratePct: number;
    capUsd: number;
    formula: string;
    summary: string;
    example: { depositUsd: number; awardUsd: number };
  };
  tier2A: {
    label: string;
    poolTokens: number;
    oneTime: boolean;
    minLockUsd: number;
    minTermYears: number;
    rateBps: number;
    /**
     * The HEADLINE rate, reachable only at a 4-year lock. Never render this next to the
     * minimum term — see `example`, which prices the minimum combination honestly.
     */
    ratePct: number;
    capUsd: number;
    /** Lock term (whole years) → coefficient. 1y is 0.35, so 5% becomes 1.75% at the minimum. */
    termCoefficients: Record<string, number>;
    formula: string;
    summary: string;
    example: {
      lockedUsd: number;
      termYears: number;
      termCoefficient: number;
      awardUsd: number;
    };
  };
  tier2B: { label: string; oneTime: boolean; uncapped: boolean; summary: string };
  tier3: {
    label: string;
    poolTokens: number;
    oneTime: boolean;
    years: number;
    apyCeilingBps: number;
    apyCeilingPct: number;
    summary: string;
  };
  cadence: {
    accrual: string;
    payout: string;
    payoutSchedule: string;
    nextBatchAt: number;
    awardCondition: string;
  };
  isRealYield: boolean;
}

export const getEsGoalParams = () => request<EsGoalTierParams>("/esgoal/params");

export const getEsGoalPosition = (wallet: `0x${string}`) =>
  request<EsGoalPositionResponse>(`/esgoal/position?${new URLSearchParams({ wallet }).toString()}`);

export const getLine3Status = (wallet?: `0x${string}`) =>
  request<Line3StatusResponse>(
    `/esgoal/status${wallet ? `?${new URLSearchParams({ wallet }).toString()}` : ""}`,
  );

export const getDividendLedger = (wallet: `0x${string}`) =>
  request<DividendLedgerResponse>(
    `/vault/dividend-ledger?${new URLSearchParams({ wallet }).toString()}`,
  );

export interface PnlHistoryResponse {
  wallet: string;
  window: string;
  /** "realized" — settled bets only; open positions contribute nothing. */
  basis: string;
  /** Signed decimal string, 2dp, e.g. "-29.21". */
  realizedPnl: string;
  settledCount: number;
  /** Last settlement inside the window, or null when nothing settled in it. */
  asOf: number | null;
  /** Already cumulative, oldest first. Two bets settling in one second share an `atUnix`. */
  points: { atUnix: number; pnl: number }[];
}

/**
 * Betting P&L history (B7). Lives on the **risk engine**, not matches-api — the frontend board
 * had it filed under matches-api and probed the wrong host for a week.
 *
 * Query order is `window` then `wallet`, per the engine's own documentation.
 */
export const getPnlHistory = (wallet: `0x${string}`, window: string) =>
  request<PnlHistoryResponse>(
    `/profile/pnl-history?${new URLSearchParams({ window, wallet }).toString()}`,
  );
