// Stage one match for the demo video: load it to ~85% of its red line with a labelled
// "Simulated flow" bot wallet, so that on camera
//   - a hedge (the opposite side) frees a large share of the red line -> a visible netting rebate,
//   - one more bet on the loaded side is refused (RedLineExceeded 6014) with "Largest stake accepted now".
// A single fresh market can't show either: the app caps a single bet's payout at ~5% of TVL, far
// below a match's red line (~20% of TVL), and a small hedge frees too little of the line to matter.
//
//   bun scripts/stage-demo.ts               # picks a match (kick-off 3h-3d away, away odds 2.5-8)
//   bun scripts/stage-demo.ts <matchId> [0|1|2] [pct]   # force a match / side to load (0 home, 1 draw, 2 away) / target % of red line
//
// The bot key comes from solana/.keys/bots/bot1.json (the flow bot's first wallet, already labelled
// "Simulated flow" in the UI); start the keeper with FLOW_BOT=1 once before this so it exists.
import { createKeyPairSignerFromBytes, lamports } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { existsSync, readFileSync } from "node:fs";
import { CLUSTER, GOALFI_API, ROOT, loadSigner, makeClient } from "./env";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";
import { applyToMatrix, maxLoss, payoutFor, redLine, winMask } from "../../goalfi-frontend/src/solana/risk";

type Market = NonNullable<Awaited<ReturnType<typeof sdk.fetchMarket>>>;
const U = 1_000_000n;
const SIDE = ["Home Win", "Draw", "Away Win"];
const [argMatch, argSide, argPct] = process.argv.slice(2);
const TARGET_PCT = BigInt(argPct ?? 85);

const botPath = `${ROOT}.keys/bots/bot1.json`;
if (!existsSync(botPath)) throw new Error(`${botPath} not found: run the keeper with FLOW_BOT=1 once first`);
const bot = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(botPath, "utf8"))));
const B = makeClient(bot);
const rpc = B.rpc;
const now = Math.floor(Date.now() / 1000);

const odds = (m: Market, sel: number) => m.slots.find((s) => s.active && s.marketType === 0 && s.selection === sel)?.odds ?? 0;
const all = (await sdk.fetchAllMarkets(rpc)).map((x) => x.data).filter((m) => m.status === 0 && !sdk.isSandboxMarket(m.matchId));
let market: Market | undefined;
let side = Number(argSide ?? 2);
if (argMatch) {
  market = all.find((m) => m.matchId === BigInt(argMatch));
  if (!market) throw new Error(`match ${argMatch} is not an open on-chain market`);
} else {
  market = all
    .filter((m) => Number(m.kickoff) - now > 3 * 3600 && Number(m.kickoff) - now < 3 * 86_400)
    .filter((m) => odds(m, 2) >= 2_500 && odds(m, 2) <= 8_000 && odds(m, 0) > 0)
    .sort((a, b) => Number(a.kickoff - b.kickoff))[0];
  if (!market) throw new Error("no suitable open market (kick-off 3h-3d away, away odds 2.5-8); pass a matchId");
}
const o = BigInt(odds(market, side));
if (!o) throw new Error(`no 1X2 price for side ${side} on match ${market.matchId}`);

const v = (await sdk.fetchVaultState(rpc))!;
const secs = Number(market.kickoff) - now;
const limit = redLine(v.tvl, secs);
const target = (limit * TARGET_PCT) / 100n;
const mask = winMask(0, side, 0);
const lossAfter = (stake: bigint) => maxLoss(applyToMatrix([...market!.matrix], mask, stake, payoutFor(stake, o) - stake));

if (market.maxLoss >= target) {
  console.log(`match ${market.matchId} is already at ${sdk.formatUsdc(market.maxLoss)} / ${sdk.formatUsdc(limit)}; nothing to load`);
} else {
  // largest stake whose booking keeps the worst case at or under the target
  let lo = 0n, hi = 1_000_000n * U;
  while (hi - lo > U) {
    const mid = (lo + hi) / 2n;
    if (lossAfter(mid) <= target) lo = mid; else hi = mid;
  }
  const stake = (lo / U) * U;
  if (stake < U) throw new Error("this side cannot load the match towards the target (it hedges it); pick the other side");

  // fund the bot: SOL for fees/rent, test USDC from the program faucet (1,000 per instruction)
  if ((await rpc.getBalance(bot.address).send()).value < 50_000_000n) {
    const deployer = await loadSigner("deployer");
    await makeClient(deployer).sendTransaction([getTransferSolInstruction({ source: deployer, destination: bot.address, amount: lamports(200_000_000n) })]);
  }
  while ((await sdk.fetchTokenBalance(rpc, bot.address, sdk.USDC_MINT)) < stake) {
    await B.sendTransaction([...(await sdk.faucetIxs(bot)), ...(await sdk.faucetIxs(bot)), ...(await sdk.faucetIxs(bot))]);
  }
  await B.sendTransaction(
    (await sdk.placeBetIxs(bot, { matchId: market.matchId, marketType: 0, selectionIndex: side, line: 0, minOdds: Number(o) }, stake)).instructions,
  );
  console.log(`✓ Simulated flow bot ${bot.address.slice(0, 4)}… bet ${sdk.formatUsdc(stake)} USDC on ${SIDE[side]} @${Number(o) / 1000}`);
}

const after = (await sdk.fetchMarket(rpc, market.matchId))!;
const names = await fetch(`${GOALFI_API}/matches/${market.matchId}`)
  .then((r) => r.json())
  .then((j) => (j.data ?? j) as { homeTeam?: { name?: string } | string; awayTeam?: { name?: string } | string })
  .then((d) => [d.homeTeam, d.awayTeam].map((t) => (typeof t === "string" ? t : t?.name ?? "?")).join(" v "))
  .catch(() => `match ${market!.matchId}`);
const hedge = side === 2 ? 0 : 2;
console.log(`
Demo match (${CLUSTER}): ${names}  ·  fixture ${market.matchId}
  worst case ${sdk.formatUsdc(after.maxLoss)} / red line ${sdk.formatUsdc(limit)} USDC (${((Number(after.maxLoss) * 100) / Number(limit)).toFixed(0)}%)
  app:     http://127.0.0.1:8080/match?fixture=${market.matchId}   ·   Risk Room: /risk?market=${market.matchId}
  hedge:   ${SIDE[hedge]} @${odds(after, hedge) / 1000}, stake 500-1,000 -> "Reduces house risk" + netting rebate
  refusal: ${SIDE[side]} @${odds(after, side) / 1000}, stake the max -> "Will be refused on-chain (6014)" + "Use X"`);
process.exit(0);
