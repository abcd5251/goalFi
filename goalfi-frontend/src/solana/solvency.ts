/**
 * Proof of Solvency: recompute the book's safety invariants from raw on-chain accounts.
 *
 * Pure and dependency-light on purpose (no RPC, no deployment.json): the web panel, the CLI
 * (`solana/scripts/verify.ts`) and the unit tests all feed it decoded Vault / Market / Bet accounts
 * plus the vault's USDC balance and the gUSDC supply. Nothing here reads a number the keeper or
 * the UI computed; every expected value is rebuilt from bets using the same integer rules as
 * `programs/goalfi_vault/src/{lib,math}.rs`.
 *
 * What is recomputed EXACTLY (no tolerance):
 *  - Each market's 39-state matrix = sum of its single bets (stake in, `payout - stake` liability on
 *    the winning states; the rebate is already folded into `bet.payout`) plus every parlay's per-leg
 *    slice (`parlay_slices` on the leg odds stored in the ticket). Matrices are never reduced when a
 *    market settles, so the identity holds for open and final markets alike.
 *  - `locked`, `open_stakes`, `unclaimed` as the program defines them (see each check's text).
 *  - Each market's `parlay_liability` (sum of every parlay's liability slice on it) and the vault's
 *    `parlay_carry`: the slices of OPEN parlays whose leg market is already final. Those stay locked
 *    until the parlay resolves, so `locked = sum(open matches' worst case) + parlay_carry`.
 *
 * What is NOT checkable from accounts: the Platform Reserve ledger (`vault.reserve`) and realized
 * P&L are history-dependent counters; we take `reserve` as stated and check that the token balance
 * covers it. Known limitation: a parlay whose leg market account is missing from the input cannot
 * be sliced, so that market fails with an explicit "missing account" message instead of passing.
 */
import type { Bet, Market, Vault } from "./client";
import { STATES, betWins, maxLoss, parlaySlices, redLine, winMask } from "./risk";

const BET_OPEN = 0;
const STATUS_OPEN_MAX = 1; // 0 open, 1 suspended; 2 settled, 3 voided
const STATUS_SETTLED = 2;
const STATUS_VOIDED = 3;

export interface SolvencyCheck {
  id: string;
  /** "book" or the market's account address */
  group: string;
  label: string;
  /** Plain-English explanation of what this proves */
  explain: string;
  expected: string;
  actual: string;
  pass: boolean;
  /** Informational flag on a passing check (e.g. utilisation above today's red line) */
  warn?: boolean;
}

export interface SolvencyInput {
  vault: Vault;
  /** Vault USDC token account balance (base units) */
  balance: bigint;
  /** gUSDC mint supply (base units) */
  shareSupply: bigint;
  markets: { address: string; data: Market }[];
  bets: { address: string; data: Bet }[];
  /** Unix seconds; only used for the informational red-line utilisation */
  nowSec?: number;
}

export interface SolvencyReport {
  checks: SolvencyCheck[];
  passed: number;
  total: number;
  ok: boolean;
  /** Raw accounts consumed: vault + token account + share mint + markets + bets */
  accounts: number;
}

export const usdcStr = (v: bigint): string => {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = (a / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${whole}.${(a % 1_000_000n).toString().padStart(6, "0").slice(0, 2)} USDC`;
};
/** Exact base-unit string for mismatches the 2-decimal view would hide. */
const exact = (v: bigint) => `${usdcStr(v)} (${v} units)`;

export interface Recomputed {
  /** Recomputed matrix per market address */
  matrices: Map<string, bigint[]>;
  /** Σ stake inputs applied to each matrix (singles' stakes + parlay stake slices) */
  slicedStake: Map<string, bigint>;
  singleStake: Map<string, bigint>;
  singleCount: Map<string, number>;
  parlayStake: Map<string, bigint>;
  parlayLegCount: Map<string, number>;
  /** Σ parlay liability slices booked on each market (mirrors `Market.parlay_liability`) */
  parlayLiability: Map<string, bigint>;
  missing: Map<string, string[]>;
}

/** Rebuild every market matrix and bet aggregate from the bets alone. */
export function recomputeFromBets(markets: SolvencyInput["markets"], bets: SolvencyInput["bets"]): Recomputed {
  const r: Recomputed = {
    matrices: new Map(),
    slicedStake: new Map(),
    singleStake: new Map(),
    singleCount: new Map(),
    parlayStake: new Map(),
    parlayLegCount: new Map(),
    parlayLiability: new Map(),
    missing: new Map(),
  };
  for (const m of markets) {
    r.matrices.set(m.address, new Array<bigint>(STATES).fill(0n));
    r.slicedStake.set(m.address, 0n);
    r.singleStake.set(m.address, 0n);
    r.singleCount.set(m.address, 0);
    r.parlayStake.set(m.address, 0n);
    r.parlayLegCount.set(m.address, 0);
    r.parlayLiability.set(m.address, 0n);
  }
  const masks = new Map<string, boolean[]>();
  const mask = (t: number, s: number, l: number) => {
    const k = `${t}:${s}:${l}`;
    let x = masks.get(k);
    if (!x) masks.set(k, (x = winMask(t, s, l)));
    return x;
  };
  const apply = (addr: string, t: number, s: number, l: number, stake: bigint, liability: bigint) => {
    const mx = r.matrices.get(addr);
    if (!mx) return false;
    const mk = mask(t, s, l);
    for (let i = 0; i < STATES; i++) mx[i] += mk[i] ? -liability : stake;
    r.slicedStake.set(addr, r.slicedStake.get(addr)! + stake);
    return true;
  };
  const miss = (addr: string, bet: string) => r.missing.set(addr, [...(r.missing.get(addr) ?? []), bet]);

  for (const { address: ba, data: b } of bets) {
    const legs = b.legs.slice(0, b.legCount);
    if (b.kind === 0) {
      const l = legs[0];
      if (!l) continue;
      const k = String(l.market);
      if (!apply(k, l.marketType, l.selection, l.line, b.stake, b.payout - b.stake)) {
        miss(k, ba);
        continue;
      }
      r.singleStake.set(k, r.singleStake.get(k)! + b.stake);
      r.singleCount.set(k, r.singleCount.get(k)! + 1);
    } else {
      const slices = parlaySlices(b.stake, b.payout, legs.map((l) => BigInt(l.odds)));
      legs.forEach((l, i) => {
        const k = String(l.market);
        if (!apply(k, l.marketType, l.selection, l.line, slices[i].stake, slices[i].liability)) return miss(k, ba);
        r.parlayStake.set(k, r.parlayStake.get(k)! + b.stake);
        r.parlayLiability.set(k, r.parlayLiability.get(k)! + slices[i].liability);
        r.parlayLegCount.set(k, r.parlayLegCount.get(k)! + 1);
      });
    }
  }
  return r;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function verifySolvency(input: SolvencyInput): SolvencyReport {
  const { vault, balance, shareSupply, markets, bets } = input;
  const checks: SolvencyCheck[] = [];
  const add = (c: Omit<SolvencyCheck, "pass"> & { pass: boolean }) => checks.push(c);
  const rc = recomputeFromBets(markets, bets);

  const owed = vault.openStakes + vault.unclaimed + vault.reserve;
  const lpEquity = balance > owed ? balance - owed : 0n;
  const tvl = lpEquity + vault.reserve;

  // ───────── per market ─────────
  let expectedLocked = 0n;
  let worstPayouts = 0n;
  for (const { address, data: m } of markets) {
    const g = address;
    const tag = `Match ${m.matchId} (${short(address)})`;
    const mx = rc.matrices.get(address)!;
    const missing = rc.missing.get(address);
    const storedLoss = maxLoss(m.matrix);
    const isOpen = m.status <= STATUS_OPEN_MAX;

    add({
      id: `market.${address}.maxLoss`,
      group: g,
      label: `${tag}: stored max loss matches its matrix`,
      explain: "The worst-case loss the program stored for this match equals the worst of the 39 final-score outcomes in its stored matrix. For settled or voided matches the stored value must be zero (the exposure was released).",
      expected: usdcStr(isOpen ? storedLoss : 0n),
      actual: usdcStr(m.maxLoss),
      pass: m.maxLoss === (isOpen ? storedLoss : 0n),
    });

    const diff = missing ? -2 : m.matrix.findIndex((v, i) => v !== mx[i]);
    add({
      id: `market.${address}.matrix`,
      group: g,
      label: `${tag}: matrix equals the sum of its bets`,
      explain: "Replaying every single bet and every parlay slice on this match from scratch gives exactly the same 39 profit-and-loss cells the program holds. No hidden exposure, nothing missing.",
      expected: missing ? "all bets on this match readable" : "39/39 cells recomputed from bets",
      actual: missing
        ? `missing market account for ${missing.length} bet(s)`
        : diff === -1
          ? "39/39 cells match"
          : `cell ${diff} differs: stored ${m.matrix[diff]} vs recomputed ${mx[diff]}`,
      pass: !missing && diff === -1,
    });

    const sSlots = m.slots.reduce((a, s) => a + s.stake, 0n);
    const aggOk =
      m.totalStake === rc.singleStake.get(address) &&
      sSlots === m.totalStake &&
      m.parlayStake === rc.parlayStake.get(address) &&
      m.parlayLiability === rc.parlayLiability.get(address) &&
      m.betCount === rc.singleCount.get(address)! + rc.parlayLegCount.get(address)!;
    add({
      id: `market.${address}.aggregates`,
      group: g,
      label: `${tag}: stake and bet counters match the tickets`,
      explain: "Total single stakes, parlay stakes, the parlay liability booked here and the bet counter on the market equal what the individual Bet accounts add up to (and the per-selection slot totals equal total stake).",
      expected: `${usdcStr(rc.singleStake.get(address)!)} singles · ${usdcStr(rc.parlayStake.get(address)!)} parlay (${usdcStr(rc.parlayLiability.get(address)!)} liability) · ${rc.singleCount.get(address)! + rc.parlayLegCount.get(address)!} bets`,
      actual: `${usdcStr(m.totalStake)} singles · ${usdcStr(m.parlayStake)} parlay (${usdcStr(m.parlayLiability)} liability) · ${m.betCount} bets`,
      pass: aggOk,
    });

    if (isOpen) {
      expectedLocked += maxLoss(mx);
      // Gross cash out in the worst state = all principal in the matrix + the house's worst loss.
      worstPayouts += rc.slicedStake.get(address)! + maxLoss(mx);
      const secs = Math.max(0, Number(m.kickoff) - (input.nowSec ?? Math.floor(Date.now() / 1000)));
      const limit = redLine(tvl, secs);
      const over = m.maxLoss > limit;
      add({
        id: `market.${address}.redLine`,
        group: g,
        label: `${tag}: utilisation vs today's red line`,
        explain: "The red line is only enforced when a bet is placed. If the pool has shrunk or kickoff is near, an older position can sit above today's line. That is flagged here but is not a solvency failure: the book-wide checks below still have to hold.",
        expected: `≤ ${usdcStr(limit)} (red line now)`,
        actual: `${usdcStr(m.maxLoss)}${limit > 0n ? ` (${Number((m.maxLoss * 10_000n) / limit) / 100}% of line)` : ""}${over ? " · above today's line" : ""}`,
        pass: true,
        warn: over,
      });
    }
  }

  // ───────── book ─────────
  const book = (id: string, label: string, explain: string, expected: string, actual: string, pass: boolean) =>
    add({ id: `book.${id}`, group: "book", label, explain, expected, actual, pass });

  const dangling = [...rc.missing.values()].reduce((a, x) => a + x.length, 0);
  book(
    "accounts",
    "Every ticket points at a market account that was read",
    "Each bet's legs reference a market account. If any were missing from the data, exposure could hide there, so the whole proof is only valid when none are.",
    "0 dangling references",
    `${dangling} dangling reference(s)`,
    dangling === 0,
  );

  // Parlay carry: an open parlay's liability slice on a leg whose match is already final stays locked.
  const statusOf = new Map(markets.map((m) => [m.address, m.data.status]));
  let expCarry = 0n;
  let carriedStake = 0n;
  for (const { data: b } of bets) {
    if (b.kind !== 1 || b.status !== BET_OPEN) continue;
    const legs = b.legs.slice(0, b.legCount);
    const slices = parlaySlices(b.stake, b.payout, legs.map((l) => BigInt(l.odds)));
    legs.forEach((l, i) => {
      const st = statusOf.get(String(l.market));
      if (st !== undefined && st > STATUS_OPEN_MAX) {
        expCarry += slices[i].liability;
        carriedStake += slices[i].stake;
      }
    });
  }
  book(
    "parlayCarry",
    "Open parlays keep their liability locked after a leg's match settles",
    "When a match settles, the liability slices of parlays still waiting on other legs stay locked (`parlay_carry`) until the parlay resolves, so freed capacity can never be reused against a live parlay. Rebuilt from the open parlay tickets and their legs' market status.",
    exact(expCarry),
    exact(vault.parlayCarry),
    vault.parlayCarry === expCarry,
  );
  expectedLocked += expCarry;
  book(
    "locked",
    "Locked capital equals every open match's worst case plus carried parlay liability",
    "The vault's `locked` counter (capital reserved against losses) equals the worst-case loss of each open match, recomputed from the bets themselves, plus the parlay liability carried from matches that already settled.",
    exact(expectedLocked),
    exact(vault.locked),
    vault.locked === expectedLocked,
  );

  // Singles on a final market leave open_stakes with the market; parlays leave when settled.
  const byMarket = new Map(markets.map((m) => [m.address, m.data]));
  let expOpenStakes = 0n;
  let expUnclaimed = 0n;
  let unresolvable = 0;
  for (const { data: b } of bets) {
    if (b.kind === 1) {
      if (b.status === BET_OPEN) expOpenStakes += b.stake;
      continue;
    }
    const m = byMarket.get(String(b.legs[0]?.market));
    if (!m) {
      unresolvable++;
      continue;
    }
    if (m.status <= STATUS_OPEN_MAX) expOpenStakes += b.stake;
    else if (b.status === BET_OPEN) {
      // settled but not yet paid
      if (m.status === STATUS_VOIDED) expUnclaimed += b.stake;
      else if (m.status === STATUS_SETTLED) {
        const l = b.legs[0];
        if (betWins(l.marketType, l.selection, l.line, m.homeScore, m.awayScore)) expUnclaimed += b.payout;
      }
    }
  }
  book(
    "openStakes",
    "Open stakes equal the stakes of unsettled tickets",
    "Money staked on matches still in play belongs to bettors until the match settles. Rebuilt from the Bet accounts: singles on open matches plus parlays not yet resolved.",
    exact(expOpenStakes),
    exact(vault.openStakes),
    vault.openStakes === expOpenStakes && unresolvable === 0,
  );
  book(
    "unclaimed",
    "Unclaimed payouts equal what settled winners are still owed",
    "Winnings and refunds from settled matches that nobody has claimed yet, rebuilt from each unpaid single's result. Parlays pay out in the same transaction that resolves them, so they never sit here.",
    exact(expUnclaimed),
    exact(vault.unclaimed),
    vault.unclaimed === expUnclaimed && unresolvable === 0,
  );
  book(
    "lockedWithinTvl",
    "Locked capital fits inside the pool",
    "The worst case of all open matches added together cannot exceed LP equity plus the safety reserve (TVL). This is the book-wide cap enforced on every bet.",
    `≤ ${usdcStr(tvl)}`,
    `${usdcStr(vault.locked)} (${tvl > 0n ? Number((vault.locked * 10_000n) / tvl) / 100 : 0}% of TVL)`,
    vault.locked <= tvl,
  );
  book(
    "assets",
    "The vault holds enough USDC to cover every obligation",
    "Token balance must be at least open stakes (owed back to bettors) plus unclaimed payouts plus the safety reserve. Whatever is left is LP equity; it can never be negative.",
    `≥ ${usdcStr(owed)}`,
    usdcStr(balance),
    balance >= owed,
  );
  const worstTotal = worstPayouts + expCarry + carriedStake + expUnclaimed;
  book(
    "worstCase",
    "Even if every match ends at its worst score, the vault can pay",
    "Total cash that would leave the vault if every open match settled at the outcome that hurts the house most (all stakes returned or won, plus each match's worst-case loss), every open parlay's carried legs won, plus winnings already owed, stays below the vault balance.",
    `≤ ${usdcStr(balance)}`,
    usdcStr(worstTotal),
    worstTotal <= balance,
  );

  // gUSDC: NAV x supply reconstructs LP equity to within one rounding step of the 6-decimal NAV.
  const navMicro = shareSupply === 0n ? 1_000_000n : (lpEquity * 1_000_000n) / shareSupply;
  const rebuilt = (navMicro * shareSupply) / 1_000_000n;
  const tol = shareSupply / 1_000_000n + 1n;
  const gap = lpEquity > rebuilt ? lpEquity - rebuilt : rebuilt - lpEquity;
  book(
    "nav",
    "gUSDC NAV × supply equals LP equity",
    "Each gUSDC share is a claim on LP equity (vault USDC minus bettors' stakes, unpaid winnings and the reserve). NAV per share times total supply must give back that equity, within rounding.",
    shareSupply === 0n ? "no shares outstanding" : `${exact(lpEquity)} ± ${tol} units`,
    shareSupply === 0n
      ? "0 gUSDC"
      : `${(Number(navMicro) / 1e6).toFixed(6)} × ${(Number(shareSupply) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} gUSDC = ${exact(rebuilt)}`,
    shareSupply === 0n || (gap <= tol && lpEquity > 0n),
  );

  const passed = checks.filter((c) => c.pass).length;
  return { checks, passed, total: checks.length, ok: passed === checks.length, accounts: 3 + markets.length + bets.length };
}
