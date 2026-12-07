import { combineScaledOdds, type ScaledOdds } from "@/lib/odds";

/**
 * Per-leg result of a parlay — parlay spec §5 / §6 and the four leg states risk-engine
 * ADR-006 settles on (`parlay-outcome.ts`: won, lost, dropped, waiting).
 *
 * Served since risk-engine #105 as `legDetails[].status`, in exactly this vocabulary.
 * `parseParlayLegResult` still accepts the older aliases, so a ticket from an engine
 * without #105 reads `undefined` and renders as it did before.
 */
export type ParlayLegResult = "won" | "lost" | "void" | "pending";

const RESULT_ALIASES: Record<string, ParlayLegResult> = {
  won: "won",
  win: "won",
  lost: "lost",
  lose: "lost",
  loss: "lost",
  void: "void",
  voided: "void",
  dropped: "void",
  cancelled: "void",
  canceled: "void",
  postponed: "void",
  abandoned: "void",
  pending: "pending",
  waiting: "pending",
  open: "pending",
  active: "pending",
};

export function parseParlayLegResult(raw: unknown): ParlayLegResult | undefined {
  if (typeof raw !== "string") return undefined;
  return RESULT_ALIASES[raw.trim().toLowerCase()];
}

/** The per-leg result off one `legDetails[]` entry, whichever field name it arrives under. */
export function legResultFromWire(leg: Record<string, unknown>): ParlayLegResult | undefined {
  return parseParlayLegResult(leg.status ?? leg.result ?? leg.outcome);
}

export interface SettlementLeg {
  odds: ScaledOdds;
  result?: ParlayLegResult;
}

/**
 * - `pending` — no leg lost, some still to play (spec: Pending / Partially Complete).
 * - `won` — every leg played and won, nothing dropped.
 * - `repriced-won` — won after one or more legs were dropped and repriced (§5.2), however
 *   few legs remain: V3.2 §1.1 downgrades such a ticket and lets it continue; there is no
 *   force-settled state.
 * - `lost-early` — lost while other legs were still unplayed (§5.1).
 * - `lost` — lost, nothing left unplayed.
 * - `all-void` — every leg dropped. V3.2 §1.1 refunds the stake in full: the engine settles it
 *   automatically and `/profile/bets` then reports the ticket as `refunded` ("Settled - Refunded").
 * - `unknown` — no per-leg results; render the ticket as before.
 */
export type ParlaySettlementKind =
  | "pending"
  | "won"
  | "repriced-won"
  | "lost-early"
  | "lost"
  | "all-void"
  | "unknown";

export interface ParlaySettlementSummary {
  kind: ParlaySettlementKind;
  /** The odds the ticket was signed at, from every leg. */
  originalOdds: ScaledOdds;
  /** The odds over the legs still standing — equals `originalOdds` when nothing dropped. */
  repricedOdds: ScaledOdds;
  droppedLegIndexes: number[];
  /** Legs still counted toward the ticket (not dropped). */
  validLegCount: number;
}

/**
 * What a parlay's per-leg results add up to. The rules are the engine's (ADR-006) and
 * the spec's: any lost leg decides the ticket at once, dropped legs are removed and the
 * rest repriced, and a ticket left with few legs carries on and pays on what completes.
 */
export function summarizeParlaySettlement(legs: readonly SettlementLeg[]): ParlaySettlementSummary {
  const originalOdds = combineScaledOdds(legs.map((leg) => leg.odds));
  const droppedLegIndexes = legs.flatMap((leg, index) => (leg.result === "void" ? [index] : []));
  const standing = legs.filter((leg) => leg.result !== "void");
  const repricedOdds = droppedLegIndexes.length > 0 ? combineScaledOdds(standing.map((leg) => leg.odds)) : originalOdds;
  const base = { originalOdds, repricedOdds, droppedLegIndexes, validLegCount: standing.length };

  if (legs.length === 0 || legs.some((leg) => leg.result === undefined)) return { ...base, kind: "unknown" };

  if (standing.some((leg) => leg.result === "lost")) {
    return { ...base, kind: standing.some((leg) => leg.result === "pending") ? "lost-early" : "lost" };
  }
  if (standing.length === 0) return { ...base, kind: "all-void" };
  if (standing.some((leg) => leg.result === "pending")) return { ...base, kind: "pending" };
  if (droppedLegIndexes.length === 0) return { ...base, kind: "won" };
  return { ...base, kind: "repriced-won" };
}

export type SettledPayoutSource = "engine" | "repriced" | "slip";

/**
 * The payout to show for a won parlay, best source first — all of them the engine's own
 * figures, none computed here (V3.2 §2.4: the front end does not multiply or divide odds):
 * 1. `paid` — what settlement actually paid (`paidOut`), once the settlement is indexed;
 * 2. `repriced` — the engine's `repricedPayout` for a ticket with dropped legs;
 * 3. the slip payout — correct when nothing was dropped, too high when something was.
 */
export function settledParlayPayout(input: {
  potentialPayout: bigint;
  paid?: bigint;
  repriced?: bigint;
}): { amount: bigint; source: SettledPayoutSource } {
  if (input.paid !== undefined) return { amount: input.paid, source: "engine" };
  if (input.repriced !== undefined) return { amount: input.repriced, source: "repriced" };
  return { amount: input.potentialPayout, source: "slip" };
}

/**
 * The payout a parlay card and its detail screen show: what was paid on a win, what the
 * ticket can now pay while open with a void leg (`repricedPayout`), else the signed slip.
 * Lost and refunded tickets keep the slip — it is shown as what was at stake, not paid.
 */
export function parlayDisplayPayout(bet: {
  status: string;
  potentialPayout: bigint;
  paidPayout?: bigint;
  repricedPayout?: bigint;
}): bigint {
  if (bet.status === "won") {
    return settledParlayPayout({
      potentialPayout: bet.potentialPayout,
      paid: bet.paidPayout,
      repriced: bet.repricedPayout,
    }).amount;
  }
  if (bet.status !== "lost" && bet.status !== "refunded" && bet.repricedPayout !== undefined) {
    return bet.repricedPayout;
  }
  return bet.potentialPayout;
}

/** One line under the legs explaining how the ticket settled (spec §5), or null. */
export function parlaySettlementNote(summary: ParlaySettlementSummary): string | null {
  const dropped = summary.droppedLegIndexes.map((index) => `leg ${index + 1}`).join(", ");
  switch (summary.kind) {
    case "lost-early":
      return "One leg lost, so this ticket settled as lost without waiting for the rest, and its locked payout was released.";
    case "repriced-won":
      return `${capitalise(dropped)} ${summary.droppedLegIndexes.length === 1 ? "was" : "were"} cancelled and dropped, so the odds were repriced on the remaining ${summary.validLegCount === 1 ? "leg" : "legs"}.`;
    case "all-void":
      return "Every leg was cancelled, so your stake is refunded in full.";
    default:
      return null;
  }
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Display label for a leg result, spec §5 wording. */
export const PARLAY_LEG_RESULT_LABEL: Record<ParlayLegResult, string> = {
  won: "Won",
  lost: "Lost",
  void: "Cancelled",
  pending: "Pending",
};
