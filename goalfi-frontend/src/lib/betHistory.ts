import { settledParlayPayout } from "@/lib/parlaySettlement";
import type { ProfileBetsResponse, ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import type { BetHistoryEntry, BetHistoryOutcome } from "@/components/BetHistoryScreen";
import { parlayDetailLegs } from "@/lib/parlayLegDetails";

/**
 * Builds Bet History rows from the settled side of
 * `GET /profile/bets?wallet=` (risk-engine v6).
 *
 * That payload carries no placement timestamp and no market type, so
 * `placedAt` is omitted and `typeLabel` is inferred from the selection text.
 * Drop the inference here the day the backend returns `marketType`/`placedAt`.
 */

const OUTCOME_BY_STATUS: Record<string, BetHistoryOutcome> = {
  won: "won",
  lost: "lost",
  refunded: "refunded",
};

/** Terminal statuses only — a pending row is not history. */
function toOutcome(status: string): BetHistoryOutcome | null {
  return OUTCOME_BY_STATUS[status?.toLowerCase()] ?? null;
}

/**
 * Infers the market badge from the human-readable selection string, e.g.
 * "Over 2.5 Goals" → "O/U", "Barcelona -1.5" → "HANDICAP", "Vestri Win" → "1x2".
 */
export function inferMarketLabel(selection: string): string {
  const text = (selection ?? "").toLowerCase();
  if (!text.trim()) return "BET";
  if (/\b(over|under)\b|\bo\/u\b/.test(text)) return "O/U";
  if (/handicap|spread|[+-]\d/.test(text)) return "HANDICAP";
  return "1x2";
}

/**
 * Gross settled payout in USDC base units: nothing on a loss, the stake back on a
 * refund. Integers, so a history row can be reconciled against the chain exactly.
 */
function settledPayout(outcome: BetHistoryOutcome, stake: bigint, payout: bigint): bigint {
  if (outcome === "lost") return 0n;
  if (outcome === "refunded") return stake;
  return payout;
}

/** Signed settled P/L: profit on a win, the lost stake on a loss, the stake back on a refund. */
function settledAmount(outcome: BetHistoryOutcome, stake: bigint, payout: bigint): bigint {
  if (outcome === "lost") return -stake;
  if (outcome === "refunded") return stake;
  return payout - stake;
}

function fromSingle(bet: ProfileSingleBet): BetHistoryEntry | null {
  const outcome = toOutcome(bet.status);
  if (!outcome) return null;

  return {
    id: bet.ticketId,
    isParlay: false,
    typeLabel: outcome === "refunded" ? "REFUNDED" : inferMarketLabel(bet.selection),
    match: bet.match || "Unknown match",
    ...(bet.matchId ? { matchId: bet.matchId } : {}),
    selection: bet.selection,
    odds: bet.odds,
    outcome,
    amount: settledAmount(outcome, bet.stake, bet.potentialPayout),
    stake: bet.stake,
    payout: settledPayout(outcome, bet.stake, bet.potentialPayout),
  };
}

function fromParlay(bet: ProfileParlayBet): BetHistoryEntry | null {
  const outcome = toOutcome(bet.status);
  if (!outcome) return null;

  const legs = bet.legs || bet.matchIds.length || 1;
  // A win after a dropped leg pays less than the slip. Prefer what the engine paid, then the
  // engine's repriced figure; the bare slip is only right when nothing dropped.
  const wonPayout = settledParlayPayout({
    potentialPayout: bet.potentialPayout,
    paid: bet.paidPayout,
    repriced: bet.repricedPayout,
  }).amount;

  return {
    id: bet.ticketId,
    isParlay: true,
    typeLabel: outcome === "refunded" ? "REFUNDED" : `${legs}-Leg`,
    match: bet.match || "Combined Odds",
    outcome,
    amount: settledAmount(outcome, bet.stake, wonPayout),
    stake: bet.stake,
    payout: settledPayout(outcome, bet.stake, wonPayout),
    ...(bet.legDetails?.length ? { legs: parlayDetailLegs(bet, []) } : {}),
  };
}

export function buildBetHistoryEntries(bets: ProfileBetsResponse | null | undefined): BetHistoryEntry[] {
  if (!bets) return [];

  return [
    ...(bets.finished?.singles ?? []).map(fromSingle),
    ...(bets.finished?.parlays ?? []).map(fromParlay),
  ].filter((entry): entry is BetHistoryEntry => entry !== null);
}
