/**
 * TypeScript mirror of the on-chain risk math (`solana/programs/goalfi_vault/src/math.rs`).
 * The program is authoritative; this exists so the UI can preview a bet's effect on the
 * 39-state matrix, the red line and the exit fee before the wallet is asked to sign.
 */

export const STATES = 39;
export const USDC = 1_000_000;
export const BPS = 10_000;

export const MARKET_1X2 = 0;
export const MARKET_OVER_UNDER = 1;
export const MARKET_HANDICAP = 2;

export function stateIndex(home: number, away: number): number {
  if (home <= 5 && away <= 5) return home * 6 + away;
  if (home > away) return 36;
  if (away > home) return 37;
  return 38;
}

export function stateLabel(s: number): string {
  if (s < 36) return `${Math.floor(s / 6)}-${s % 6}`;
  return ["Other H", "Other A", "Other D"][s - 36];
}

export function betWins(marketType: number, selection: number, line: number, home: number, away: number): boolean {
  const h = home * 1000;
  const a = away * 1000;
  if (marketType === MARKET_1X2) {
    if (selection === 0) return home > away;
    if (selection === 1) return home === away;
    return away > home;
  }
  if (marketType === MARKET_OVER_UNDER) return selection === 0 ? h + a > line : h + a < line;
  if (marketType === MARKET_HANDICAP) {
    const homeLine = selection === 0 ? line : -line;
    const covers = h + homeLine > a;
    return selection === 0 ? covers : !covers;
  }
  return false;
}

export function winMask(marketType: number, selection: number, line: number): boolean[] {
  const mask = new Array<boolean>(STATES).fill(false);
  for (let s = 0; s < 36; s++) mask[s] = betWins(marketType, selection, line, Math.floor(s / 6), s % 6);
  for (let h = 0; h <= 24; h++) {
    for (let a = 0; a <= 24; a++) {
      if (h <= 5 && a <= 5) continue;
      const s = stateIndex(h, a);
      if (!mask[s] && betWins(marketType, selection, line, h, a)) mask[s] = true;
    }
  }
  return mask;
}

/** Apply a position to a copy of the matrix (house P&L per state, base units). */
export function applyToMatrix(matrix: bigint[], mask: boolean[], stake: bigint, liability: bigint): bigint[] {
  return matrix.map((cell, s) => (mask[s] ? cell - liability : cell + stake));
}

export function maxLoss(matrix: bigint[]): bigint {
  const worst = matrix.reduce((m, v) => (v < m ? v : m), 0n);
  return worst < 0n ? -worst : 0n;
}

export function alphaBps(tvl: bigint): bigint {
  const twoM = 2_000_000n * 1_000_000n;
  const tenM = 10_000_000n * 1_000_000n;
  if (tvl < twoM) return 2000n;
  if (tvl <= tenM) return 2000n - (1000n * (tvl - twoM)) / (tenM - twoM);
  return 500n;
}

const LAMBDA: [number, number][] = [
  [86_400, 10_000],
  [43_200, 9_500],
  [14_400, 9_000],
  [7_200, 8_500],
  [3_600, 7_500],
  [1_800, 7_200],
  [0, 7_000],
];

export function lambdaBps(secsToKickoff: number): bigint {
  if (secsToKickoff >= LAMBDA[0][0]) return BigInt(LAMBDA[0][1]);
  if (secsToKickoff <= 0) return 7000n;
  for (let i = 0; i < LAMBDA.length - 1; i++) {
    const [tHi, vHi] = LAMBDA[i];
    const [tLo, vLo] = LAMBDA[i + 1];
    if (secsToKickoff <= tHi && secsToKickoff >= tLo) {
      return BigInt(vLo + Math.floor(((vHi - vLo) * (secsToKickoff - tLo)) / (tHi - tLo)));
    }
  }
  return 7000n;
}

export function redLine(tvl: bigint, secsToKickoff: number): bigint {
  return (tvl * alphaBps(tvl) * lambdaBps(secsToKickoff)) / 100_000_000n;
}

export function exitFeeBps(locked: bigint, equity: bigint): number {
  if (equity === 0n) return 1500;
  let util = Number((locked * 10_000n) / equity);
  if (util > 10_000) util = 10_000;
  return util <= 5000 ? 100 + Math.floor((300 * util) / 5000) : 400 + Math.floor((1100 * (util - 5000)) / 5000);
}

export type ProtectionTierKey = "maximum" | "standard" | "reduced" | "shared";

export function reserveTier(reserve: bigint, tvl: bigint): { tier: ProtectionTierKey; capBps: number; healthPct: number } {
  const health = tvl === 0n ? 0 : Number((reserve * 10_000n) / tvl) / 100;
  if (health > 20) return { tier: "maximum", capBps: 300, healthPct: health };
  if (health >= 10) return { tier: "standard", capBps: 150, healthPct: health };
  if (health >= 5) return { tier: "reduced", capBps: 50, healthPct: health };
  return { tier: "shared", capBps: 0, healthPct: health };
}

export function combinedOdds(odds: number[]): number {
  let acc = 1000n;
  for (const o of odds) acc = (acc * BigInt(o)) / 1000n;
  return Number(acc);
}

// ───────────────────────── settlement simulation ─────────────────────────

/** Share of LP equity that absorbs a loss first (`LP_FIRST_LOSS_BPS` in math.rs). */
export const LP_FIRST_LOSS_BPS = 300n;

/** Reserve cap in bps of TVL by water level (`reserve_cap_bps` in math.rs, integer maths). */
export function reserveCapBps(reserve: bigint, tvl: bigint): bigint {
  if (tvl === 0n) return 0n;
  const health = (reserve * 10_000n) / tvl;
  if (health > 2_000n) return 300n;
  if (health >= 1_000n) return 150n;
  if (health >= 500n) return 50n;
  return 0n;
}

export interface Waterfall {
  lpFirst: bigint;
  reserveCover: bigint;
  /** Left over after the reserve: falls back on LPs pro rata. */
  shortfall: bigint;
}

const minB = (a: bigint, b: bigint) => (a < b ? a : b);

/** Mirror of `loss_waterfall` in math.rs. `loss` is positive base units. */
export function lossWaterfall(loss: bigint, lpEquity: bigint, reserve: bigint, tvl: bigint): Waterfall {
  const lpFirst = minB(loss, (lpEquity * LP_FIRST_LOSS_BPS) / 10_000n);
  const rest = loss - lpFirst;
  const cap = (tvl * reserveCapBps(reserve, tvl)) / 10_000n;
  const reserveCover = minB(minB(rest, cap), reserve);
  return { lpFirst, reserveCover, shortfall: rest - reserveCover };
}

export interface SettlementSim {
  /** House P&L for the simulated result (base units, signed). */
  pnl: bigint;
  /** Profit only: share retained in the Platform Reserve (`reserve_share_bps`). */
  toReserve: bigint;
  /** Profit only: remainder accruing to LP equity. */
  toLps: bigint;
  /** Loss only: split of |pnl| across the waterfall. */
  waterfall: Waterfall | null;
  /** Total LP equity change = profit share, or -(lpFirst + shortfall). */
  lpDelta: bigint;
}

/** What `Vault::book_settlement` does to the vault if the market settles with house P&L `pnl`. */
export function simulateSettlement(
  pnl: bigint,
  vault: { lpEquity: bigint; reserve: bigint; tvl: bigint; reserveShareBps: bigint },
): SettlementSim {
  if (pnl > 0n) {
    const toReserve = (pnl * vault.reserveShareBps) / 10_000n;
    return { pnl, toReserve, toLps: pnl - toReserve, waterfall: null, lpDelta: pnl - toReserve };
  }
  if (pnl < 0n) {
    const w = lossWaterfall(-pnl, vault.lpEquity, vault.reserve, vault.tvl);
    return { pnl, toReserve: 0n, toLps: 0n, waterfall: w, lpDelta: -(w.lpFirst + w.shortfall) };
  }
  return { pnl, toReserve: 0n, toLps: 0n, waterfall: null, lpDelta: 0n };
}

// ───────────────────────── capital efficiency ─────────────────────────

export interface CapitalEfficiency {
  /** Σ over open bets of (payout − stake): what the house would owe if every bet won. */
  gross: bigint;
  /** Σ per-market max_loss: what must actually be locked once opposing flow nets out. */
  netted: bigint;
  /** Capital freed by netting, in percent of gross (0 when there is no exposure). */
  freedPct: number;
}

export function capitalEfficiency(
  bets: readonly { stake: bigint; payout: bigint }[],
  maxLosses: readonly bigint[],
): CapitalEfficiency {
  const gross = bets.reduce((a, b) => a + (b.payout > b.stake ? b.payout - b.stake : 0n), 0n);
  const netted = maxLosses.reduce((a, b) => a + b, 0n);
  const freed = gross > netted ? gross - netted : 0n;
  const freedPct = gross === 0n ? 0 : Number((freed * 10_000n) / gross) / 100;
  return { gross, netted, freedPct };
}

// ───────────────────────── bet acceptance (mirrors place_bet / place_parlay) ─────────────────────────

/** Program constants (lib.rs:28-34). */
export const MAX_LEGS = 5;
export const CLOSE_BEFORE_KICKOFF = 60;
export const MIN_STAKE = 10_000n; // 0.01 USDC
export const MAX_PARLAY_ODDS = 1_000_000n; // 1000x
export const PARLAY_CAP_BPS = 500n; // 5% of TVL
export const PARLAY_CAP_ABS = 50_000n * 1_000_000n;

/** `payout_for`: floor(stake x odds / 1000). */
export function payoutFor(stake: bigint, odds: bigint): bigint {
  return (stake * odds) / 1000n;
}

/**
 * The line the program expects. A handicap AWAY pick carries the line from the picked side
 * (the negated home line, as the keeper posts it); the UI's `lineValue` is home-referenced for
 * both sides. Everything else is unchanged.
 */
export function programLine(marketType: number, selection: number, homeReferencedLine: number): number {
  return marketType === MARKET_HANDICAP && selection === 1 && homeReferencedLine !== 0 ? -homeReferencedLine : homeReferencedLine;
}

/** `parlay_slices`: per-leg (stake slice, liability slice) of a parlay ticket. Odds are x1000. */
export function parlaySlices(stake: bigint, payout: bigint, odds: bigint[]): { stake: bigint; liability: bigint }[] {
  const liability = payout > stake ? payout - stake : 0n;
  const wSum = odds.reduce((acc, o) => acc + (o - 1000n), 0n);
  const v = odds.map((o) => 1_000_000_000n - (1_000_000_000n * 1000n) / o);
  const vSum = v.reduce((acc, x) => acc + x, 0n);
  return odds.map((o, i) => ({
    stake: vSum === 0n ? 0n : (stake * v[i]) / vSum,
    liability: wSum === 0n ? 0n : (liability * (o - 1000n)) / wSum,
  }));
}

/** `place_parlay` payout cap: min(5% of TVL, 50k USDC). */
export function parlayCap(tvl: bigint): bigint {
  const c = (tvl * PARLAY_CAP_BPS) / 10_000n;
  return c < PARLAY_CAP_ABS ? c : PARLAY_CAP_ABS;
}

/** Anchor error codes the acceptance check can raise (GoalFiError, 6000-based). */
export const ERR = {
  AmountTooSmall: 6001,
  InsufficientFreeLiquidity: 6003,
  MarketClosed: 6008,
  InvalidOdds: 6013,
  RedLineExceeded: 6014,
  InvalidLegCount: 6015,
  SameMatch: 6016,
  PayoutCapped: 6018,
} as const;

export type RiskVerdictKind =
  /** new worst case < old: always accepted */
  | "reduces"
  /** new worst case == old: always accepted */
  | "neutral"
  /** raises the worst case but stays under the red line and inside TVL */
  | "within"
  /** refused on-chain */
  | "refused";

export interface LegRisk {
  matrixBefore: bigint[];
  matrixAfter: bigint[];
  mask: boolean[];
  stakeIn: bigint;
  liability: bigint;
  oldLoss: bigint;
  newLoss: bigint;
  limit: bigint;
  /** newLoss / limit, in percent (0 when limit is 0 and newLoss is 0; Infinity-safe cap 999) */
  usedPct: number;
  accepted: boolean;
  /** Program error this leg raises, if refused. */
  error: number | null;
  /** Netting rebate on the profit part (effective bps) and its size in base units (singles only). */
  rebateBps: bigint;
  rebate: bigint;
}

export interface RiskDecision {
  accepted: boolean;
  kind: RiskVerdictKind;
  error: number | null;
  /** Final payout the program books (includes the netting rebate for singles). */
  payout: bigint;
  /** Payout at the quoted odds, before the rebate. */
  basePayout: bigint;
  rebateBps: bigint;
  legs: LegRisk[];
}

export interface LegInput {
  marketType: number;
  selection: number;
  /** program line (see `programLine`) */
  line: number;
  /** odds x1000 on the leg's price board */
  odds: bigint;
  matrix: bigint[];
  /** Market.max_loss as stored on-chain (defaults to max_loss(matrix)) */
  oldLoss?: bigint;
  secsToKickoff: number;
}

/** `check_risk` (lib.rs:588): risk-reducing bets are always accepted. */
export function checkRisk(oldLoss: bigint, newLoss: bigint, limit: bigint, locked: bigint, tvl: bigint): number | null {
  if (newLoss > oldLoss) {
    if (newLoss > limit) return ERR.RedLineExceeded;
    const lockedAfter = (locked > oldLoss ? locked - oldLoss : 0n) + newLoss;
    if (lockedAfter > tvl) return ERR.InsufficientFreeLiquidity;
  }
  return null;
}

// ── netting rebate (math.rs: MAX_REBATE_BPS, REBATE_SLOPE_BPS, rebate_headroom, netting_rebate) ──

/** Largest rebate on the profit part of a payout: +1.50%. */
export const MAX_REBATE_BPS = 150n;
/** bps of rebate per 1.0x of the red line freed (300 => freeing half the red line earns the max). */
export const REBATE_SLOPE_BPS = 300n;

/** `rebate_headroom`: extra liability the winning cells can absorb before max_loss would exceed `oldLoss`. */
export function rebateHeadroom(matrix: bigint[], mask: boolean[], oldLoss: bigint): bigint {
  let room: bigint | null = null;
  matrix.forEach((cell, s) => {
    if (mask[s]) {
      const r = cell + oldLoss;
      room = room === null || r < room ? r : room;
    }
  });
  return room === null || room < 0n ? 0n : room;
}

/** `netting_rebate`: [effective bps, extra payout]. Zero unless the bet strictly reduces max_loss. Floors. */
export function nettingRebate(profit: bigint, oldLoss: bigint, newLoss: bigint, limit: bigint, headroom: bigint): [bigint, bigint] {
  if (newLoss >= oldLoss || limit === 0n || profit === 0n) return [0n, 0n];
  let nominal = ((oldLoss - newLoss) * REBATE_SLOPE_BPS) / limit;
  if (nominal > MAX_REBATE_BPS) nominal = MAX_REBATE_BPS;
  let extra = (profit * nominal) / 10_000n;
  if (extra > headroom) extra = headroom;
  return [(extra * 10_000n) / profit, extra];
}

function bookLeg(leg: LegInput, stakeIn: bigint, liability: bigint, tvl: bigint, locked: bigint, withRebate = false): LegRisk {
  const mask = winMask(leg.marketType, leg.selection, leg.line);
  const oldLoss = leg.oldLoss ?? maxLoss(leg.matrix);
  let matrixAfter = applyToMatrix(leg.matrix, mask, stakeIn, liability);
  let newLoss = maxLoss(matrixAfter);
  const limit = redLine(tvl, Math.floor(leg.secsToKickoff));
  let rebateBps = 0n;
  let rebate = 0n;
  if (withRebate) {
    [rebateBps, rebate] = nettingRebate(liability, oldLoss, newLoss, limit, rebateHeadroom(matrixAfter, mask, oldLoss));
    if (rebate > 0n) {
      liability += rebate;
      matrixAfter = applyToMatrix(leg.matrix, mask, stakeIn, liability);
      newLoss = maxLoss(matrixAfter);
    }
  }
  const error = checkRisk(oldLoss, newLoss, limit, locked, tvl);
  const usedPct = limit === 0n ? (newLoss === 0n ? 0 : 999) : Math.min(999, Number((newLoss * 10_000n) / limit) / 100);
  return { matrixBefore: leg.matrix, matrixAfter, mask, stakeIn, liability, oldLoss, newLoss, limit, usedPct, accepted: error === null, error, rebateBps, rebate };
}

function kindOf(accepted: boolean, legs: LegRisk[]): RiskVerdictKind {
  if (!accepted) return "refused";
  if (legs.some((l) => l.newLoss > l.oldLoss)) return "within";
  return legs.some((l) => l.newLoss < l.oldLoss) ? "reduces" : "neutral";
}

/**
 * Would `place_bet` accept this single bet? Mirrors lib.rs:280-310. `tvl` is the pre-bet
 * LP equity + reserve (VaultState.tvl), `locked` is Vault.locked.
 */
export function wouldAccept(p: { leg: LegInput; stake: bigint; tvl: bigint; locked: bigint }): RiskDecision {
  const { leg, stake } = p;
  const basePayout = payoutFor(stake, leg.odds);
  const guard = stake < MIN_STAKE ? ERR.AmountTooSmall : leg.odds <= 1000n ? ERR.InvalidOdds : null;
  const risk = bookLeg(leg, stake, basePayout > stake ? basePayout - stake : 0n, p.tvl, p.locked, true);
  const error = guard ?? risk.error;
  return {
    accepted: error === null,
    kind: kindOf(error === null, [risk]),
    error,
    payout: basePayout + risk.rebate,
    basePayout,
    rebateBps: risk.rebateBps,
    legs: [risk],
  };
}

/**
 * Would `place_parlay` accept this ticket? Mirrors `place_parlay`: combined odds, payout truncated at the cap,
 * then each leg's slice is booked in order with `locked` carried forward.
 */
export function wouldAcceptParlay(p: { legs: LegInput[]; stake: bigint; tvl: bigint; locked: bigint }): RiskDecision {
  const { legs, stake } = p;
  const odds = legs.map((l) => l.odds);
  const combined = combinedOddsBig(odds);
  // Over the cap the payout is truncated to it (as in the original risk engine); a stake at or above
  // the cap is refused.
  const cap = parlayCap(p.tvl);
  const fullPayout = payoutFor(stake, combined);
  const payout = fullPayout < cap ? fullPayout : cap;
  let guard: number | null = null;
  if (legs.length < 2 || legs.length > MAX_LEGS) guard = ERR.InvalidLegCount;
  else if (stake < MIN_STAKE) guard = ERR.AmountTooSmall;
  else if (odds.some((o) => o <= 1000n) || combined > MAX_PARLAY_ODDS) guard = ERR.InvalidOdds;
  else if (payout <= stake) guard = ERR.PayoutCapped;

  const slices = guard === null || guard === ERR.PayoutCapped ? parlaySlices(stake, payout, odds) : odds.map(() => ({ stake: 0n, liability: 0n }));
  let locked = p.locked;
  const out: LegRisk[] = [];
  let riskError: number | null = null;
  legs.forEach((leg, i) => {
    const r = bookLeg(leg, slices[i].stake, slices[i].liability, p.tvl, locked);
    // On-chain the first failing leg aborts the transaction; later legs are shown informatively.
    if (r.error !== null && riskError === null) riskError = r.error;
    locked = (locked > r.oldLoss ? locked - r.oldLoss : 0n) + r.newLoss;
    out.push(r);
  });
  const error = guard ?? riskError;
  return { accepted: error === null, kind: kindOf(error === null, out), error, payout, basePayout: payout, rebateBps: 0n, legs: out };
}

/** `combined_odds` over bigint odds. */
export function combinedOddsBig(odds: bigint[]): bigint {
  let acc = 1000n;
  for (const o of odds) acc = (acc * o) / 1000n;
  return acc;
}

/**
 * Largest stake <= `stake` the program would accept (0n if even the minimum is refused).
 * Acceptance is monotone in the stake (the post-bet loss is convex in the stake and the
 * accept set is a sub-level set that contains the origin), so a binary search is exact.
 */
export function maxAcceptedStake(decide: (stake: bigint) => RiskDecision, stake: bigint): bigint {
  if (decide(stake).accepted) return stake;
  if (!decide(MIN_STAKE).accepted) return 0n;
  let lo = MIN_STAKE; // accepted
  let hi = stake; // refused
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (decide(mid).accepted) lo = mid;
    else hi = mid;
  }
  return lo;
}
