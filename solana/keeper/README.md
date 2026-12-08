# GoalFi keeper, gas station and flow bot

One Bun process (`bun keeper/keeper.ts`) that:
- pushes GoalFi pricing-engine odds on-chain every cycle, creates markets, settles/voids finished fixtures, cranks payouts;
- serves `GET /health` and (devnet only) the demo-wallet gas station `POST /fund`;
- optionally runs the flow bot (`FLOW_BOT=1`), a clearly labelled market-flow simulator.

## Run

```bash
bun keeper/keeper.ts                         # loop (KEEPER_INTERVAL s) + http
bun keeper/keeper.ts --once                  # one cycle
bun keeper/keeper.ts settle <matchId> <h> <a> | void <matchId>   # demo helpers
FLOW_BOT=1 bun keeper/keeper.ts              # + flow bot inside the same process
bun keeper/flowbot.ts [--once]               # flow bot alone
bun --env-file=.env.devnet keeper/keeper.ts  # env from a file (Bun also auto-loads .env in cwd)
```

## Env vars

| var | default | meaning |
|---|---|---|
| `CLUSTER` | `localnet` | `localnet` or `devnet` (also picks `.keys/usdc-mint-<cluster>.json`) |
| `RPC_URL`, `WS_URL` | cluster defaults | custom RPC (Helius etc.) |
| `PUBLIC_RPC_URL` | = `RPC_URL` | what `setup.ts` writes to the (public) `deployment.json`; set it if `RPC_URL` has an API key |
| `ORACLE_KEY` / `ORACLE_KEYPATH` | `.keys/oracle.json` | oracle secret: JSON byte array or base58 (64 bytes), or a keypair file |
| `DEPLOYER_KEY` / `DEPLOYER_KEYPATH` | `.keys/deployer.json` | deployer (setup, gas-station sponsor fallback) |
| `SPONSOR_KEY` / `SPONSOR_KEYPATH` | deployer | dedicated gas-station funder (recommended on a VPS) |
| `KEYS_DIR` | `solana/.keys` | directory for `<name>.json` keys |
| `GOALFI_API` | dev.goalfi.io | GoalFi data API |
| `KEEPER_INTERVAL` / `KEEPER_DAYS` | 60 / 3 | cycle seconds / days of fixtures to list |
| `HOST` | `0.0.0.0` | bind address (use `127.0.0.1` behind a reverse proxy) |
| `GAS_STATION_PORT` | 8790 (`GAS_PORT` still works) | http port |
| `CORS_ORIGINS` | `https://goalfi.fulinlabs.com` | comma list, `*` allowed; localhost origins always allowed on localnet |
| `GAS_STATION` | on | `0` disables `/fund` |
| `GAS_FUND_SOL` | 0.05 | SOL per funding |
| `GAS_COOLDOWN_MIN` | 60 | per-pubkey cooldown |
| `GAS_PER_IP_DAY` | 3 | fundings per IP per 24h |
| `GAS_DAILY_CAP_SOL` | 5 devnet / 1000 localnet | global sponsor budget per 24h |
| `GAS_MIN_SPONSOR_SOL` | 2 devnet / 1 localnet | refuse when sponsor balance would fall below this |
| `TRUST_PROXY` | off | `1` = take client IP from `CF-Connecting-IP` / `X-Forwarded-For` |
| `FLOW_BOT` | off | `1` = run the flow bot in the keeper process |

Flow bot: `FLOW_BOTS` 4, `FLOW_MIN_SEC`/`FLOW_MAX_SEC` 45/90, `FLOW_MIN_USDC`/`FLOW_MAX_USDC` 5/60,
`FLOW_DAILY_CAP_USDC` 1500 per bot, `FLOW_PARLAY_PCT` 12, `FLOW_NET_PCT` 50 (chance a bet takes the
risk-netting side), `FLOW_MIN_KICKOFF_MIN` 30, `FLOW_BOT_DIR` (`solana/.keys/bots`), `FLOW_OUT`.

## Endpoints

- `GET /health` -> `{ ok, cluster, oracle, uptimeSec, lastCycleAt, lastCycleAgeSec, cycles, lastError, gasStation }`;
  HTTP 503 when no cycle finished for ~3 intervals.
- `POST /fund {"address": "<pubkey>"}` -> `{ ok, funded }` (429 on cooldown / IP limit / daily cap, 503 sponsor low).

## Flow bot ("Simulated flow")

3-4 bot wallets (keys in `.keys/bots/`, auto-created, SOL from the sponsor/airdrop, test USDC from the program
faucet) place small real bets every 45-90 s (jittered) on open markets with kickoff more than 30 min away:
1X2, O/U and handicap, sometimes on the side that nets the book, sometimes piling onto it, and
occasional 2-3 leg parlays. Each bet is pre-checked with the TS risk mirror (`risk.ts`), so the red line (6014)
is not hit on purpose; any refusal is logged. Every bet logs its tx signature. Per-bot daily cap, backoff on RPC errors.
Bot pubkeys are written to `goalfi-frontend/public/flowbots.json` (`{label: "Simulated flow", wallets: [...]}`).

## Deploy on devnet (VPS)

```bash
export PATH=$HOME/.local/share/solana/install/active_release/bin:$PATH
cd solana
# 1. build as SBPF v3 (devnet only accepts v3, SIMD-0500; cargo-build-sbf from Agave 3.1 + platform-tools v1.58)
cargo-build-sbf --tools-version v1.58 --arch v3 --manifest-path programs/goalfi_vault/Cargo.toml --sbf-out-dir target/deploy
# 2. deploy. .so is ~394 KB; with max-len 500000 the program data rent on devnet was 1.29 SOL (the buffer is
#    refunded; close a failed deploy's buffer with `solana program close <buffer>`). Fund the deployer first.
solana program deploy target/deploy/goalfi_vault.so --program-id .keys/program.json -u devnet --max-len 500000
# 3. bootstrap: mock USDC mint, vault, LP seed (25k via faucet), writes goalfi-frontend/src/solana/deployment.json
CLUSTER=devnet RPC_URL=<devnet rpc> bun scripts/setup.ts
# 4. keeper + gas station + flow bot (env file with CLUSTER, RPC_URL, keys, CORS_ORIGINS, HOST, TRUST_PROXY, FLOW_BOT)
bun --env-file=.env.devnet keeper/keeper.ts
```

Notes: the deployer needs about 4 to 8 SOL on devnet (program rent, mint, vault, bot/gas top-ups), the oracle
about 1 SOL (setup funds it). Commit the new `deployment.json` and rebuild the frontend with
`VITE_GAS_STATION_URL=https://<keeper host>`. The keeper never exposes keys; keep `.env.devnet` out of git.
