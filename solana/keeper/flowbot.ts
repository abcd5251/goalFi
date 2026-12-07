// GoalFi flow bot: a clearly labelled "market flow simulator".
//
// Small bot wallets place REAL on-chain bets (test USDC) on upcoming fixtures so the Risk Room is
// alive: sometimes the bet takes the side that nets the book (lowers the match's worst case),
// sometimes it piles onto the current exposure, occasionally it is a 2-3 leg parlay.
// Every bet is pre-checked with the TS mirror of the program's risk math (risk.ts `wouldAccept*`),
// so red-line refusals (6014) are avoided; if one still happens it is logged, not fatal.
// Bot pubkeys are written to goalfi-frontend/public/flowbots.json so the UI can label them.
//
//   bun keeper/flowbot.ts            # loop forever (45-90s jitter)
//   bun keeper/flowbot.ts --once     # one tick
//   FLOW_BOT=1 bun keeper/keeper.ts  # run inside the keeper process
//
// Env: FLOW_BOTS (4) · FLOW_MIN_SEC (45) · FLOW_MAX_SEC (90) · FLOW_MIN_USDC (5) · FLOW_MAX_USDC (60)
//      FLOW_DAILY_CAP_USDC (1500 per bot) · FLOW_PARLAY_PCT (12) · FLOW_NET_PCT (50)
//      FLOW_MIN_KICKOFF_MIN (30) · FLOW_BOT_DIR (solana/.keys/bots) · FLOW_OUT (frontend/public/flowbots.json)
import { generateKeyPairSigner, createKeyPairSignerFromBytes, lamports, type KeyPairSigner } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CLUSTER, ROOT, loadSigner, makeClient } from "../scripts/env";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";
import { combinedOdds, wouldAccept, wouldAcceptParlay, maxAcceptedStake, type LegInput } from "../../goalfi-frontend/src/solana/risk";

const env = process.env;
const N_BOTS = Math.max(1, Math.min(8, Number(env.FLOW_BOTS ?? 4)));
const MIN_SEC = Number(env.FLOW_MIN_SEC ?? 45);
const MAX_SEC = Math.max(MIN_SEC, Number(env.FLOW_MAX_SEC ?? 90));
const MIN_USDC = Number(env.FLOW_MIN_USDC ?? 5);
const MAX_USDC = Number(env.FLOW_MAX_USDC ?? 60);
const DAILY_CAP = BigInt(Math.round(Number(env.FLOW_DAILY_CAP_USDC ?? 1500) * 1e6));
const PARLAY_PCT = Number(env.FLOW_PARLAY_PCT ?? 12);
const NET_PCT = Number(env.FLOW_NET_PCT ?? 50);
const MIN_KICKOFF_SEC = Number(env.FLOW_MIN_KICKOFF_MIN ?? 30) * 60;
const BOT_DIR = (env.FLOW_BOT_DIR ?? `${ROOT}.keys/bots`).replace(/\/?$/, "/");
const OUT = env.FLOW_OUT ?? new URL("../../goalfi-frontend/public/flowbots.json", import.meta.url).pathname;
const STATE_FILE = `${BOT_DIR}state.json`;
const BOT_SOL = 100_000_000n; // top-up level
const U = 1_000_000n;

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), "[flow]", ...a);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

type Bot = { name: string; signer: KeyPairSigner; client: ReturnType<typeof makeClient> };
type State = Record<string, { day: string; spent: string; bets: number }>;

function loadState(): State {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function saveState(s: State) {
  try {
    writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
  } catch {}
}

async function loadBots(): Promise<Bot[]> {
  mkdirSync(BOT_DIR, { recursive: true });
  const bots: Bot[] = [];
  for (let i = 1; i <= N_BOTS; i++) {
    const path = `${BOT_DIR}bot${i}.json`;
    let signer: KeyPairSigner;
    if (existsSync(path)) {
      signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, "utf8"))));
    } else {
      signer = await generateKeyPairSigner(true); // extractable so we can persist it
      const seed = new Uint8Array(await crypto.subtle.exportKey("pkcs8", signer.keyPair.privateKey)).slice(-32);
      const pub = new Uint8Array(await crypto.subtle.exportKey("raw", signer.keyPair.publicKey));
      writeFileSync(path, JSON.stringify([...seed, ...pub]), { mode: 0o600 });
      log(`created bot${i} ${signer.address}`);
    }
    bots.push({ name: `flowbot-${i}`, signer, client: makeClient(signer) });
  }
  mkdirSync(new URL(".", `file://${OUT}`).pathname, { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        label: "Simulated flow",
        note: "Market flow simulator: these wallets place small automated bets with test USDC so the Risk Room has live flow.",
        cluster: CLUSTER,
        wallets: bots.map((b) => b.signer.address),
        bots: bots.map((b) => ({ name: b.name, address: b.signer.address })),
      },
      null,
      2,
    ) + "\n",
  );
  return bots;
}

const sigOf = (r: unknown) => (r as { context?: { signature?: string } })?.context?.signature ?? "";

/** Keep a bot supplied with SOL (rent + fees) and test USDC. */
async function topUp(bot: Bot, rpc: sdk.GoalFiRpc, sponsor: KeyPairSigner) {
  const bal = (await rpc.getBalance(bot.signer.address).send()).value;
  if (bal < 30_000_000n) {
    try {
      await makeClient(sponsor).sendTransaction([getTransferSolInstruction({ source: sponsor, destination: bot.signer.address, amount: lamports(BOT_SOL) })]);
      log(`${bot.name} funded 0.1 SOL from ${sponsor.address.slice(0, 6)}…`);
    } catch (e) {
      if (CLUSTER === "localnet") await rpc.requestAirdrop(bot.signer.address, lamports(1_000_000_000n)).send().catch(() => {});
      else throw e;
    }
  }
  const usdc = await sdk.fetchTokenBalance(rpc, bot.signer.address, sdk.USDC_MINT);
  if (usdc < 200n * U) {
    await bot.client.sendTransaction([...(await sdk.faucetIxs(bot.signer)), ...(await sdk.faucetIxs(bot.signer))]);
    log(`${bot.name} faucet +2000 test USDC`);
  }
}

type Slot = { marketType: number; selection: number; line: number; odds: number; active: boolean };
type Mkt = Awaited<ReturnType<typeof sdk.fetchAllMarkets>>[number];
const toLeg = (m: Mkt["data"], s: Slot, secs: number): LegInput => ({
  marketType: s.marketType,
  selection: s.selection,
  line: s.line,
  odds: BigInt(s.odds),
  matrix: m.matrix,
  oldLoss: m.maxLoss,
  secsToKickoff: secs,
});

function stakeUsdc(cap: bigint): bigint {
  const v = BigInt(Math.round(rnd(MIN_USDC, MAX_USDC))) * U;
  return v > cap ? cap : v;
}

async function placeSingle(bot: Bot, m: Mkt, vault: NonNullable<Awaited<ReturnType<typeof sdk.fetchVaultState>>>, left: bigint): Promise<bigint> {
  const secs = Number(m.data.kickoff) - Math.floor(Date.now() / 1000);
  const slots = (m.data.slots as Slot[]).filter((s) => s.active && s.odds >= 1010);
  if (!slots.length) return 0n;
  const want = stakeUsdc(left);
  const decide = (s: Slot) => (stake: bigint) => wouldAccept({ leg: toLeg(m.data, s, secs), stake, tvl: vault.tvl, locked: vault.vault.locked });
  const cands = slots
    .map((s) => ({ s, d: decide(s)(want) }))
    .map((c) => ({ ...c, kind: c.d.kind }));
  const reducers = cands.filter((c) => c.kind === "reduces");
  const accepted = cands.filter((c) => c.d.accepted);
  // "net": take the side that lowers the worst case; "concentrate": stack onto a random accepted side
  const chosen = Math.random() * 100 < NET_PCT && reducers.length ? pick(reducers) : accepted.length ? pick(accepted) : null;
  let stake = want;
  let slot: Slot;
  if (chosen) slot = chosen.s;
  else {
    // everything refused at this stake: shrink on a random slot, else give up on this market
    slot = pick(slots);
    stake = maxAcceptedStake(decide(slot), want);
    if (stake < MIN_USDC * Number(U) / 2) return 0n;
  }
  const mode = chosen?.kind === "reduces" ? "nets" : "adds";
  const sel = { matchId: m.data.matchId, marketType: slot.marketType, selectionIndex: slot.selection, line: slot.line, minOdds: slot.odds };
  const { instructions } = await sdk.placeBetIxs(bot.signer, sel, stake);
  try {
    const r = await bot.client.sendTransaction(instructions);
    log(`${bot.name} single #${m.data.matchId} ${["1X2", "O/U", "AH"][slot.marketType]} sel${slot.selection} line ${slot.line / 1000} @${(slot.odds / 1000).toFixed(2)} stake ${sdk.formatUsdc(stake)} (${mode} risk) sig ${sigOf(r)}`);
    return stake;
  } catch (e) {
    log(`${bot.name} single #${m.data.matchId} refused: code ${sdk.programErrorCode(e) ?? "?"} ${sdk.friendlyError(e)}`);
    return 0n;
  }
}

async function placeParlay(bot: Bot, ms: Mkt[], vault: NonNullable<Awaited<ReturnType<typeof sdk.fetchVaultState>>>, left: bigint): Promise<bigint> {
  const n = Math.random() < 0.7 ? 2 : 3;
  if (ms.length < n) return 0n;
  const now = Math.floor(Date.now() / 1000);
  const chosen = [...ms].sort(() => Math.random() - 0.5).slice(0, n);
  const legs: { sel: sdk.Selection; leg: LegInput }[] = [];
  for (const m of chosen) {
    // favour 1X2 legs and keep odds modest so the combined price stays well under the caps
    const slots = (m.data.slots as Slot[]).filter((s) => s.active && s.odds >= 1010 && s.odds <= 3500);
    const s1x2 = slots.filter((s) => s.marketType === 0);
    const s = pick(Math.random() < 0.6 && s1x2.length ? s1x2 : slots.length ? slots : []);
    if (!s) return 0n;
    legs.push({
      sel: { matchId: m.data.matchId, marketType: s.marketType, selectionIndex: s.selection, line: s.line, minOdds: s.odds },
      leg: toLeg(m.data, s, Number(m.data.kickoff) - now),
    });
  }
  let stake = BigInt(Math.round(rnd(MIN_USDC, Math.min(MAX_USDC / 2, 25)))) * U;
  if (stake > left) stake = left;
  const decide = (st: bigint) => wouldAcceptParlay({ legs: legs.map((l) => l.leg), stake: st, tvl: vault.tvl, locked: vault.vault.locked });
  stake = maxAcceptedStake(decide, stake);
  if (stake < 2n * U) return 0n;
  const comb = combinedOdds(legs.map((l) => l.sel.minOdds));
  const { instructions } = await sdk.placeParlayIxs(bot.signer, legs.map((l) => l.sel), stake, BigInt(comb));
  try {
    const r = await bot.client.sendTransaction(instructions);
    log(`${bot.name} PARLAY x${n} [${legs.map((l) => `#${l.sel.matchId}`).join(",")}] @${(comb / 1000).toFixed(2)} stake ${sdk.formatUsdc(stake)} sig ${sigOf(r)}`);
    return stake;
  } catch (e) {
    log(`${bot.name} parlay refused: code ${sdk.programErrorCode(e) ?? "?"} ${sdk.friendlyError(e)}`);
    return 0n;
  }
}

export async function runFlowBot(opts: { once?: boolean } = {}) {
  const sponsor = await loadSigner(process.env.SPONSOR_KEY || process.env.SPONSOR_KEYPATH ? "sponsor" : "deployer");
  const rpc = makeClient(sponsor).rpc;
  const bots = await loadBots();
  log(`SIMULATED FLOW on ${CLUSTER}: ${bots.length} bots, ${MIN_USDC}-${MAX_USDC} USDC bets, ${Number(DAILY_CAP / U)} USDC/day cap each, labels -> ${OUT}`);
  for (const b of bots) log(`  ${b.name} ${b.signer.address}`);
  const state = loadState();
  let backoff = 0;

  const tick = async () => {
    const [vault, markets] = await Promise.all([sdk.fetchVaultState(rpc), sdk.fetchAllMarkets(rpc)]);
    if (!vault || vault.vault.paused) return log("vault missing or paused, skipping");
    const now = Math.floor(Date.now() / 1000);
    const fresh = Number(vault.vault.maxOddsAge) - 120;
    const open = markets.filter(
      (m) =>
        m.data.status === 0 &&
        !sdk.isSandboxMarket(m.data.matchId) &&
        Number(m.data.kickoff) - now > MIN_KICKOFF_SEC &&
        now - Number(m.data.oddsUpdatedAt) < fresh &&
        m.data.slots.some((s) => s.active && s.odds > 0),
    );
    if (!open.length) return log(`no eligible markets (${markets.length} total)`);

    // bots that still have budget today
    const eligible = bots.filter((b) => {
      const st = (state[b.name] ??= { day: today(), spent: "0", bets: 0 });
      if (st.day !== today()) Object.assign(st, { day: today(), spent: "0", bets: 0 });
      return BigInt(st.spent) < DAILY_CAP;
    });
    if (!eligible.length) return log("all bots hit their daily cap");
    const bot = pick(eligible);
    const st = state[bot.name];
    await topUp(bot, rpc, sponsor);
    const left = DAILY_CAP - BigInt(st.spent);
    const spent =
      Math.random() * 100 < PARLAY_PCT && open.length >= 2
        ? await placeParlay(bot, open, vault, left)
        : await placeSingle(bot, pick(open), vault, left);
    if (spent > 0n) {
      st.spent = (BigInt(st.spent) + spent).toString();
      st.bets++;
      saveState(state);
    }
  };

  for (;;) {
    try {
      await tick();
      backoff = 0;
    } catch (e) {
      backoff = Math.min(backoff ? backoff * 2 : 15, 300);
      log(`tick failed (retry in +${backoff}s): ${(e as Error).message?.slice(0, 160)}`);
    }
    if (opts.once) return;
    await sleep((rnd(MIN_SEC, MAX_SEC) + backoff) * 1000);
  }
}

if (import.meta.main) {
  const once = process.argv.includes("--once");
  await runFlowBot({ once });
  if (once) process.exit(0);
}
