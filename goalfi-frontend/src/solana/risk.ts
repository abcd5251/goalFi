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
