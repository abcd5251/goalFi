import { describe, expect, it } from "vitest";
import { capitalEfficiency, lossWaterfall, reserveCapBps, simulateSettlement } from "@/solana/risk";

const U = 1_000_000n;

describe("loss waterfall (mirror of math.rs)", () => {
  it("matches the Rust unit test: 1000 loss, 10k equity, 2.5k reserve", () => {
    // 3% of 10k = 300 first loss; reserve is 25% of TVL 10k -> cap 3% = 300; 700 rest -> 300 cover, 400 shortfall
    const w = lossWaterfall(1_000n * U, 10_000n * U, 2_500n * U, 10_000n * U);
    expect(w.lpFirst).toBe(300n * U);
    expect(w.reserveCover).toBe(300n * U);
    expect(w.shortfall).toBe(400n * U);
  });
  it("small loss is absorbed entirely by LP first loss", () => {
    const w = lossWaterfall(100n * U, 10_000n * U, 2_500n * U, 10_000n * U);
    expect(w).toEqual({ lpFirst: 100n * U, reserveCover: 0n, shortfall: 0n });
  });
  it("reserve cover never exceeds the reserve balance", () => {
    const w = lossWaterfall(2_000n * U, 10_000n * U, 50n * U, 10_000n * U);
    expect(w.reserveCover).toBeLessThanOrEqual(50n * U);
    expect(w.lpFirst + w.reserveCover + w.shortfall).toBe(2_000n * U);
  });
  it("tier caps follow the water level", () => {
    expect(reserveCapBps(2_001n, 10_000n)).toBe(300n);
    expect(reserveCapBps(2_000n, 10_000n)).toBe(150n);
    expect(reserveCapBps(1_000n, 10_000n)).toBe(150n);
    expect(reserveCapBps(500n, 10_000n)).toBe(50n);
    expect(reserveCapBps(499n, 10_000n)).toBe(0n);
    expect(reserveCapBps(1n, 0n)).toBe(0n);
  });
});

describe("simulateSettlement", () => {
  const vault = { lpEquity: 10_000n * U, reserve: 2_500n * U, tvl: 12_500n * U, reserveShareBps: 4_000n };
  it("profit splits to reserve share and LPs", () => {
    const s = simulateSettlement(100n * U, vault);
    expect(s.toReserve).toBe(40n * U);
    expect(s.toLps).toBe(60n * U);
    expect(s.lpDelta).toBe(60n * U);
    expect(s.waterfall).toBeNull();
  });
  it("loss runs the waterfall with TVL = equity + reserve", () => {
    const s = simulateSettlement(-1_000n * U, vault);
    expect(s.waterfall!.lpFirst).toBe(300n * U);
    // reserve 20% of TVL -> standard tier, cap 1.5% of 12.5k = 187.5
    expect(s.waterfall!.reserveCover).toBe(187_500_000n);
    expect(s.lpDelta).toBe(-(1_000n * U - 187_500_000n));
  });
  it("zero pnl changes nothing", () => {
    expect(simulateSettlement(0n, vault).lpDelta).toBe(0n);
  });
});

describe("capitalEfficiency", () => {
  it("is zero for no bets", () => {
    expect(capitalEfficiency([], [])).toEqual({ gross: 0n, netted: 0n, freedPct: 0 });
  });
  it("nets opposite flow", () => {
    const bets = [
      { stake: 100n * U, payout: 200n * U },
      { stake: 100n * U, payout: 300n * U },
    ];
    const e = capitalEfficiency(bets, [150n * U]);
    expect(e.gross).toBe(300n * U);
    expect(e.freedPct).toBe(50);
  });
});
