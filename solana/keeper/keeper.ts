// GoalFi keeper (oracle): bridges the GoalFi data platform onto Solana.
//
//   prices  : GoalFi pricing engine (Pinnacle de-vig/re-vig, Betfair lay shield, x1000 grid)
//             -> `update_odds` on each match's on-chain price board, every cycle
//   results : GoalFi regular-time result snapshot (90' + stoppage, discrepancy-gated)
//             -> `settle_market`, or `void_market` for CANC/ABD/PST/... fixtures
//   payouts : every open bet on a final market is cranked (`claim` / `settle_parlay`),
//             so winners are paid automatically without having to come back.
//
// Usage:
//   bun keeper/keeper.ts                    # loop forever (default 60s)
//   bun keeper/keeper.ts --once             # one cycle
//   bun keeper/keeper.ts settle <id> <h> <a>   # demo: force-settle a match at a score
//   bun keeper/keeper.ts void <id>             # demo: void a match
import { address as toAddress, lamports, type Instruction } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { CLUSTER, GOALFI_API, loadSigner, makeClient } from "../scripts/env";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";

const INTERVAL = Number(process.env.KEEPER_INTERVAL ?? 60) * 1000;
const DAYS_AHEAD = Number(process.env.KEEPER_DAYS ?? 3);
const MAX_LINES = 3;
const VOID_STATUSES = new Set(["CANC", "ABD", "AWD", "WO"]);
const FINAL_STATUSES = new Set(["FT", "AET", "PEN"]);

const oracle = await loadSigner("oracle");
const client = makeClient(oracle);
const rpc = client.rpc;

type ApiMatch = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  timestamp: number;
  status: { short: string };
  marketStatus?: "OPEN" | "SUSPENDED" | "CLOSED";
  bettingClosed?: boolean;
  regularTimeResultStatus?: "available" | "pending" | "non_standard" | "refund";
  regularTimeHomeScore?: number | null;
  regularTimeAwayScore?: number | null;
  markets?: {
    MATCH_ODDS_1X2?: { home: number; draw: number; away: number } | null;
    OVER_UNDER?: { over: number; under: number; line: string }[];
    HANDICAP?: { home: number; away: number; line: string }[];
  };
};

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function api<T>(path: string): Promise<T> {
  const res = await fetch(`${GOALFI_API}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return (await res.json()) as T;
}

function isHalfLine(milli: number) {
  return Math.abs(milli % 1000) === 500;
}

/** GoalFi pricing-engine markets -> on-chain price board entries. */
export function toPrices(m: ApiMatch) {
  const prices: { marketType: number; selection: number; line: number; odds: number }[] = [];
  const ok = (o: unknown): o is number => typeof o === "number" && o >= 1010 && o <= 100_000;
  const x = m.markets?.MATCH_ODDS_1X2;
  if (x && ok(x.home) && ok(x.draw) && ok(x.away)) {
    prices.push({ marketType: 0, selection: 0, line: 0, odds: x.home });
    prices.push({ marketType: 0, selection: 1, line: 0, odds: x.draw });
    prices.push({ marketType: 0, selection: 2, line: 0, odds: x.away });
  }
  for (const ou of (m.markets?.OVER_UNDER ?? []).slice(0, MAX_LINES)) {
    const line = Math.round(Number(ou.line) * 1000);
    if (!isHalfLine(line) || line <= 0 || !ok(ou.over) || !ok(ou.under)) continue;
    prices.push({ marketType: 1, selection: 0, line, odds: ou.over });
    prices.push({ marketType: 1, selection: 1, line, odds: ou.under });
  }
  for (const hc of (m.markets?.HANDICAP ?? []).slice(0, MAX_LINES)) {
    const line = Math.round(Number(hc.line) * 1000); // quoted from the home side
    if (!isHalfLine(line) || !ok(hc.home) || !ok(hc.away)) continue;
    prices.push({ marketType: 2, selection: 0, line, odds: hc.home });
    prices.push({ marketType: 2, selection: 1, line: -line, odds: hc.away }); // away pick carries the negated line
  }
  return prices;
}

async function send(ixs: Instruction[], label: string) {
  if (!ixs.length) return;
  try {
    const r = await client.sendTransaction(ixs);
    const sig = (r as { context?: { signature?: string } })?.context?.signature;
    log(`✓ ${label}`, sig ? sig.slice(0, 16) + "…" : "");
  } catch (e) {
    log(`✗ ${label}`, (e as Error).message?.slice(0, 200));
  }
}

async function syncPrices() {
  const now = Math.floor(Date.now() / 1000);
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10));
  const lists = await Promise.all(days.map((d) => api<{ matches: ApiMatch[] }>(`/matches?date=${d}&timezone=UTC`).catch(() => ({ matches: [] }))));
  const upcoming = lists.flatMap((l) => l.matches).filter((m) => m.status?.short === "NS" && m.timestamp > now + 120 && toPrices(m).length > 0);

  let created = 0;
  let priced = 0;
  const batch: Instruction[] = [];
  for (const m of upcoming) {
    const matchId = BigInt(m.id);
    const market = await sdk.fetchMarket(rpc, matchId);
    if (market && market.status >= 2) continue;
    if (!market) {
      await send([await sdk.getCreateMarketInstructionAsync({ oracle, matchId, kickoff: BigInt(m.timestamp) })], `create market ${m.id} ${m.homeTeam} v ${m.awayTeam}`);
      created++;
    }
    const open = m.marketStatus === "OPEN" && !m.bettingClosed;
    batch.push(
      await sdk.getUpdateOddsInstructionAsync({
        oracle,
        market: await sdk.marketAddress(matchId),
        prices: toPrices(m),
        status: open ? 0 : 1,
        kickoff: BigInt(m.timestamp),
      }),
    );
    priced++;
    if (batch.length === 3) await send(batch.splice(0), "update odds x3");
  }
  await send(batch.splice(0), `update odds x${batch.length}`);
  log(`prices: ${upcoming.length} upcoming matches from GoalFi API, ${created} markets created, ${priced} price boards pushed`);
}

async function settleFinished() {
  const markets = await sdk.fetchAllMarkets(rpc);
  const now = Math.floor(Date.now() / 1000);
  for (const { data: m } of markets) {
    if (m.status >= 2 || Number(m.kickoff) > now || sdk.isSandboxMarket(m.matchId)) continue;
    const match = await api<ApiMatch>(`/matches/${m.matchId}`).catch(() => null);
    if (!match) continue;
    const short = match.status?.short;
    const rt = match.regularTimeResultStatus;
    const marketAddr = await sdk.marketAddress(m.matchId);
    if (rt === "refund" || VOID_STATUSES.has(short) || (["PST", "SUSP", "INT"].includes(short) && now > Number(m.kickoff) + 86_400)) {
      await send([await sdk.getVoidMarketInstructionAsync({ oracle, vaultToken: await sdk.vaultTokenAddress(), market: marketAddr })], `void ${m.matchId} (${short})`);
    } else if (FINAL_STATUSES.has(short) && rt === "available" && match.regularTimeHomeScore != null && match.regularTimeAwayScore != null) {
      await settle(m.matchId, match.regularTimeHomeScore, match.regularTimeAwayScore);
    }
  }
}

async function settle(matchId: bigint, home: number, away: number) {
  await send(
    [await sdk.getSettleMarketInstructionAsync({ oracle, vaultToken: await sdk.vaultTokenAddress(), market: await sdk.marketAddress(matchId), home, away })],
    `settle ${matchId} ${home}-${away}`,
  );
}

async function crankPayouts() {
  const [bets, markets] = await Promise.all([sdk.fetchAllBets(rpc), sdk.fetchAllMarkets(rpc)]);
  const final = new Set(markets.filter((m) => m.data.status >= 2).map((m) => m.address));
  let n = 0;
  for (const { address, data: bet } of bets) {
    if (bet.status !== 0) continue;
    const legs = bet.legs.slice(0, bet.legCount);
    if (!legs.every((l) => final.has(l.market))) continue;
    await send(await sdk.claimIxs(oracle, address, bet), `payout ${bet.kind === 0 ? "single" : "parlay"} ${address.slice(0, 8)}…`);
    n++;
  }
  if (n) log(`payouts: cranked ${n} bets`);
}

async function cycle() {
  await syncPrices().catch((e) => log("prices error", e.message));
  await settleFinished().catch((e) => log("settle error", e.message));
  await crankPayouts().catch((e) => log("payout error", e.message));
  const v = await sdk.fetchVaultState(rpc);
  if (v) log(`vault: TVL ${sdk.formatUsdc(v.tvl)} | NAV ${v.nav.toFixed(4)} | util ${v.utilizationPct.toFixed(2)}% | reserve ${sdk.formatUsdc(v.vault.reserve)}`);
}

// ── Devnet gas station for the in-app Demo Wallet ─────────────────────────
// A first-time visitor gets 0.05 SOL (fees + bet-account rent) so they can try GoalFi without
// installing a wallet. Test SOL only; per-address cooldown; never on mainnet.
const GAS_PORT = Number(process.env.GAS_PORT ?? 8790);
const GAS_LAMPORTS = 50_000_000n;
const gasCooldown = new Map<string, number>();
function startGasStation() {
  const deployer = loadSigner("deployer");
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" };
  Bun.serve({
    port: GAS_PORT,
    async fetch(req) {
      if (req.method === "OPTIONS") return new Response(null, { headers: cors });
      if (new URL(req.url).pathname !== "/fund" || req.method !== "POST") return new Response("not found", { status: 404, headers: cors });
      try {
        const { address } = (await req.json()) as { address: string };
        const to = toAddress(address);
        const last = gasCooldown.get(to) ?? 0;
        if (Date.now() - last < 10 * 60_000) return Response.json({ ok: false, reason: "cooldown" }, { status: 429, headers: cors });
        const bal = await rpc.getBalance(to).send();
        if (bal.value >= 20_000_000n) return Response.json({ ok: true, funded: false }, { headers: cors });
        gasCooldown.set(to, Date.now());
        const d = await deployer;
        const c = makeClient(d);
        await c.sendTransaction([getTransferSolInstruction({ source: d, destination: to, amount: lamports(GAS_LAMPORTS) })]);
        log(`⛽ gas station: 0.05 SOL -> ${to.slice(0, 8)}…`);
        return Response.json({ ok: true, funded: true }, { headers: cors });
      } catch (e) {
        return Response.json({ ok: false, reason: (e as Error).message }, { status: 400, headers: cors });
      }
    },
  });
  log(`⛽ gas station listening on :${GAS_PORT}`);
}

const [cmd, ...args] = process.argv.slice(2);
log(`GoalFi keeper on ${CLUSTER} · oracle ${oracle.address} · API ${GOALFI_API}`);
if (cmd === "settle") {
  await settle(BigInt(args[0]), Number(args[1]), Number(args[2]));
  await crankPayouts();
} else if (cmd === "void") {
  await send([await sdk.getVoidMarketInstructionAsync({ oracle, vaultToken: await sdk.vaultTokenAddress(), market: await sdk.marketAddress(args[0]) })], `void ${args[0]}`);
  await crankPayouts();
} else if (cmd === "--once") {
  await cycle();
} else {
  startGasStation();
  for (;;) {
    await cycle();
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
}
process.exit(0);
