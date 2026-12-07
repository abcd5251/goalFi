import type { ProfileBetsResponse, ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import type { RiskEngineProfileBetsResponse } from "@/services/riskEngine";
import { parseTicketMatchStatus } from "@/lib/ticketMatchStatus";
import { parseParlayLegDetails, signedParlayOdds } from "@/lib/parlayLegDetails";
import { coerceScaledOdds, payoutBaseUnits, usdcFromNumber, type ScaledOdds } from "@/lib/odds";

/**
 * The risk-engine's `GET /profile/bets` payload, normalised into the shape Profile and
 * Bet History render: base-unit stakes and payouts, scaled odds, known statuses.
 */
export function normalizeRiskEngineBets(response: RiskEngineProfileBetsResponse): ProfileBetsResponse {
  const isNumericAmount = (v: unknown): boolean =>
    (typeof v === "number" && Number.isFinite(v)) ||
    (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v.trim()));

  const toNum = (v: unknown): number => {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    if (typeof v === "string") { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }
    if (typeof v === "bigint") return Number(v);
    return 0;
  };

  /**
   * The signed price, as a scaled integer. `odds` already is one (it is the field the
   * contract took); `decimalOdds` is the engine's human mirror and only gets used when
   * `odds` is missing — never in preference to it, since the mirror is the derived
   * number and the integer is the one the ticket settles on.
   */
  const normalizeOdds = (bet: Record<string, unknown>): ScaledOdds => {
    const odds = coerceScaledOdds(toNum(bet.odds));
    if (odds !== null) return odds;
    return coerceScaledOdds(toNum(bet.decimalOdds)) ?? 0;
  };

  /** Stake in USDC base units. `amount` is already base units; `stake` is whole USDC. */
  const normalizeStake = (bet: Record<string, unknown>): bigint => {
    if (bet.amount != null) return BigInt(Math.trunc(toNum(bet.amount)));
    return usdcFromNumber(toNum(bet.stake));
  };

  const normalizeStatus = (value: unknown, fallback: ProfileSingleBet["status"]): ProfileSingleBet["status"] =>
    (["pending", "active", "settling", "won", "lost", "refunded"].includes(String(value).toLowerCase())
      ? String(value).toLowerCase()
      : fallback) as ProfileSingleBet["status"];

  const normalizeSingle = (bet: Record<string, unknown>, fallback: ProfileSingleBet["status"]): ProfileSingleBet => {
    const odds = normalizeOdds(bet);
    const stake = normalizeStake(bet);
    const matchId = bet.matchId ?? (Array.isArray(bet.matchIds) ? bet.matchIds[0] : undefined);
    return {
      ticketId: String(bet.ticketId ?? bet.id ?? ""),
      match: String(bet.match ?? ""),
      ...(matchId != null && String(matchId) !== "" ? { matchId: String(matchId) } : {}),
      ...(bet.marketType != null && String(bet.marketType) !== "" ? { marketType: String(bet.marketType) } : {}),
      selection: String(bet.selection ?? ""),
      odds,
      stake,
      potentialPayout: usdcFromNumber(toNum(bet.potentialPayout)) || payoutBaseUnits(stake, odds),
      status: normalizeStatus(bet.status, fallback),
      ...(parseTicketMatchStatus(bet.matchStatus, bet) ? { matchStatus: parseTicketMatchStatus(bet.matchStatus, bet) } : {}),
    };
  };

  const normalizeParlay = (bet: Record<string, unknown>, fallback: ProfileParlayBet["status"]): ProfileParlayBet => {
    const legDetails = parseParlayLegDetails(bet.legDetails);
    const odds = signedParlayOdds(normalizeOdds(bet), legDetails);
    const stake = normalizeStake(bet);
    const matchIds = Array.isArray(bet.matchIds)
      ? (bet.matchIds as unknown[]).map(String)
      : [];
    const explicitLegs = typeof bet.legs === "number"
      ? bet.legs
      : Array.isArray(bet.legs) ? bet.legs.length : 0;
    return {
      ticketId: String(bet.ticketId ?? bet.id ?? ""),
      match: String(bet.match ?? ""),
      legs: matchIds.length || explicitLegs || 1,
      legsWon: typeof bet.legsWon === "number" ? bet.legsWon : undefined,
      odds,
      stake,
      potentialPayout: usdcFromNumber(toNum(bet.potentialPayout)) || payoutBaseUnits(stake, odds),
      status: normalizeStatus(bet.status, fallback),
      matchIds,
      legDetails,
      // Human USDC (#105). Only a real number: `toNum` turns junk into 0, and a won ticket
      // must never read "paid $0" (a lost one legitimately does).
      ...(isNumericAmount(bet.paidOut) ? { paidPayout: usdcFromNumber(toNum(bet.paidOut)) } : {}),
      ...(isNumericAmount(bet.repricedPayout) ? { repricedPayout: usdcFromNumber(toNum(bet.repricedPayout)) } : {}),
    };
  };

  const activeSingles = response?.active?.singles ?? [];
  const activeParlays = response?.active?.parlays ?? [];
  const finishedSingles = response?.finished?.singles ?? [];
  const finishedParlays = response?.finished?.parlays ?? [];

  return {
    active: {
      singles: (Array.isArray(activeSingles) ? activeSingles : []).map((bet) => normalizeSingle(bet as unknown as Record<string, unknown>, "active")),
      parlays: (Array.isArray(activeParlays) ? activeParlays : []).map((bet) => normalizeParlay(bet as unknown as Record<string, unknown>, "active")),
    },
    finished: {
      singles: (Array.isArray(finishedSingles) ? finishedSingles : []).map((bet) => normalizeSingle(bet as unknown as Record<string, unknown>, "lost")),
      parlays: (Array.isArray(finishedParlays) ? finishedParlays : []).map((bet) => normalizeParlay(bet as unknown as Record<string, unknown>, "lost")),
    },
  };
}
