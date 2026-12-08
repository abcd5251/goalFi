/**
 * Parity tests for the TS risk mirror. Vectors are the unit tests in
 * `solana/programs/goalfi_vault/src/math.rs` plus hand-computed acceptance cases for
 * `place_bet` / `place_parlay` (lib.rs). Every number below was derived by hand / with an
 * independent integer calculation, not by running the code under test.
 */
import { describe, expect, it } from "vitest";
import {
  ERR,
  MARKET_1X2,
  MARKET_HANDICAP,
  MARKET_OVER_UNDER,
  STATES,
  USDC,
  alphaBps,
  applyToMatrix,
  betWins,
  combinedOdds,
  exitFeeBps,
  lambdaBps,
  maxAcceptedStake,
  maxLoss,
  MAX_REBATE_BPS,
  nettingRebate,
  rebateHeadroom,
  parlayCap,
  parlaySlices,
  payoutFor,
  programLine,
  redLine,
  reserveTier,
  stateIndex,
  winMask,
  wouldAccept,
  wouldAcceptParlay,
  type LegInput,
} from "./risk";

const U = BigInt(USDC);
const empty = () => new Array<bigint>(STATES).fill(0n);
const bit = (mask: boolean[]) => mask.reduce((acc, w, i) => (w ? acc | (1n << BigInt(i)) : acc), 0n);

describe("math.rs parity: state space and resolver", () => {
  it("state_space", () => {
    expect(stateIndex(0, 0)).toBe(0);
    expect(stateIndex(5, 5)).toBe(35);
    expect(stateIndex(2, 1)).toBe(13);
    expect(stateIndex(7, 1)).toBe(36);
    expect(stateIndex(1, 6)).toBe(37);
    expect(stateIndex(6, 6)).toBe(38);
  });

  it("resolver", () => {
    expect(betWins(MARKET_1X2, 0, 0, 2, 1)).toBe(true);
    expect(betWins(MARKET_1X2, 1, 0, 1, 1)).toBe(true);
    expect(betWins(MARKET_1X2, 2, 0, 0, 3)).toBe(true);
    expect(betWins(MARKET_OVER_UNDER, 0, 2500, 2, 1)).toBe(true);
    expect(betWins(MARKET_OVER_UNDER, 0, 2500, 1, 1)).toBe(false);
    expect(betWins(MARKET_OVER_UNDER, 1, 2500, 1, 1)).toBe(true);
    expect(betWins(MARKET_HANDICAP, 0, -1500, 3, 1)).toBe(true);
    expect(betWins(MARKET_HANDICAP, 0, -1500, 2, 1)).toBe(false);
    expect(betWins(MARKET_HANDICAP, 1, 1500, 2, 1)).toBe(true);
    expect(betWins(MARKET_HANDICAP, 1, 1500, 3, 1)).toBe(false);
  });

  it("half-point lines never push: exactly one side wins at every score", () => {
    for (const line of [-2500, -1500, -500, 500, 1500]) {
      for (let h = 0; h <= 8; h++)
        for (let a = 0; a <= 8; a++) {
          // away pick carries the negated home line
          expect(betWins(MARKET_HANDICAP, 0, line, h, a)).not.toBe(betWins(MARKET_HANDICAP, 1, -line, h, a));
        }
    }
    for (let h = 0; h <= 8; h++)
      for (let a = 0; a <= 8; a++)
        expect(betWins(MARKET_OVER_UNDER, 0, 2500, h, a)).not.toBe(betWins(MARKET_OVER_UNDER, 1, 2500, h, a));
  });

  it("integer / quarter lines are not offered by the program; the mirror matches its arithmetic (no half-win, no push)", () => {
    // Rust: `h + home_line > a` with i64; a push (home -1 at 1-0) is NOT a home cover,
    // and the away side (negated flag) then wins. Same booleans in TS.
    expect(betWins(MARKET_HANDICAP, 0, -1000, 1, 0)).toBe(false);
    expect(betWins(MARKET_HANDICAP, 1, 1000, 1, 0)).toBe(true);
    // quarter line -0.25: 0-0 -> 0 - 250 > 0 false; 1-0 true
    expect(betWins(MARKET_HANDICAP, 0, -250, 0, 0)).toBe(false);
    expect(betWins(MARKET_HANDICAP, 0, -250, 1, 0)).toBe(true);
  });
});

describe("math.rs parity: masks and matrix", () => {
  it("mask_and_tail", () => {
    const home = bit(winMask(MARKET_1X2, 0, 0));
    expect(home & (1n << 36n)).not.toBe(0n);
    expect(home & (1n << 37n)).toBe(0n);
    expect(home & (1n << 38n)).toBe(0n);
    const over = bit(winMask(MARKET_OVER_UNDER, 0, 10_500));
    expect(over & ((1n << 36n) - 1n)).toBe(0n);
    expect(over >> 36n).toBe(0b111n);
    const d = bit(winMask(MARKET_1X2, 1, 0));
    const a = bit(winMask(MARKET_1X2, 2, 0));
    expect(home | d | a).toBe((1n << BigInt(STATES)) - 1n);
    expect(home & d).toBe(0n);
  });

  it("tail buckets are house-worst: won if ANY score in the bucket wins", () => {
    // Under 5.5: wins in no tail-draw (6-6 = 12 goals) and no tail-home (6-0 = 6 > 5.5 ... 6 goals loses)
    const under = winMask(MARKET_OVER_UNDER, 1, 5500);
    expect(under.slice(36)).toEqual([false, false, false]);
    // Over 5.5 wins at 6-0 (tail home), 0-6 (tail away), 6-6 (tail draw)
    expect(winMask(MARKET_OVER_UNDER, 0, 5500).slice(36)).toEqual([true, true, true]);
    // Home -3.5: wins at 9-0 in the home tail only
    expect(winMask(MARKET_HANDICAP, 0, -3500, ).slice(36)).toEqual([true, false, false]);
    // Away +10.5 (home line -10.5 negated): home win in tail 6-0 still loses for home, away covers everywhere in tails
    expect(winMask(MARKET_HANDICAP, 1, 10_500).slice(36)).toEqual([true, true, true]);
  });

  it("two_sided_flow_nets_out", () => {
    let m = empty();
    m = applyToMatrix(m, winMask(MARKET_1X2, 0, 0), 100n * U, 100n * U);
    expect(maxLoss(m)).toBe(100n * U);
    m = applyToMatrix(m, winMask(MARKET_1X2, 2, 0), 100n * U, 100n * U);
    expect(maxLoss(m)).toBe(0n);
  });

  it("apply_to_matrix cell values", () => {
    const m = applyToMatrix(empty(), winMask(MARKET_1X2, 0, 0), 10n * U, 15n * U);
    expect(m[stateIndex(2, 1)]).toBe(-15n * U); // home wins: house pays liability
    expect(m[stateIndex(1, 1)]).toBe(10n * U); // draw: house keeps the stake
    expect(m[36]).toBe(-15n * U);
    expect(m[37]).toBe(10n * U);
  });
});

describe("math.rs parity: red line curves", () => {
  it("red_line_curves", () => {
    expect(alphaBps(1_000n * U)).toBe(2000n);
    expect(alphaBps(6_000_000n * U)).toBe(1500n);
    expect(alphaBps(20_000_000n * U)).toBe(500n);
    expect(lambdaBps(100_000)).toBe(10_000n);
    expect(lambdaBps(3600)).toBe(7500n);
    expect(lambdaBps(0)).toBe(7000n);
    expect(lambdaBps(5400)).toBe(8000n);
    expect(redLine(10_000n * U, 200_000)).toBe(2_000n * U);
  });

  it("floors like integer division", () => {
    expect(alphaBps(3_000_000n * U)).toBe(1875n); // 2000 - 1000*1M/8M = 1875
    expect(lambdaBps(20_000)).toBe(9097n); // 9000 + 500*5600/28800 = 9097.2 -> 9097
    expect(redLine(10_000n * U, 5400)).toBe(1_600n * U);
    expect(lambdaBps(-5)).toBe(7000n);
    expect(alphaBps(2_000_000n * U)).toBe(2000n);
    expect(alphaBps(10_000_000n * U)).toBe(1000n);
  });

  it("exit_fee_curve", () => {
    expect(exitFeeBps(0n, 100n)).toBe(100);
    expect(exitFeeBps(50n, 100n)).toBe(400);
    expect(exitFeeBps(100n, 100n)).toBe(1500);
    expect(exitFeeBps(25n, 100n)).toBe(250);
    expect(exitFeeBps(0n, 0n)).toBe(1500);
  });

  it("reserve tiers (reserve_cap_bps)", () => {
    expect(reserveTier(2_500n * U, 10_000n * U).capBps).toBe(300);
    expect(reserveTier(2_000n * U, 10_000n * U).capBps).toBe(150); // exactly 20% is NOT > 20%
    expect(reserveTier(1_000n * U, 10_000n * U).capBps).toBe(150);
    expect(reserveTier(500n * U, 10_000n * U).capBps).toBe(50);
    expect(reserveTier(499n * U, 10_000n * U).capBps).toBe(0);
    expect(reserveTier(1n, 0n).capBps).toBe(0);
  });
});

describe("parlay math", () => {
  it("combined odds floor-product (math.rs parlay)", () => {
    expect(combinedOdds([2000, 1500, 3000])).toBe(9000);
    expect(combinedOdds([1333, 1333])).toBe(1776); // floor(1.333^2 = 1.776889)
  });

  it("parlay_slices hand vector: stake 10, payout 90, odds 2.0/1.5/3.0", () => {
    const s = parlaySlices(10n * U, 90n * U, [2000n, 1500n, 3000n]);
    // liability 80,000,000; w_sum = 1000+500+2000 = 3500
    expect(s.map((x) => x.liability)).toEqual([22_857_142n, 11_428_571n, 45_714_285n]);
    // v = 1e9 - 1e9*1000/o = 5e8, 333_333_334, 666_666_667 ; sum 1_500_000_001
    expect(s.map((x) => x.stake)).toEqual([3_333_333n, 2_222_222n, 4_444_444n]);
    // Rust test: slices sum to within 10 base units
    expect(80n * U - s.reduce((a, x) => a + x.liability, 0n)).toBeLessThan(10n);
    expect(10n * U - s.reduce((a, x) => a + x.stake, 0n)).toBeLessThan(10n);
  });

  it("payout <= stake gives zero liability", () => {
    expect(parlaySlices(10n * U, 10n * U, [1500n, 1500n]).map((x) => x.liability)).toEqual([0n, 0n]);
  });

  it("cap = min(5% TVL, 50k USDC)", () => {
    expect(parlayCap(1_000n * U)).toBe(50n * U);
    expect(parlayCap(100_000_000n * U)).toBe(50_000n * U);
  });
});

describe("place_bet acceptance (check_risk)", () => {
  const FAR = 200_000; // > 24h: lambda 100%
  const leg = (over: Partial<LegInput> = {}): LegInput => ({
    marketType: MARKET_1X2,
    selection: 0,
    line: 0,
    odds: 2000n,
    matrix: empty(),
    secsToKickoff: FAR,
    ...over,
  });

  it("TVL 10k, 2 days out: red line 2,000. 1,000 @2.0 uses 50%", () => {
    const d = wouldAccept({ leg: leg(), stake: 1_000n * U, tvl: 10_000n * U, locked: 0n });
    expect(d.accepted).toBe(true);
    expect(d.kind).toBe("within");
    expect(d.payout).toBe(2_000n * U);
    expect(d.legs[0].newLoss).toBe(1_000n * U);
    expect(d.legs[0].limit).toBe(2_000n * U);
    expect(d.legs[0].usedPct).toBe(50);
  });

  it("2,500 @2.0 breaches the line: RedLineExceeded 6014; exactly 2,000 is still accepted", () => {
    const d = wouldAccept({ leg: leg(), stake: 2_500n * U, tvl: 10_000n * U, locked: 0n });
    expect(d.accepted).toBe(false);
    expect(d.kind).toBe("refused");
    expect(d.error).toBe(6014);
    expect(wouldAccept({ leg: leg(), stake: 2_000n * U, tvl: 10_000n * U, locked: 0n }).accepted).toBe(true);
    expect(wouldAccept({ leg: leg(), stake: 2_000n * U + 1n, tvl: 10_000n * U, locked: 0n }).error).toBe(6014);
  });

  it("maxAcceptedStake finds the exact boundary (liability = stake at 2.0 -> 2,000 USDC)", () => {
    const decide = (stake: bigint) => wouldAccept({ leg: leg(), stake, tvl: 10_000n * U, locked: 0n });
    expect(maxAcceptedStake(decide, 2_500n * U)).toBe(2_000n * U);
    expect(maxAcceptedStake(decide, 500n * U)).toBe(500n * U);
  });

  it("odds 2.5: liability 1.5x stake -> boundary floor(2000/1.5)", () => {
    // payout = floor(s*2500/1000), liability = payout - s ; accepted iff liability <= 2000 USDC
    const l = leg({ odds: 2500n });
    const decide = (stake: bigint) => wouldAccept({ leg: l, stake, tvl: 10_000n * U, locked: 0n });
    const best = maxAcceptedStake(decide, 5_000n * U);
    expect(best).toBe(1_333_333_333n); // 1333.333333: payout 3333.3333325 -> 3333333332, liab 1999999999
    expect(decide(best + 1n).error).toBe(6014);
  });

  it("risk-reducing bet is accepted even when the match is already past the red line", () => {
    // house already short 1,500 on a home win (home @2.0, 1,500). TVL 5k -> line 1,000 < 1,500.
    const book = applyToMatrix(empty(), winMask(MARKET_1X2, 0, 0), 1_500n * U, 1_500n * U);
    expect(maxLoss(book)).toBe(1_500n * U);
    const away = wouldAccept({ leg: leg({ selection: 2, matrix: book, oldLoss: 1_500n * U }), stake: 1_000n * U, tvl: 5_000n * U, locked: 1_500n * U });
    // away cells 1500-1000 = 500; home cells -1500+1000 = -500; draw 2500 -> loss 500 < 1500
    expect(away.legs[0].newLoss).toBe(500n * U);
    expect(away.accepted).toBe(true);
    expect(away.kind).toBe("reduces");
    // more of the same side raises the loss past the line: refused
    const more = wouldAccept({ leg: leg({ matrix: book, oldLoss: 1_500n * U }), stake: 100n * U, tvl: 5_000n * U, locked: 1_500n * U });
    expect(more.legs[0].newLoss).toBe(1_600n * U);
    expect(more.error).toBe(6014);
  });

  it("neutral bet (worst cell unchanged) is always accepted", () => {
    // house pays 500 on home and 500 on away; draw wins. A draw bet leaves the worst case at 500.
    let m = applyToMatrix(empty(), winMask(MARKET_1X2, 0, 0), 500n * U, 500n * U);
    m = applyToMatrix(m, winMask(MARKET_1X2, 2, 0), 500n * U, 500n * U);
    expect(maxLoss(m)).toBe(0n);
    // draw cells are +1,000; a 1 USDC draw bet @3.0: draw 1000-2, others 0+1 -> worst case stays 0
    const d = wouldAccept({ leg: leg({ selection: 1, odds: 3000n, matrix: m }), stake: 1n * U, tvl: 10n * U, locked: 0n });
    expect(d.legs[0].newLoss).toBe(0n);
    expect(d.accepted).toBe(true);
    expect(d.kind).toBe("neutral");
  });

  it("InsufficientFreeLiquidity 6003 when the whole book would exceed TVL", () => {
    const d = wouldAccept({ leg: leg(), stake: 500n * U, tvl: 10_000n * U, locked: 9_900n * U });
    // locked_after = 9,900 - 0 + 500 = 10,400 > 10,000
    expect(d.error).toBe(ERR.InsufficientFreeLiquidity);
    expect(wouldAccept({ leg: leg(), stake: 100n * U, tvl: 10_000n * U, locked: 9_900n * U }).accepted).toBe(true);
  });

  it("minimum stake 0.01 USDC", () => {
    expect(wouldAccept({ leg: leg(), stake: 9_999n, tvl: 10_000n * U, locked: 0n }).error).toBe(ERR.AmountTooSmall);
    expect(wouldAccept({ leg: leg(), stake: 10_000n, tvl: 10_000n * U, locked: 0n }).accepted).toBe(true);
  });

  it("red line tightens with kickoff: 5,400s out -> 1,600", () => {
    const d = wouldAccept({ leg: leg({ secsToKickoff: 5400 }), stake: 1_700n * U, tvl: 10_000n * U, locked: 0n });
    expect(d.legs[0].limit).toBe(1_600n * U);
    expect(d.error).toBe(6014);
  });
});

describe("place_parlay acceptance", () => {
  const mk = (selection: number, odds: bigint): LegInput => ({
    marketType: MARKET_1X2,
    selection,
    line: 0,
    odds,
    matrix: empty(),
    secsToKickoff: 200_000,
  });
  const legs = [mk(0, 2000n), mk(0, 1500n), mk(0, 3000n)];

  it("books each leg's slice into its own matrix", () => {
    const d = wouldAcceptParlay({ legs, stake: 10n * U, tvl: 10_000n * U, locked: 0n });
    expect(d.accepted).toBe(true);
    expect(d.payout).toBe(90n * U);
    // leg 0: home cells -22,857,142 ; draw/away cells +3,333,333
    expect(d.legs[0].matrixAfter[stateIndex(1, 0)]).toBe(-22_857_142n);
    expect(d.legs[0].matrixAfter[stateIndex(0, 0)]).toBe(3_333_333n);
    expect(d.legs[0].newLoss).toBe(22_857_142n);
    expect(d.kind).toBe("within");
  });

  it("truncates the payout at min(5% TVL, 50k) like the original risk engine", () => {
    const d = wouldAcceptParlay({ legs, stake: 10n * U, tvl: 1_000n * U, locked: 0n });
    expect(d.error).toBe(null);
    expect(d.payout).toBe(50n * U); // 9x would pay 90; cap 50 USDC
  });

  it("PayoutCapped 6018 only when the stake reaches the cap", () => {
    const d = wouldAcceptParlay({ legs, stake: 50n * U, tvl: 1_000n * U, locked: 0n });
    expect(d.error).toBe(ERR.PayoutCapped);
  });

  it("maxAcceptedStake respects the payout cap: payout truncated at 50 USDC, so any stake below 50 is accepted", () => {
    const decide = (stake: bigint) => wouldAcceptParlay({ legs, stake, tvl: 1_000n * U, locked: 0n });
    expect(maxAcceptedStake(decide, 60n * U)).toBe(50n * U - 1n);
  });

  it("carries `locked` leg to leg, and reports the red-line breach", () => {
    // TVL 10,000 (line 2,000, cap 500). Stake 20 @ combined 9.0: payout 180, liability 160,
    // slices 160*[1000,500,2000]/3500 = [45.71, 22.85, 91.42].
    const ok = wouldAcceptParlay({ legs, stake: 20n * U, tvl: 10_000n * U, locked: 0n });
    expect(ok.accepted).toBe(true);
    // leg 3's match is already 1,950 short: +91.42 -> 2,041.42 > 2,000
    const stressed = [legs[0], legs[1], { ...legs[2], matrix: applyToMatrix(empty(), winMask(MARKET_1X2, 0, 0), 1_950n * U, 1_950n * U) }];
    const bad = wouldAcceptParlay({ legs: stressed, stake: 20n * U, tvl: 10_000n * U, locked: 1_950n * U });
    expect(bad.error).toBe(ERR.RedLineExceeded);
    expect(bad.legs[0].accepted).toBe(true);
    expect(bad.legs[2].accepted).toBe(false);
    expect(bad.legs[2].newLoss).toBe(1_950n * U + 91_428_571n);
  });

  it("leg count and 1000x odds guards", () => {
    expect(wouldAcceptParlay({ legs: [legs[0]], stake: 10n * U, tvl: 10_000n * U, locked: 0n }).error).toBe(ERR.InvalidLegCount);
    const wild = [mk(0, 50_000n), mk(0, 50_000n)]; // 2.5e9/1000 -> 2,500,000 > 1,000,000
    expect(wouldAcceptParlay({ legs: wild, stake: 1n * U, tvl: 10_000n * U, locked: 0n }).error).toBe(ERR.InvalidOdds);
  });
});

describe("handicap line convention", () => {
  it("away picks carry the negated home line (keeper.ts:80); other markets are unchanged", () => {
    expect(programLine(MARKET_HANDICAP, 0, -1500)).toBe(-1500);
    expect(programLine(MARKET_HANDICAP, 1, -1500)).toBe(1500);
    expect(programLine(MARKET_OVER_UNDER, 1, 2500)).toBe(2500);
    expect(programLine(MARKET_1X2, 2, 0)).toBe(0);
    expect(payoutFor(10n * U, 1_850n)).toBe(18_500_000n);
  });
});

describe("netting rebate (vectors identical to math.rs rebate_* tests)", () => {
  const MAXH = (1n << 63n) - 1n;
  it("zero when the bet adds or keeps risk, or inputs are degenerate", () => {
    expect(nettingRebate(100n * U, 50n * U, 50n * U, 1_000n * U, MAXH)).toEqual([0n, 0n]);
    expect(nettingRebate(100n * U, 50n * U, 60n * U, 1_000n * U, MAXH)).toEqual([0n, 0n]);
    expect(nettingRebate(100n * U, 50n * U, 10n * U, 0n, MAXH)).toEqual([0n, 0n]);
    expect(nettingRebate(0n, 50n * U, 10n * U, 1_000n * U, MAXH)).toEqual([0n, 0n]);
  });
  it("scales with the share of the red line freed and is capped at MAX_REBATE_BPS", () => {
    expect(nettingRebate(100n * U, 100n * U, 0n, 1_000n * U, MAXH)).toEqual([30n, 300_000n]);
    expect(nettingRebate(100n * U, 600n * U, 0n, 1_000n * U, MAXH)).toEqual([150n, 1_500_000n]);
    expect(nettingRebate(100n * U, 5_000n * U, 0n, 1_000n * U, MAXH)).toEqual([150n, 1_500_000n]);
    expect(MAX_REBATE_BPS).toBe(150n);
  });
  it("rounds towards the vault and clamps to the headroom", () => {
    expect(nettingRebate(33n, 600n * U, 0n, 1_000n * U, MAXH)).toEqual([0n, 0n]);
    expect(nettingRebate(1_000_001n, 600n * U, 0n, 1_000n * U, MAXH)).toEqual([149n, 15_000n]);
    expect(nettingRebate(100n * U, 600n * U, 0n, 1_000n * U, 1_000_000n)).toEqual([100n, 1_000_000n]);
  });
  it("a hedge gets a better payout and never raises max_loss (mirrors rebate_hedge_gets_improved_payout)", () => {
    const home = winMask(MARKET_1X2, 0, 0);
    const book = applyToMatrix(empty(), home, 100n * U, 100n * U); // house short 100
    const tvl = 10_000n * U; // red line far away (kickoff in 2 days: 2,000 USDC)
    const leg: LegInput = { marketType: MARKET_1X2, selection: 2, line: 0, odds: 2_000n, matrix: book, secsToKickoff: 200_000 };
    const d = wouldAccept({ leg, stake: 100n * U, tvl, locked: 100n * U });
    expect(d.kind).toBe("reduces");
    expect(d.rebateBps).toBeGreaterThan(0n);
    expect(d.rebateBps).toBeLessThanOrEqual(MAX_REBATE_BPS);
    expect(d.payout).toBeGreaterThan(d.basePayout);
    expect(d.legs[0].newLoss).toBeLessThanOrEqual(d.legs[0].oldLoss);
    expect(rebateHeadroom(d.legs[0].matrixAfter, d.legs[0].mask, d.legs[0].oldLoss)).toBeGreaterThanOrEqual(0n);
  });
  it("risk-adding single is priced as before", () => {
    const leg: LegInput = { marketType: MARKET_1X2, selection: 0, line: 0, odds: 2_000n, matrix: empty(), secsToKickoff: 200_000 };
    const d = wouldAccept({ leg, stake: 100n * U, tvl: 10_000n * U, locked: 0n });
    expect(d.rebateBps).toBe(0n);
    expect(d.payout).toBe(d.basePayout);
  });
});
