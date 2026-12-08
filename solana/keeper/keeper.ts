// GoalFi keeper (oracle): bridges the GoalFi data platform onto Solana.
//
//   prices  : GoalFi pricing engine (Pinnacle de-vig/re-vig, Betfair lay shield, x1000 grid)
//             -> `update_odds` on each match's on-chain price board, every cycle
//   results : GoalFi regular-time result snapshot (90' + stoppage)
//             -> `settle_market`, or `void_market`: CANC at once; PST/SUSP/INT/ABD/AWD/WO 24h after
//             kick-off (the backend's anomaly rule), or whenever the API marks the result as a refund
//   payouts : every open bet on a final market is cranked (`claim` / `settle_parlay`),
//             so winners are paid automatically without having to come back.
//
// Usage:
//   bun keeper/keeper.ts                    # loop forever (default 60s) + GET /health + gas station
//   FLOW_BOT=1 bun keeper/keeper.ts         # also run the market-flow simulator (keeper/flowbot.ts)
//   bun keeper/keeper.ts --once             # one cycle
//   bun keeper/keeper.ts settle <id> <h> <a>   # demo: force-settle a match at a score
//   bun keeper/keeper.ts void <id>             # demo: void a match
import { address as toAddress, generateKeyPairSigner, lamports, type Instruction } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { CLUSTER, GOALFI_API, RPC_URL, hasEnvKey, loadSigner, makeClient } from "../scripts/env";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";

const INTERVAL = Number(process.env.KEEPER_INTERVAL ?? 60) * 1000;
const DAYS_AHEAD = Number(process.env.KEEPER_DAYS ?? 3);
const MAX_LINES = 3;
// Keep the book small (e.g. a hackathon demo on a rate-limited RPC): only the N soonest upcoming fixtures get
// a market. Markets already on-chain keep being priced (their rent is paid). KEEPER_MATCHES=id,id pins fixtures.
const MAX_MATCHES = Number(process.env.KEEPER_MAX_MATCHES ?? 0);
const PINNED = new Set((process.env.KEEPER_MATCHES ?? "").split(",").map((s) => s.trim()).filter(Boolean));
// Same as the backend (match-anomaly.constants): only CANC voids at once, the rest after 24h.
const VOID_STATUSES = new Set(["CANC"]);
const VOID_AFTER_24H = new Set(["PST", "SUSP", "INT", "ABD", "AWD", "WO"]);
const FINAL_STATUSES = new Set(["FT", "AET", "PEN"]);

// No oracle key (the oracle still runs on a teammate's machine): serve only the gas station and the flow bot.
// Setting ORACLE_KEY turns the price / settle / payout loop on. Never run two keepers with the same oracle key.
const oracleKey = await loadSigner("oracle").catch(() => null);
const ORACLE_ON = !!oracleKey;
const oracle = oracleKey ?? (await generateKeyPairSigner());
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

/**
 * The board has room for MAX_LINES lines per market. The API lists lines in ascending order (it can
 * return 4-5 O/U lines), so taking the first three would push 0.5/1.5/2.5 instead of the main lines.
 * Keep the most balanced lines (closest to even money), in their original order.
 */
function mainLines<T>(lines: T[], odds: (l: T) => [unknown, unknown]): T[] {
  if (lines.length <= MAX_LINES) return lines;
  const skew = (l: T) => {
    const [a, b] = odds(l).map(Number);
    return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 ? Math.abs(Math.log(a / b)) : Infinity;
  };
  const keep = new Set([...lines].sort((x, y) => skew(x) - skew(y)).slice(0, MAX_LINES));
  return lines.filter((l) => keep.has(l));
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
  for (const ou of mainLines(m.markets?.OVER_UNDER ?? [], (l) => [l.over, l.under])) {
    const line = Math.round(Number(ou.line) * 1000);
    if (!isHalfLine(line) || line <= 0 || !ok(ou.over) || !ok(ou.under)) continue;
    prices.push({ marketType: 1, selection: 0, line, odds: ou.over });
    prices.push({ marketType: 1, selection: 1, line, odds: ou.under });
  }
  for (const hc of mainLines(m.markets?.HANDICAP ?? [], (l) => [l.home, l.away])) {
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
  const listed = lists.flatMap((l) => l.matches).filter((m) => m.status?.short === "NS" && m.timestamp > now + 120 && toPrices(m).length > 0);
  // one getProgramAccounts per cycle instead of one getAccountInfo per fixture
  const onchain = new Map((await sdk.fetchAllMarkets(rpc)).map((x) => [x.data.matchId, x.data]));
  let upcoming = listed;
  if (PINNED.size || MAX_MATCHES > 0) {
    const byKickoff = [...listed].sort((a, b) => a.timestamp - b.timestamp);
    const keep = byKickoff.filter((m) => onchain.has(BigInt(m.id)) || PINNED.has(String(m.id)));
    const room = Math.max(0, MAX_MATCHES - keep.length);
    upcoming = [...keep, ...byKickoff.filter((m) => !keep.includes(m)).slice(0, room)];
  }

  let created = 0;
  let priced = 0;
  const batch: Instruction[] = [];
  for (const m of upcoming) {
    const matchId = BigInt(m.id);
    const market = onchain.get(matchId);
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
    if (rt === "refund" || VOID_STATUSES.has(short) || (VOID_AFTER_24H.has(short) && now > Number(m.kickoff) + 86_400)) {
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

const health = { startedAt: Date.now(), lastCycleAt: 0, lastCycleMs: 0, cycles: 0, lastError: null as string | null };

async function cycle() {
  const t0 = Date.now();
  let err: string | null = null;
  const guard = (name: string) => (e: Error) => {
    err = `${name}: ${e.message?.slice(0, 160)}`;
    log(`${name} error`, e.message);
  };
  await syncPrices().catch(guard("prices"));
  await settleFinished().catch(guard("settle"));
  await crankPayouts().catch(guard("payout"));
  try {
    const v = await sdk.fetchVaultState(rpc);
    if (v) log(`vault: TVL ${sdk.formatUsdc(v.tvl)} | NAV ${v.nav.toFixed(4)} | util ${v.utilizationPct.toFixed(2)}% | reserve ${sdk.formatUsdc(v.vault.reserve)}`);
  } catch (e) {
    guard("vault")(e as Error);
  }
  health.cycles++;
  health.lastCycleMs = Date.now() - t0;
  health.lastError = err;
  // a cycle that only failed on RPC/API errors still counts as "alive"; /health reports lastError
  health.lastCycleAt = Date.now();
}

// ── HTTP: GET /health + devnet gas station (POST /fund) ───────────────────
// A first-time visitor gets a little SOL (fees + bet-account rent) so they can try GoalFi without
// installing a wallet. Test SOL only; never enable on mainnet. Abuse limits (all env-tunable):
//   per pubkey : 1 funding / GAS_COOLDOWN_MIN minutes, and only if its balance is below GAS_LOW_SOL (0.02); a wallet below that re-funds even inside the cooldown (15 s floor)
//   per IP     : GAS_PER_IP_DAY fundings / 24h
//   global     : GAS_DAILY_CAP_SOL SOL / 24h, and never below GAS_MIN_SPONSOR_SOL left in the sponsor
const env = process.env;
const GAS_PORT = Number(env.GAS_STATION_PORT ?? env.GAS_PORT ?? 8790);
const HOST = env.HOST ?? "0.0.0.0";
const GAS_ENABLED = env.GAS_STATION !== "0";
const GAS_LAMPORTS = BigInt(Math.round(Number(env.GAS_FUND_SOL ?? 0.2) * 1e9));
const GAS_LOW_LAMPORTS = BigInt(Math.round(Number(env.GAS_LOW_SOL ?? 0.02) * 1e9)); // below this a wallet may re-fund inside the cooldown
const GAS_MIN_GAP_MS = 15_000; // anti-spam floor between two fundings of the same pubkey
const GAS_PER_IP_DAY = Number(env.GAS_PER_IP_DAY ?? (CLUSTER === "devnet" ? 5 : 50));
const GAS_DAILY_CAP = BigInt(Math.round(Number(env.GAS_DAILY_CAP_SOL ?? (CLUSTER === "devnet" ? 5 : 1000)) * 1e9));
const GAS_MIN_SPONSOR = BigInt(Math.round(Number(env.GAS_MIN_SPONSOR_SOL ?? (CLUSTER === "devnet" ? 2 : 1)) * 1e9));
const TRUST_PROXY = env.TRUST_PROXY === "1"; // read the client IP from CF-Connecting-IP / X-Forwarded-For
const ALLOWED_ORIGINS = (env.CORS_ORIGINS ?? "https://goalfi.fulinlabs.com").split(",").map((o) => o.trim()).filter(Boolean);
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const allowOrigin = (o: string | null) => (o && (ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(o) || (CLUSTER === "localnet" && LOCAL_ORIGIN.test(o))) ? o : null);

const gasByPubkey = new Map<string, number>();
const gasByIp = new Map<string, number[]>();
let gasWindow: { at: number; lamports: bigint }[] = [];

function startServer() {
  const sponsorName = hasEnvKey("sponsor") ? "sponsor" : "deployer";
  const sponsorP = GAS_ENABLED ? loadSigner(sponsorName) : null;
  Bun.serve({
    port: GAS_PORT,
    hostname: HOST,
    async fetch(req, server) {
      const url = new URL(req.url);
      const origin = allowOrigin(req.headers.get("origin"));
      const cors: Record<string, string> = {
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        vary: "origin",
        ...(origin ? { "access-control-allow-origin": origin } : {}),
      };
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (url.pathname === "/health" && req.method === "GET") {
        const now = Date.now();
        const age = health.lastCycleAt ? Math.round((now - health.lastCycleAt) / 1000) : null;
        const stale = !ORACLE_ON ? false : age === null ? now - health.startedAt > 3 * INTERVAL : age > (INTERVAL / 1000) * 3 + 60;
        return Response.json(
          {
            ok: !stale,
            cluster: CLUSTER,
            oracle: ORACLE_ON ? oracle.address : null,
            uptimeSec: Math.round((now - health.startedAt) / 1000),
            lastCycleAt: health.lastCycleAt ? new Date(health.lastCycleAt).toISOString() : null,
            lastCycleAgeSec: age,
            lastCycleMs: health.lastCycleMs,
            cycles: health.cycles,
            lastError: health.lastError,
            gasStation: GAS_ENABLED,
          },
          { status: stale ? 503 : 200, headers: cors },
        );
      }
      if (!GAS_ENABLED || url.pathname !== "/fund" || req.method !== "POST") return new Response("not found", { status: 404, headers: cors });
      const deny = (status: number, reason: string) => Response.json({ ok: false, reason }, { status, headers: cors });
      try {
        const ip = (TRUST_PROXY ? req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() : null) ?? server.requestIP(req)?.address ?? "unknown";
        const text = await req.text();
        if (text.length > 512) return deny(413, "body too large");
        const { address } = JSON.parse(text) as { address: string };
        const to = toAddress(address);
        const now = Date.now();
        const last = gasByPubkey.get(to) ?? 0;
        if (now - last < GAS_MIN_GAP_MS) return deny(429, "cooldown");
        const bal = await rpc.getBalance(to).send();
        if (bal.value >= GAS_LOW_LAMPORTS) return Response.json({ ok: true, funded: false }, { headers: cors });
        // a funded-but-nearly-empty wallet may re-fund within the cooldown; per-IP and global caps still apply
        const ipHits = (gasByIp.get(ip) ?? []).filter((t) => now - t < 86_400_000);
        if (ipHits.length >= GAS_PER_IP_DAY) return deny(429, "ip limit");
        gasWindow = gasWindow.filter((g) => now - g.at < 86_400_000);
        if (gasWindow.reduce((a, g) => a + g.lamports, 0n) + GAS_LAMPORTS > GAS_DAILY_CAP) return deny(429, "daily sponsor cap reached");
        const sponsor = await sponsorP!;
        const sBal = await rpc.getBalance(sponsor.address).send();
        if (sBal.value < GAS_MIN_SPONSOR + GAS_LAMPORTS) return deny(503, "sponsor low");
        // reserve the slot before sending so concurrent requests cannot overshoot the limits
        gasByPubkey.set(to, now);
        ipHits.push(now);
        gasByIp.set(ip, ipHits);
        gasWindow.push({ at: now, lamports: GAS_LAMPORTS });
        await makeClient(sponsor).sendTransaction([getTransferSolInstruction({ source: sponsor, destination: to, amount: lamports(GAS_LAMPORTS) })]);
        log(`gas station: ${Number(GAS_LAMPORTS) / 1e9} SOL -> ${to.slice(0, 8)}… (${ip})`);
        return Response.json({ ok: true, funded: true }, { headers: cors });
      } catch (e) {
        return deny(400, (e as Error).message?.slice(0, 120) ?? "bad request");
      }
    },
  });
  log(`http on ${HOST}:${GAS_PORT}  GET /health${GAS_ENABLED ? "  POST /fund" : ""}  cors: ${ALLOWED_ORIGINS.join(",")}${CLUSTER === "localnet" ? " + localhost" : ""}`);
}

const [cmd, ...args] = process.argv.slice(2);
log(`GoalFi keeper on ${CLUSTER} (${new URL(RPC_URL).host}) · oracle ${ORACLE_ON ? oracle.address : "off (no ORACLE_KEY)"} · API ${GOALFI_API}`);
if (cmd === "settle") {
  await settle(BigInt(args[0]), Number(args[1]), Number(args[2]));
  await crankPayouts();
} else if (cmd === "void") {
  await send([await sdk.getVoidMarketInstructionAsync({ oracle, vaultToken: await sdk.vaultTokenAddress(), market: await sdk.marketAddress(args[0]) })], `void ${args[0]}`);
  await crankPayouts();
} else if (cmd === "--once") {
  await cycle();
} else {
  startServer();
  if (env.FLOW_BOT === "1") {
    const { runFlowBot } = await import("./flowbot");
    runFlowBot().catch((e) => log("flow bot crashed", e.message));
  }
  if (!ORACLE_ON) {
    log("oracle loop off: gas station and flow bot only");
    await new Promise(() => {});
  }
  for (;;) {
    await cycle();
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
}
process.exit(0);
