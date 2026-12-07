// End-to-end walkthrough (and integration test) on the configured cluster.
// Requires `setup.ts` and one keeper cycle (`bun keeper/keeper.ts --once`) first.
//
//   1. a fresh bettor + LP get test USDC from the faucet
//   2. LP deposits; bettor backs the home side, then the other side nets the book
//   3. an oversized bet is refused on-chain by the red line (RedLineExceeded)
//   4. a 3-leg parlay is risk-sliced across three matches
//   5. the oracle settles; the keeper crank pays winners; NAV / reserve move accordingly
//   6. the LP exits paying the utilisation-driven fee
//   7. Proof of Solvency on the whole book (every invariant recomputed from raw accounts)
// Along the way: the bet-slip simulation agrees with the program, a closed market cannot be
// reopened by moving kickoff later (KickoffLocked), and a parlay's liability stays locked after
// its first leg settles (parlay carry) until the parlay itself resolves.
import { generateKeyPairSigner, lamports } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { loadSigner, makeClient } from "./env";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";
import { maxLoss, parlaySlices } from "../../goalfi-frontend/src/solana/risk";
import { verifySolvency } from "../../goalfi-frontend/src/solana/solvency";

const U = 1_000_000n;
const deployer = await loadSigner("deployer");
const admin = makeClient(deployer);
const rpc = admin.rpc;
const ok = (c: boolean, msg: string) => {
  if (!c) throw new Error("ASSERT: " + msg);
  console.log("  ✓", msg);
};

const bettor = await generateKeyPairSigner();
const lp = await generateKeyPairSigner();
await admin.sendTransaction([
  getTransferSolInstruction({ source: deployer, destination: bettor.address, amount: lamports(200_000_000n) }),
  getTransferSolInstruction({ source: deployer, destination: lp.address, amount: lamports(200_000_000n) }),
]);
const B = makeClient(bettor);
const L = makeClient(lp);

console.log("\n① faucet + LP deposit");
await B.sendTransaction([...(await sdk.faucetIxs(bettor)), ...(await sdk.faucetIxs(bettor))]);
await L.sendTransaction(await sdk.faucetIxs(lp));
const v0 = (await sdk.fetchVaultState(rpc))!;
await L.sendTransaction(await sdk.depositIxs(lp, 1000n * U));
const lpShares = await sdk.fetchTokenBalance(rpc, lp.address, await sdk.shareMintAddress());
ok(lpShares > 0n, `LP received ${sdk.formatUsdc(lpShares)} gUSDC at NAV ${v0.nav.toFixed(4)}`);

const real = (await sdk.fetchAllMarkets(rpc))
  .filter((m) => m.data.status === 0 && m.data.matchId < sdk.SANDBOX_MATCH_ID && m.data.slots.some((s) => s.active && s.odds > 0 && s.marketType === 0))
  .sort((a, b) => Number(a.data.kickoff - b.data.kickoff));
ok(real.length >= 4, `${real.length} open markets priced from the GoalFi API`);

// The walkthrough settles its markets with made-up scores, so it never touches a real fixture:
// it clones four real price boards into sandbox markets (match id = SANDBOX_MATCH_ID + real id).
const oracle = await loadSigner("oracle");
const O = makeClient(oracle);
const nonce = BigInt(Date.now() % 1_000_000) * 100_000_000n;
for (const r of real.slice(0, 4)) {
  const matchId = sdk.SANDBOX_MATCH_ID + nonce + r.data.matchId;
  const prices = r.data.slots.filter((s) => s.active).map(({ marketType, selection, line, odds }) => ({ marketType, selection, line, odds }));
  await O.sendTransaction([
    await sdk.getCreateMarketInstructionAsync({ oracle, matchId, kickoff: r.data.kickoff }),
    await sdk.getUpdateOddsInstructionAsync({ oracle, market: await sdk.marketAddress(matchId), prices, status: 0, kickoff: r.data.kickoff }),
  ]);
}
const markets = (await sdk.fetchAllMarkets(rpc))
  .filter((m) => m.data.status === 0 && m.data.matchId >= sdk.SANDBOX_MATCH_ID + nonce && m.data.matchId < sdk.SANDBOX_MATCH_ID + nonce + 100_000_000n)
  .sort((a, b) => Number(a.data.kickoff - b.data.kickoff));
ok(markets.length === 4, "4 sandbox markets cloned from live GoalFi prices");
const odds = (m: (typeof markets)[number]["data"], sel: number) => m.slots.find((s) => s.active && s.marketType === 0 && s.selection === sel)!.odds;
// Hedge walkthrough on the most balanced fixture: on a lopsided one (e.g. 1.19 v 13.2) the hedge stake is
// tiny, the risk it frees rounds to a 0 bps rebate, and the rebate check below would fail on that day's odds.
const skew = (m: (typeof markets)[number]) => Math.abs(Math.log(odds(m.data, 0) / odds(m.data, 2)));
markets.unshift(...markets.splice(markets.indexOf(markets.reduce((a, b) => (skew(b) < skew(a) ? b : a))), 1));
const m1 = markets[0].data;

console.log(`\n② singles on match ${m1.matchId}: home @${odds(m1, 0) / 1000}, then away @${odds(m1, 2) / 1000}`);
// the bet slip's "program check": simulate the exact transaction first (no signature, nothing sent)
const homeSel = { matchId: m1.matchId, marketType: 0, selectionIndex: 0, line: 0, minOdds: odds(m1, 0) };
const simHome = await sdk.simulatePlaceBet(rpc, bettor.address, [homeSel], 100n * U);
ok(simHome.ok, `simulated home bet accepted by the program before signing${simHome.ok ? ` (worst case ${sdk.formatUsdc(simHome.maxLossBefore)} -> ${sdk.formatUsdc(simHome.maxLossAfter)})` : ""}`);
await B.sendTransaction(
  (await sdk.placeBetIxs(bettor, { matchId: m1.matchId, marketType: 0, selectionIndex: 0, line: 0, minOdds: odds(m1, 0) }, 100n * U)).instructions,
);
const after1 = (await sdk.fetchMarket(rpc, m1.matchId))!;
ok(after1.maxLoss > 0n, `home bet booked: match worst-case loss ${sdk.formatUsdc(after1.maxLoss)} USDC`);
ok(simHome.ok && simHome.maxLossAfter === after1.maxLoss, "simulation predicted the booked worst case exactly");
const awayStake = (100n * BigInt(odds(m1, 0))) / BigInt(odds(m1, 2));
await B.sendTransaction(
  (await sdk.placeBetIxs(bettor, { matchId: m1.matchId, marketType: 0, selectionIndex: 2, line: 0, minOdds: odds(m1, 2) }, awayStake * U)).instructions,
);
const after2 = (await sdk.fetchMarket(rpc, m1.matchId))!;
ok(after2.maxLoss < after1.maxLoss, `opposite flow nets the book: worst-case ${sdk.formatUsdc(after1.maxLoss)} -> ${sdk.formatUsdc(after2.maxLoss)}`);
ok(maxLoss(after2.matrix) === after2.maxLoss, "TS mirror of the 39-state matrix agrees with the program");
{
  // netting rebate: the hedge (away) bet must be booked at better than the quoted odds, on the profit part only
  const { payoutFor, nettingRebate, MAX_REBATE_BPS } = await import("../../goalfi-frontend/src/solana/risk");
  const myBets = (await sdk.fetchBetsByOwner(rpc, bettor.address)).filter((x) => x.data.legs[0].matchId === m1.matchId && x.data.kind === 0);
  const hedge = myBets.find((x) => x.data.legs[0].selection === 2)!;
  const quoted = payoutFor(hedge.data.stake, BigInt(odds(m1, 2)));
  const rebate = hedge.data.payout - quoted;
  ok(rebate > 0n, `hedge bet received a netting rebate: payout ${sdk.formatUsdc(quoted)} -> ${sdk.formatUsdc(hedge.data.payout)} (+${(Number(rebate) * 100 / Number(quoted - hedge.data.stake)).toFixed(2)}% of profit)`);
  ok(rebate * 10_000n <= (quoted - hedge.data.stake) * MAX_REBATE_BPS, "rebate bounded by MAX_REBATE_BPS of the profit");
  const homeBet = myBets.find((x) => x.data.legs[0].selection === 0)!;
  ok(homeBet.data.payout === payoutFor(homeBet.data.stake, BigInt(odds(m1, 0))), "risk-adding bet priced at the quoted odds (no rebate)");
  ok(after2.maxLoss < after1.maxLoss, "hedge still reduces max_loss after the rebate");
  const [bps] = nettingRebate(quoted - hedge.data.stake, after1.maxLoss, 0n, 1n, 0n);
  ok(bps === 0n, "TS mirror: zero rebate when headroom is zero");
}

console.log("\n③ red line");
const v1 = (await sdk.fetchVaultState(rpc))!;
const secs = Number(m1.kickoff) - Math.floor(Date.now() / 1000);
const { redLine } = await import("../../goalfi-frontend/src/solana/risk");
const limit = redLine(v1.tvl, secs);
console.log(`  red line for this match = ${sdk.formatUsdc(limit)} USDC (TVL ${sdk.formatUsdc(v1.tvl)})`);
// the faucet caps a wallet at 1k per call; the deployer holds no free USDC, so fund a whale
const whale = await generateKeyPairSigner();
await admin.sendTransaction([getTransferSolInstruction({ source: deployer, destination: whale.address, amount: lamports(200_000_000n) })]);
const W = makeClient(whale);
for (let i = 0; i < 8; i++) await W.sendTransaction([...(await sdk.faucetIxs(whale)), ...(await sdk.faucetIxs(whale)), ...(await sdk.faucetIxs(whale))]);
const whaleSel = { matchId: m1.matchId, marketType: 0, selectionIndex: 1, line: 0, minOdds: odds(m1, 1) };
const simWhale = await sdk.simulatePlaceBet(rpc, whale.address, [whaleSel], 20_000n * U);
ok(!simWhale.ok && simWhale.code === 6014, `simulation refuses the oversized bet before signing (${simWhale.ok ? "accepted?!" : simWhale.code})`);
let refusedCode: number | null = null;
try {
  await W.sendTransaction(
    (await sdk.placeBetIxs(whale, { matchId: m1.matchId, marketType: 0, selectionIndex: 1, line: 0, minOdds: odds(m1, 1) }, 20_000n * U)).instructions,
  );
} catch (e) {
  refusedCode = sdk.programErrorCode(e);
  console.log(`  refused with program error ${refusedCode}: ${sdk.friendlyError(e)}`);
}
ok(refusedCode === 6014, "oversized draw bet refused on-chain (RedLineExceeded)");

console.log("\n④ 3-leg parlay");
const legs = markets.slice(1, 4).map((m) => ({ matchId: m.data.matchId, marketType: 0, selectionIndex: 0, line: 0, minOdds: odds(m.data, 0) }));
const { combinedOdds } = await import("../../goalfi-frontend/src/solana/risk");
const comb = combinedOdds(legs.map((l) => l.minOdds));
const parlay = await sdk.placeParlayIxs(bettor, legs, 10n * U, BigInt(comb));
await B.sendTransaction(parlay.instructions);
const pBet = (await sdk.fetchBetsByOwner(rpc, bettor.address)).find((b) => b.address === parlay.bet)!;
ok(pBet.data.legCount === 3, `parlay @${(Number(pBet.data.odds) / 1000).toFixed(2)} booked, liability sliced across 3 matrices`);

console.log("\n⑤ settle + auto payout");
const vaultToken = await sdk.vaultTokenAddress();
const before = await sdk.fetchTokenBalance(rpc, bettor.address, sdk.USDC_MINT);
// settle_market now requires now >= kickoff: the oracle starts the sandbox matches first
let early: number | null = null;
try {
  await O.sendTransaction([await sdk.getSettleMarketInstructionAsync({ oracle, vaultToken, market: await sdk.marketAddress(m1.matchId), home: 2, away: 1 })]);
} catch (e) {
  early = sdk.programErrorCode(e);
}
ok(early !== null, `settling before kickoff is refused on-chain (program error ${early})`);
const nowS = BigInt(Math.floor(Date.now() / 1000));
for (const m of markets) {
  await O.sendTransaction([await sdk.getUpdateOddsInstructionAsync({ oracle, market: m.address, prices: [], status: 1, kickoff: nowS - 5n })]);
}
// oracle guardrail: once betting has closed, kickoff can only move earlier, so the market can't be reopened
let reopen: number | null = null;
try {
  await O.sendTransaction([await sdk.getUpdateOddsInstructionAsync({ oracle, market: markets[1].address, prices: [], status: 0, kickoff: nowS + 3_600n })]);
} catch (e) {
  reopen = sdk.programErrorCode(e);
}
ok(reopen === 6021, `moving kickoff later after close is refused on-chain (KickoffLocked ${reopen})`);
await O.sendTransaction([await sdk.getSettleMarketInstructionAsync({ oracle, vaultToken, market: await sdk.marketAddress(m1.matchId), home: 2, away: 1 })]);
// parlay carry: settle the parlay's first leg while the other two are still open
const slices = parlaySlices(pBet.data.stake, pBet.data.payout, pBet.data.legs.slice(0, 3).map((l) => BigInt(l.odds)));
const carryBefore = (await sdk.fetchVaultState(rpc))!.vault.parlayCarry;
await O.sendTransaction([await sdk.getSettleMarketInstructionAsync({ oracle, vaultToken, market: markets[1].address, home: 1, away: 0 })]);
const carryAfter = (await sdk.fetchVaultState(rpc))!.vault.parlayCarry;
ok(
  carryAfter - carryBefore === slices[0].liability,
  `first leg settled: the parlay's ${sdk.formatUsdc(slices[0].liability)} USDC slice stays locked (parlay carry ${sdk.formatUsdc(carryBefore)} -> ${sdk.formatUsdc(carryAfter)})`,
);
for (const m of markets.slice(2, 4)) {
  await O.sendTransaction([await sdk.getSettleMarketInstructionAsync({ oracle, vaultToken, market: m.address, home: 1, away: 0 })]);
}
{
  const v = (await sdk.fetchVaultState(rpc))!.vault;
  const p = (await sdk.fetchBetsByOwner(rpc, bettor.address)).find((b) => b.address === parlay.bet)!;
  if (p.data.status === 0) {
    const total = slices.reduce((a, x) => a + x.liability, 0n);
    ok(v.parlayCarry >= total, `all legs final, parlay not yet resolved: its full ${sdk.formatUsdc(total)} USDC liability is still locked`);
  } else console.log("  (keeper already resolved the parlay)");
}
const bets = await sdk.fetchBetsByOwner(rpc, bettor.address);
for (const b of bets) {
  try {
    await O.sendTransaction(await sdk.claimIxs(oracle, b.address, b.data));
  } catch (e) {
    // a running keeper cranks the same payouts; AlreadyClaimed (6019) just means it got there first
    if (sdk.programErrorCode(e) !== 6019) throw e;
  }
}
const after = await sdk.fetchTokenBalance(rpc, bettor.address, sdk.USDC_MINT);
const settled = await sdk.fetchBetsByOwner(rpc, bettor.address);
for (const b of settled) console.log(`  bet ${b.address.slice(0, 6)}… ${b.data.kind ? "parlay" : "single"} -> ${sdk.BET_STATUS[b.data.status]} paid ${sdk.formatUsdc(b.data.paid)}`);
ok(after > before, `winnings paid to the bettor: +${sdk.formatUsdc(after - before)} USDC`);
ok(settled.every((b) => b.data.status !== 0), "every bet resolved");
{
  const v = (await sdk.fetchVaultState(rpc))!.vault;
  const openParlays = (await sdk.fetchAllBets(rpc)).filter((b) => b.data.kind === 1 && b.data.status === 0);
  console.log(`  parlay carry now ${sdk.formatUsdc(v.parlayCarry)} USDC (${openParlays.length} other open parlays in the book)`);
}

console.log("\n⑥ LP exit");
const v2 = (await sdk.fetchVaultState(rpc))!;
console.log(`  vault: TVL ${sdk.formatUsdc(v2.tvl)} NAV ${v2.nav.toFixed(4)} reserve ${sdk.formatUsdc(v2.vault.reserve)} realised P&L ${sdk.formatUsdc(v2.vault.realizedPnl)} exit fee ${v2.exitFeeBps / 100}%`);
const lpBefore = await sdk.fetchTokenBalance(rpc, lp.address, sdk.USDC_MINT);
await L.sendTransaction(await sdk.withdrawIxs(lp, lpShares));
const lpAfter = await sdk.fetchTokenBalance(rpc, lp.address, sdk.USDC_MINT);
ok(lpAfter > lpBefore, `LP withdrew ${sdk.formatUsdc(lpAfter - lpBefore)} USDC (fee stays with remaining LPs)`);

console.log("\n⑦ Proof of Solvency");
{
  const [st, mk, bt] = await Promise.all([sdk.fetchVaultState(rpc), sdk.fetchAllMarkets(rpc), sdk.fetchAllBets(rpc)]);
  const r = verifySolvency({
    vault: st!.vault,
    balance: st!.balance,
    shareSupply: st!.shareSupply,
    markets: mk.map((m) => ({ address: String(m.address), data: m.data })),
    bets: bt.map((b) => ({ address: String(b.address), data: b.data })),
  });
  for (const c of r.checks.filter((c) => !c.pass)) console.log(`  ✗ ${c.label}: expected ${c.expected}, actual ${c.actual}`);
  ok(r.ok, `${r.passed}/${r.total} invariants hold, including parlay carry`);
}
console.log("\nALL GOOD ✅");
process.exit(0);
