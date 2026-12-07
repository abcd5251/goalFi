import type { ParlayLeg } from "@/types/domain";
import { coerceScaledOdds, decimalToScaledOdds, type ScaledOdds } from "@/lib/odds";
import { parseTicketMatchStatus, type TicketMatchStatus } from "@/lib/ticketMatchStatus";
import { legResultFromWire, type ParlayLegResult } from "@/lib/parlaySettlement";

/**
 * One parlay leg as the signer recorded it — `legDetails[]` on `GET /profile/bets`
 * (risk-engine #81). Present only on parlays signed since #81; older tickets never
 * had their picks recorded and never will.
 */
export interface ProfileParlayLegDetail {
  matchId: string;
  match: string;
  selection: string;
  /** The leg's signed price, scaled x1000. */
  odds: ScaledOdds;
  /** Won / lost / void / pending (`status`, risk-engine #105) — see `parseParlayLegResult`. */
  result?: ParlayLegResult;
  /** This leg's fixture state (`matchStatus`); absent when the fixture isn't on record. */
  matchStatus?: TicketMatchStatus;
}

/**
 * Reads `legDetails` off the wire. All-or-nothing: a leg with no price or no pick would
 * render as a made-up row, so any malformed entry drops the whole list and the ticket
 * falls back to the "unavailable" treatment, exactly like a pre-#81 parlay.
 */
export function parseParlayLegDetails(raw: unknown): ProfileParlayLegDetail[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;

  const legs: ProfileParlayLegDetail[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return undefined;
    const leg = entry as Record<string, unknown>;
    // The client quotes every integer `odds` field before parsing (`preserveIntegerFields`), so a
    // leg's price normally arrives as the string "18310", not the number 18310. Reading only
    // numbers dropped the whole list and every ticket fell back to "Selection details unavailable".
    const odds = coerceScaledOdds(typeof leg.odds === "string" && leg.odds.trim() !== "" ? Number(leg.odds) : leg.odds);
    const selection = typeof leg.selection === "string" ? leg.selection.trim() : "";
    if (leg.matchId == null || odds === null || !selection) return undefined;
    legs.push({
      matchId: String(leg.matchId),
      match: typeof leg.match === "string" && leg.match.trim() ? leg.match : `Match #${leg.matchId}`,
      selection,
      odds,
      // Optional per leg: an engine without #105 sends no result, which is not a malformed
      // pick, so it never drops the list the way a missing price does.
      ...(legResultFromWire(leg) ? { result: legResultFromWire(leg) } : {}),
      ...(parseTicketMatchStatus(leg.matchStatus, leg) ? { matchStatus: parseTicketMatchStatus(leg.matchStatus, leg) } : {}),
    });
  }
  return legs;
}

interface ParlayTicket {
  ticketId: string;
  match: string;
  legs: number;
  odds: ScaledOdds;
  matchIds: string[];
  legDetails?: ProfileParlayLegDetail[];
}

interface KnownMatch {
  id: string;
  homeTeam: string;
  awayTeam: string;
}

/**
 * The legs a parlay's details view shows. Uses the recorded picks when the engine has
 * them; otherwise (a parlay older than #81) each leg is labelled "Selection details
 * unavailable" and priced at the geometric mean of the ticket — not a real quote, which
 * is why the pick is labelled unavailable.
 */
export function parlayDetailLegs(bet: ParlayTicket, matches: readonly KnownMatch[]): ParlayLeg[] {
  if (bet.legDetails && bet.legDetails.length > 0) {
    return bet.legDetails.map((leg, index) => ({
      id: `${bet.ticketId}-${leg.matchId}-${index}`,
      matchId: leg.matchId,
      matchLabel: leg.match,
      selection: leg.selection,
      odds: leg.odds,
      ...(leg.result ? { result: leg.result } : {}),
      ...(leg.matchStatus ? { matchStatus: leg.matchStatus } : {}),
    }));
  }

  const legCount = Math.max(bet.legs, bet.matchIds.length, 1);
  const legOdds = bet.odds > 0 ? decimalToScaledOdds(Math.pow(bet.odds / 1000, 1 / legCount)) : 0;
  const legIds = bet.matchIds.length > 0
    ? bet.matchIds
    : Array.from({ length: legCount }, (_, index) => `${bet.ticketId}-${index + 1}`);

  return legIds.map((matchId, index) => {
    const match = matches.find((candidate) => candidate.id === matchId);
    return {
      id: `${bet.ticketId}-${matchId}-${index}`,
      matchId,
      matchLabel: match
        ? `${match.homeTeam} vs ${match.awayTeam}`
        : index === 0 && bet.match
          ? bet.match
          : `Leg ${index + 1}`,
      selection: "Selection details unavailable",
      odds: legOdds,
    };
  });
}

/**
 * The ticket's combined price at the precision it was signed at.
 *
 * `GET /profile/bets` returns the combined `odds` already rounded to 2dp (8.598 arrives as
 * 8.60) while the payout it returns uses the exact 3dp figure (V3.2 §2.4: the product is
 * rounded down once, at 3dp). Showing the rounded number put "8.60" on Profile next to
 * "8.59x" on the ticket screen for the same bet. The legs' own prices are exact, so the
 * product of those is the signed figure — used only when it agrees with the API within
 * rounding, so a ticket that was repriced or an unexpected payload falls back to the API.
 */
export function signedParlayOdds(apiOdds: number, legs: readonly { odds: number }[] | undefined): number {
  if (!legs || legs.length < 2) return apiOdds;
  const product = legs.reduce<bigint>((acc, leg) => acc * BigInt(Math.trunc(leg.odds)), 1n);
  const exact = Number(product / 1000n ** BigInt(legs.length - 1));
  return Number.isFinite(exact) && Math.abs(exact - apiOdds) <= 10 ? exact : apiOdds;
}
