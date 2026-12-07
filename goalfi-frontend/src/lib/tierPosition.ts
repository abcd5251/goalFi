import type { EsGoalPositionResponse, EsGoalTierAward, Line3StatusResponse } from "@/services/riskEngine";

/**
 * Reading a wallet's Tier 1 / Tier 2A standing out of `/esgoal/position` (Token doc §9.1.2–9.1.4).
 *
 * The whole difficulty here is what we are NOT allowed to say. U2 asks for eligible / earned /
 * cap-exhausted / program-dormant states "while avoiding promises when the reward pool may
 * already be exhausted", and three separate facts make a promise unsafe:
 *
 *  1. **The amount is knowable, but only from the engine.** Every threshold, rate and cap
 *     behind Tiers 1 and 2A is env-tunable, and §VII flags all of them as uncalibrated
 *     starting points — so they are read from `/esgoal/params` (see `tierParams.ts`) and never
 *     hard-coded. A local copy of "deposit $100, earn 1%" would start disagreeing with what
 *     the batch pays the moment those values are tuned.
 *  2. **The award happens at the weekly batch, not at the deposit.** It is granted only if the
 *     qualifying position is still in place when the batch runs, so a deposit-and-withdraw
 *     inside one week earns nothing. Any copy shown at deposit time has to carry that
 *     condition or it is misleading by omission.
 *  3. **The pool can be empty.** `awardOneTime` silently returns zero once a tier's hard cap is
 *     consumed — no error, no partial award, the wallet just gets Tier 3 only.
 *
 * So `available` means "this tier still has pool room and this wallet has not been awarded it".
 * This module deliberately carries no amount of its own — it decides the STATE, and
 * `tierParams.ts` supplies the figures for it. The condition travels with them either way,
 * because the batch rule is what decides whether an award arrives at all.
 */

export type TierState =
  /** The batch has granted this award — the only state carrying a real amount. */
  | "earned"
  /** Pool has room and this wallet has not been awarded it. NOT a promise of an amount. */
  | "available"
  /** The tier's hard cap is consumed. §VI forbids cross-tier borrowing, so it will not refill. */
  | "pool-empty"
  /** Pool state unreadable — we say nothing rather than guess in either direction. */
  | "unknown";

export interface TierView {
  key: "tier1" | "tier2";
  /** Figma/product label for the tier. */
  label: string;
  /** What qualifies for it, stated as a rule and never as a threshold figure. */
  qualifier: string;
  state: TierState;
  /** Only ever set when `state === "earned"`. */
  award: EsGoalTierAward | null;
}

export interface TierPositionView {
  tiers: TierView[];
  /**
   * Whether the daily accrual has ever run. `networkWeightAsOf` is the last accrual timestamp,
   * so `null` means the programme has produced nothing — which is the live testnet state until
   * SUBLEDGER_A_START_UNIX and the distributor are set. `nextBatchAt` cannot stand in for this:
   * it is computed from the clock and names a Tuesday regardless.
   */
  producing: boolean;
  /** Share of the Tier 3 network weight, or null before any accrual has cached one. */
  sharePercent: number | null;
  /** Accrued but unpublished — never presentable as a claimable balance. */
  pendingTokens: number;
  /** Only meaningful while `producing`; null otherwise, so no payout date is implied. */
  nextBatchAt: number | null;
  /** True when this wallet has no Tier 3 weight at all, i.e. nothing is accruing for them. */
  noWeight: boolean;
}

/** A tier is exhausted only when the engine says so — an unreadable pool is not "empty". */
function poolState(remainingTokens: number | undefined): "room" | "pool-empty" | "unknown" {
  if (typeof remainingTokens !== "number" || !Number.isFinite(remainingTokens)) return "unknown";
  return remainingTokens > 0 ? "room" : "pool-empty";
}

function tierState(award: EsGoalTierAward | null, remainingTokens: number | undefined): TierState {
  // An award already granted stands regardless of what the pool has left — it was paid out of
  // the pool, so an exhausted cap must not retroactively erase someone's record.
  if (award && BigInt(award.amountWei || "0") > 0n) return "earned";
  const pool = poolState(remainingTokens);
  if (pool === "pool-empty") return "pool-empty";
  if (pool === "unknown") return "unknown";
  return "available";
}

export function tierPositionView(
  position: EsGoalPositionResponse,
  status: Line3StatusResponse | null,
): TierPositionView {
  const tier3 = position.tier3;
  const producing = typeof tier3?.networkWeightAsOf === "number" && tier3.networkWeightAsOf > 0;

  return {
    tiers: [
      {
        key: "tier1",
        label: "Tier 1 · first deposit",
        qualifier: "Granted once, on a wallet's first LP deposit above the programme threshold.",
        state: tierState(position.tier1, status?.pools?.tier1?.remainingTokens),
        award: position.tier1 && BigInt(position.tier1.amountWei || "0") > 0n ? position.tier1 : null,
      },
      {
        key: "tier2",
        label: "Tier 2A · first lock",
        qualifier: "Granted once, on a wallet's first qualifying $GOAL lock.",
        state: tierState(position.tier2, status?.pools?.tier2?.remainingTokens),
        award: position.tier2 && BigInt(position.tier2.amountWei || "0") > 0n ? position.tier2 : null,
      },
    ],
    producing,
    sharePercent:
      typeof tier3?.sharePercent === "number" && Number.isFinite(tier3.sharePercent)
        ? tier3.sharePercent
        : null,
    pendingTokens: Number.isFinite(position.pending?.accruedTokens)
      ? position.pending.accruedTokens
      : 0,
    nextBatchAt: producing && Number.isFinite(position.nextBatchAt) ? position.nextBatchAt : null,
    noWeight: !(Number.isFinite(tier3?.weightUsd) && tier3.weightUsd > 0),
  };
}

/**
 * The sentence a tier gets. Written for an LP, and phrased so that no state implies an amount
 * the engine has not already granted.
 */
export function tierNote(tier: TierView): string {
  switch (tier.state) {
    case "earned":
      return tier.qualifier;
    case "available":
      // States the condition, not a figure — and states the anti-churn rule, because an LP who
      // deposits and withdraws inside the week would otherwise expect an award that never comes.
      return `${tier.qualifier} Awarded at the weekly batch, and only if the position is still in place when it runs.`;
    case "pool-empty":
      return "This tier's pool is fully distributed. New positions earn Tier 3 only.";
    case "unknown":
      return "Pool status unavailable, so eligibility cannot be confirmed right now.";
  }
}

/** Tuesday 03:00 UTC batches — the date is only ever shown when a batch has actually accrued. */
export function formatBatchTime(atUnix: number | null): string | null {
  if (atUnix === null || !Number.isFinite(atUnix)) return null;
  return new Date(atUnix * 1000).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Whether a withdrawal now could cost this wallet its Tier 1 first-deposit award.
 *
 * True only when all three hold: the wallet has LP principal in the programme (it has
 * deposited), Tier 1 is still `available` to it (not granted, pool has room), and the programme
 * is producing — a dormant programme runs no batch, so there is nothing to lose. Deliberately a
 * boolean: the batch decides the amount, and the withdraw flow must not promise one.
 */
export function tier1AwaitingBatch(
  position: EsGoalPositionResponse | null | undefined,
  status: Line3StatusResponse | null | undefined,
): boolean {
  if (!position) return false;
  const view = tierPositionView(position, status ?? null);
  const tier1 = view.tiers.find((tier) => tier.key === "tier1");
  const principal = position.tier3?.principalUsd;
  return (
    view.producing &&
    tier1?.state === "available" &&
    typeof principal === "number" &&
    Number.isFinite(principal) &&
    principal > 0
  );
}
