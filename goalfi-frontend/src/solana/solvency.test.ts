/**
 * Synthetic-book tests for the Proof of Solvency checks. Books are assembled by hand from the
 * risk.ts primitives (stake in on losing states, liability out on winning states), then the
 * program's stored counters are set to the values lib.rs would hold; each tamper test breaks one.
 */
import { describe, expect, it } from "vitest";
import type { Bet, Market, Vault } from "./client";
import { MARKET_1X2, MARKET_OVER_UNDER, STATES, USDC, applyToMatrix, maxLoss, parlaySlices, winMask } from "./risk";
import { verifySolvency, type SolvencyInput } from "./solvency";

const U = BigInt(USDC);
const KICKOFF = 2_000_000_000;
const NOW = KICKOFF - 200_000; // far from kickoff: lambda = 100%

const emptySlot = { marketType: 0, selection: 0, active: 0, pad: 0, line: 0, odds: 0, stake: 0n, payout: 0n };
const legOf = (market: string, matchId: bigint, t: number, sel: number, line: number, odds: number) => ({ market, matchId, marketType: t, selection: sel, line, odds }) as never;
const zeroLeg = legOf("11111111111111111111111111111111", 0n, 0, 0, 0, 0);

function market(matchId: bigint): Market {
  return {
    matchId, kickoff: BigInt(KICKOFF), status: 0, homeScore: 0, awayScore: 0, bump: 0, betCount: 0, oddsUpdatedAt: BigInt(NOW),
    totalStake: 0n, parlayStake: 0n, parlayLiability: 0n, maxLoss: 0n, housePnl: 0n, matrix: new Array<bigint>(STATES).fill(0n),
    slots: Array.from({ length: 18 }, () => ({ ...emptySlot })),
  } as unknown as Market;
}

function single(mk: Market, addr: string, t: number, sel: number, line: number, odds: number, stake: bigint, status = 0): Bet {
  const payout = (stake * BigInt(odds)) / 1000n;
  mk.matrix = applyToMatrix(mk.matrix, winMask(t, sel, line), stake, payout - stake);
  mk.totalStake += stake;
  mk.betCount += 1;
  mk.maxLoss = maxLoss(mk.matrix);
  const slot = mk.slots.find((s) => s.active === 1 && s.marketType === t && s.selection === sel && s.line === line) ?? (() => {
    const s = mk.slots.find((x) => x.active === 0)!;
    Object.assign(s, { active: 1, marketType: t, selection: sel, line });
    return s;
  })();
  slot.stake += stake;
  slot.payout += payout;
  return { owner: "o", nonce: 0n, placedAt: 0n, kind: 0, status, legCount: 1, bump: 0, stake, odds: BigInt(odds), payout, paid: 0n, legs: [legOf(addr, mk.matchId, t, sel, line, odds), zeroLeg, zeroLeg, zeroLeg, zeroLeg] } as unknown as Bet;
}

function parlay(legs: { mk: Market; addr: string; t: number; sel: number; line: number; odds: number }[], stake: bigint): Bet {
  const combined = legs.reduce((c, l) => (c * BigInt(l.odds)) / 1000n, 1000n);
  const payout = (stake * combined) / 1000n;
  const sl = parlaySlices(stake, payout, legs.map((l) => BigInt(l.odds)));
  legs.forEach((l, i) => {
    l.mk.matrix = applyToMatrix(l.mk.matrix, winMask(l.t, l.sel, l.line), sl[i].stake, sl[i].liability);
    l.mk.maxLoss = maxLoss(l.mk.matrix);
    l.mk.parlayStake += stake;
    l.mk.parlayLiability += sl[i].liability;
    l.mk.betCount += 1;
  });
  return {
    owner: "o", nonce: 1n, placedAt: 0n, kind: 1, status: 0, legCount: legs.length, bump: 0, stake, odds: combined, payout, paid: 0n,
    legs: [...legs.map((l) => legOf(l.addr, l.mk.matchId, l.t, l.sel, l.line, l.odds)), ...Array(5 - legs.length).fill(zeroLeg)],
  } as unknown as Bet;
}

/** Two open matches, singles on both sides of A, a single on B, one parlay across both. */
function book(): SolvencyInput {
  const A = market(1n);
  const B = market(2n);
  const bets: SolvencyInput["bets"] = [
    { address: "bet1", data: single(A, "A", MARKET_1X2, 0, 0, 2000, 100n * U) },
    { address: "bet2", data: single(A, "A", MARKET_1X2, 1, 0, 3400, 40n * U) },
    { address: "bet3", data: single(B, "B", MARKET_OVER_UNDER, 0, 2500, 1900, 60n * U) },
    { address: "bet4", data: parlay([{ mk: A, addr: "A", t: 0, sel: 0, line: 0, odds: 2000 }, { mk: B, addr: "B", t: 1, sel: 0, line: 2500, odds: 1900 }], 10n * U) },
  ];
  const locked = A.maxLoss + B.maxLoss;
  const openStakes = 100n * U + 40n * U + 60n * U + 10n * U;
  const reserve = 500n * U;
  const equity = 10_000n * U;
  const vault = { openStakes, unclaimed: 0n, locked, reserve, reserveShareBps: 4000, parlayCarry: 0n } as unknown as Vault;
  return {
    vault,
    balance: openStakes + reserve + equity,
    shareSupply: 9_800n * U,
    markets: [{ address: "A", data: A }, { address: "B", data: B }],
    bets,
    nowSec: NOW,
  };
}

const get = (r: ReturnType<typeof verifySolvency>, id: string) => r.checks.find((c) => c.id === id)!;

describe("verifySolvency", () => {
  it("a consistent book passes every invariant", () => {
    const r = verifySolvency(book());
    expect(r.checks.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    expect(r.ok).toBe(true);
    // 2 markets x (maxLoss, matrix, aggregates, redLine) + 9 book checks
    expect(r.total).toBe(2 * 4 + 9);
  });

  it("detects a tampered matrix cell and the stored max loss that no longer follows", () => {
    const i = book();
    i.markets[0].data.matrix = i.markets[0].data.matrix.map((v, s) => (s === 7 ? v + 1n : v));
    const r = verifySolvency(i);
    expect(get(r, "market.A.matrix").pass).toBe(false);
    expect(get(r, "market.A.matrix").actual).toContain("cell 7");
    expect(get(r, "market.B.matrix").pass).toBe(true);
  });

  it("detects hidden exposure: a bet missing from the matrix", () => {
    const i = book();
    i.bets.push({ address: "ghost", data: single(market(9n), "A", MARKET_1X2, 2, 0, 5000, 50n * U) });
    const r = verifySolvency(i);
    expect(get(r, "market.A.matrix").pass).toBe(false);
    expect(get(r, "market.A.aggregates").pass).toBe(false);
    expect(get(r, "book.locked").pass).toBe(false);
  });

  it("detects a wrong vault.locked, off by one base unit", () => {
    const i = book();
    i.vault = { ...i.vault, locked: i.vault.locked + 1n };
    const r = verifySolvency(i);
    expect(get(r, "book.locked").pass).toBe(false);
    expect(get(r, "book.locked").actual).toContain("units");
  });

  it("fails assets-cover and worst-case when the vault is short of USDC", () => {
    const i = book();
    i.balance = i.vault.openStakes + i.vault.reserve - 1n;
    expect(get(verifySolvency(i), "book.assets").pass).toBe(false);
    // reserve counts as cash, but with none and a pool too thin for the worst case it breaks
    i.vault = { ...i.vault, reserve: 0n };
    i.balance = i.vault.openStakes + i.vault.locked - U;
    const r = verifySolvency(i);
    expect(get(r, "book.worstCase").pass).toBe(false);
  });

  it("fails locked <= TVL when exposure outgrows the pool", () => {
    const i = book();
    i.vault = { ...i.vault, reserve: 0n };
    i.balance = i.vault.openStakes + 1n; // equity ~ 0
    expect(get(verifySolvency(i), "book.lockedWithinTvl").pass).toBe(false);
  });

  it("flags but does not fail a market above today's red line after TVL fell", () => {
    const i = book();
    const loss = i.markets[0].data.maxLoss;
    // equity so small that 20% of TVL is below A's stored loss, yet locked still fits TVL
    i.vault = { ...i.vault, reserve: 0n };
    i.balance = i.vault.openStakes + i.vault.locked + 1n; // TVL just above locked, 20% of it far below A's loss
    void loss;
    const c = get(verifySolvency(i), "market.A.redLine");
    expect(c.pass).toBe(true);
    expect(c.warn).toBe(true);
  });

  it("settled match: unclaimed equals unpaid winners; open stakes drop the singles", () => {
    const A = market(1n);
    const win = single(A, "A", MARKET_1X2, 0, 0, 2000, 100n * U); // home wins
    const lose = single(A, "A", MARKET_1X2, 1, 0, 3400, 40n * U);
    A.status = 2;
    A.homeScore = 2;
    A.awayScore = 0;
    A.maxLoss = 0n;
    const equity = 1_000n * U;
    const vault = { openStakes: 0n, unclaimed: win.payout, locked: 0n, reserve: 0n, parlayCarry: 0n } as unknown as Vault;
    const i: SolvencyInput = {
      vault, balance: win.payout + equity, shareSupply: 1_000n * U,
      markets: [{ address: "A", data: A }],
      bets: [{ address: "w", data: win }, { address: "l", data: lose }],
      nowSec: NOW,
    };
    const r = verifySolvency(i);
    expect(r.checks.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    // unclaimed counter that forgot the winner fails
    expect(get(verifySolvency({ ...i, vault: { ...vault, unclaimed: 0n } as Vault }), "book.unclaimed").pass).toBe(false);
    // the winner claims: balance and unclaimed both drop, status flips
    win.status = 1;
    win.paid = win.payout;
    expect(verifySolvency({ ...i, vault: { ...vault, unclaimed: 0n } as Vault, balance: equity }).ok).toBe(true);
  });

  it("voided match refunds singles in full", () => {
    const A = market(1n);
    const b = single(A, "A", MARKET_1X2, 0, 0, 2000, 100n * U);
    A.status = 3;
    A.maxLoss = 0n;
    const vault = { openStakes: 0n, unclaimed: b.stake, locked: 0n, reserve: 0n, parlayCarry: 0n } as unknown as Vault;
    const r = verifySolvency({ vault, balance: b.stake + 50n * U, shareSupply: 50n * U, markets: [{ address: "A", data: A }], bets: [{ address: "b", data: b }], nowSec: NOW });
    expect(r.ok).toBe(true);
  });

  it("a parlay whose leg market is not supplied fails loudly instead of passing", () => {
    const i = book();
    i.markets = i.markets.slice(0, 1);
    const r = verifySolvency(i);
    expect(get(r, "book.accounts").pass).toBe(false);
    expect(get(r, "book.openStakes").pass).toBe(false); // single on the missing market is unresolvable
    expect(r.ok).toBe(false);
  });

  it("gUSDC NAV x supply reconstructs LP equity; a zero-equity pool with live shares fails", () => {
    expect(get(verifySolvency(book()), "book.nav").pass).toBe(true);
    const i = book();
    i.balance = i.vault.openStakes + i.vault.reserve; // equity 0, shares outstanding
    expect(get(verifySolvency(i), "book.nav").pass).toBe(false);
  });

  it("a settled leg keeps an open parlay's liability locked (parlay carry)", () => {
    const i = book();
    const [A, B] = i.markets.map((m) => m.data);
    const p = i.bets[3].data;
    const sl = parlaySlices(p.stake, p.payout, p.legs.slice(0, 2).map((l) => BigInt(l.odds)));
    // B settles 3-0 (over 2.5 wins): its single goes to unclaimed, the parlay stays open on A
    B.status = 2;
    B.homeScore = 3;
    B.awayScore = 0;
    B.maxLoss = 0n;
    const b3 = i.bets[2].data;
    const carry = sl[1].liability;
    i.vault = { ...i.vault, openStakes: i.vault.openStakes - b3.stake, unclaimed: b3.payout, locked: A.maxLoss + carry, parlayCarry: carry };
    i.balance += 0n;
    const r = verifySolvency(i);
    expect(r.checks.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    expect(get(r, "book.parlayCarry").expected).toContain(String(carry));
    // the pre-fix behaviour (B's parlay slice released at settlement) is caught
    const old = verifySolvency({ ...i, vault: { ...i.vault, locked: A.maxLoss, parlayCarry: 0n } as Vault });
    expect(get(old, "book.parlayCarry").pass).toBe(false);
    expect(get(old, "book.locked").pass).toBe(false);
    // a market whose stored parlay liability disagrees with the tickets fails its aggregates check
    A.parlayLiability += 1n;
    expect(get(verifySolvency(i), "market.A.aggregates").pass).toBe(false);
  });
});
