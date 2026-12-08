# GoalFi on Solana: a football book with a real risk engine on-chain

GoalFi is a football prediction market. Players back 1X2, Over/Under and Asian Handicap
markets (singles, and 3- or 5-leg parlays as in the original; the program accepts 2–5) against a USDC **House Pool**. The pool is provided by
LPs and protected by a risk engine ported from GoalFi's own off-chain book (rewritten as integer-only
Rust, see `math.rs`). This repository puts that engine **into a Solana program**: every bet is priced, checked against risk limits,
booked and settled on-chain in the same instruction that moves the money.

Built for the Solana *Perps and Prediction Markets* hackathon.

| | |
|---|---|
| Program | `solana/programs/goalfi_vault` (Anchor 1.1) · id `3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae` |
| Keeper / oracle + gas station | `solana/keeper/keeper.ts` |
| End-to-end walkthrough (doubles as an integration test) | `solana/scripts/demo.ts` |
| App (the production GoalFi frontend, moved to Solana) | `goalfi-frontend/` |
| Data source | the live GoalFi data API, `https://dev.goalfi.io/matches/api/v1` |

## Risk Engine Live (hackathon)

The hackathon flagship makes the on-chain risk book visible. Full write-up: [docs/hackathon/SUBMISSION.md](docs/hackathon/SUBMISSION.md) · demo script: [DEMO_SCRIPT.md](DEMO_SCRIPT.md) · live demo: https://goalfi.fulinlabs.com (Solana devnet).

- **Risk Room** (`/risk`): the house's 39-state exposure matrix per match, read live from on-chain accounts, with the red line (TVL × α × λ), a netting metric ("capital freed vs. reserving every ticket's max payout separately", computed from on-chain bets, flow-bot bets included), a labelled what-if settlement through the loss waterfall (simulation), and a bet tape.
- **On-chain netting rebate** ("the book prices its own risk"): when a single bet reduces a match's worst case, `place_bet` improves the payout on the profit part by up to +1.5% (`MAX_REBATE_BPS` = 150; 300 bps per 100% of the red line freed), clamped by headroom so `max_loss` can never rise; risk-adding bets and parlays get none; rounding favours the vault. `BetPlaced` / `ParlayPlaced` events now carry `max_loss_before`, `max_loss_after`, `red_line`, `rebate_bps` and `payout`. Also new: `settle_market` only after kickoff (error 6020), `max_odds_age` bounded to 60..3600 s, `reserve_share_bps <= 10000` at initialize. Details: [TEST_REPORT.md](docs/hackathon/TEST_REPORT.md).
- **Proof of Solvency**: `goalfi-frontend/src/solana/solvency.ts` recomputes the book's invariants from raw accounts (every matrix replayed from every bet, locked = sum of worst cases, vault covers all obligations, NAV). Shown in the Risk Room panel and via `bun scripts/verify.ts` (104/104 on our localnet book). It checks consistency of on-chain state, not that the oracle is honest.
- **Bet-slip risk preview**: before you sign, see how your bet moves the house's worst case and whether the program will accept it (a TypeScript mirror of the program's math, unit-tested; it includes the rebate and does not model the pause, market-status, kickoff-close or odds-age checks, so the program has the final say).
- **Flow bot** (labelled "Simulated flow"): small bots place real test-USDC bets so the book is alive. See [solana/keeper/README.md](solana/keeper/README.md).

![Risk Room: live 39-state matrix, red line, what-if waterfall, capital efficiency](docs/hackathon/screenshots/after/risk-desktop.png)

| Risk preview in the bet slip | Refused before signing |
|---|---|
| ![Bet-slip risk preview: matrix now vs after, worst case, red line gauge](docs/hackathon/screenshots/after/e2e-03-preview-desktop.png) | ![Preview shows RedLineExceeded 6014 and the largest accepted stake](docs/hackathon/screenshots/after/e2e-08-refused-desktop.png) |

![Proof of Solvency: book invariants recomputed from raw accounts](docs/hackathon/screenshots/after/solvency-desktop.png)

Screenshots are from localnet with test USDC. Tests at this commit: `cargo test` 22 passed, `bunx vitest run src/solana` 47 passed.

---

## 1. Real data, many sources

The app is not a toy fixture list. Every match, price and stat comes from the **GoalFi data
platform** through its public API. That platform aggregates:

| Provider | What it feeds |
|---|---|
| **API-Football** (~20 endpoints) | fixtures in 14 leagues, live events every 20 s, stats every 30 s, lineups, player ratings, H2H, standings, injuries, squads, transfers |
| **Pinnacle** | sharp reference prices, de-vigged into fair probabilities |
| **Betfair Exchange** (via Odds-API.io) | lay prices: the "lay shield" caps every quote at the exchange price |
| **OpenAI** | 5D model briefings, AI picks, transfer-rumour extraction, highlight selection |
| **OpenWeather** | kick-off weather, which feeds the 5D "Context" score |
| **Highlightly + YouTube Data API** | match highlight clips |
| **TheSportsDB** | venue fallback |
| **10 newsroom RSS feeds** | BBC Sport, Guardian, Sky Sports, MARCA, Evening Standard, Mirror, football.london, … |

**Price pipeline:** Pinnacle de-vig → re-vig with the house edge (2.5% on 1X2, 3% on lines) →
cap at the Betfair lay price → quantise ×1000 → **the keeper pushes the price to the match's
on-chain price board** → `place_bet` reads the price from that board.

The **Vault** tab in the app probes the live endpoints in real time and shows latency and item
counts for each one, so judges can see that the data is live.

## 2. The DeFi design: the risk engine is on-chain

The House Pool is not a simple "LPs pay winners" pool. The program enforces each of the
mechanisms below. Pure integer math lives in `math.rs` (22 Rust tests, `cargo test`) and is mirrored in
TypeScript (`goalfi-frontend/src/solana/risk.ts`; 48 vitest tests in `src/solana`, including `solvency.test.ts`). `demo.ts` checks that the TS matrix max-loss equals the program's stored value; the bet preview was spot-checked against the chain by hand (see `docs/hackathon/E2E_LOCALNET.md`).

**39-state exposure matrix per match.** Each `Market` account keeps the house P&L in 39 states:
the 36 exact scores from 0-0 to 5-5, plus three tail buckets (any score with more than 5 goals,
split by home win / away win / draw). Every bet adds `+stake` to the states where it loses and
`−(payout−stake)` to the states where it wins. A tail bucket counts as a win if the bet wins at
*any* score inside it, which is the house-worst case.
`max_loss = max(0, −min(matrix))`. Opposite flow therefore nets out: in the demo, a home bet
plus an away bet lowers the worst case. Example run (localnet, `docs/hackathon/E2E_LOCALNET.md`): an away bet took one match's worst case from 149.10 to 136.10 USDC. Figures depend on live odds.

**Red line.** A bet is refused on-chain (`RedLineExceeded`, error 6014) if it would push a
match's worst case past `TVL × α(TVL) × λ(time to kick-off)`:
- α is 20% below 2M TVL, decaying linearly to 10% at 10M, then 5% above that.
- λ is linear between anchors: 1.0 at 24h before kick-off, 0.95 at 12h, 0.90 at 4h, 0.85 at 2h,
  0.75 at 1h, 0.72 at 30 min and 0.70 at kick-off (the original engine's anchors).

α, λ and the red-line formula are the original engine's. One rule is ours: the original refuses any
bet that leaves the match above its red line, while the program only checks bets that *raise* the
worst case, so a hedge is always accepted (it can only move the book back towards the line). The
same TVL can therefore carry far more volume than a naive pool.

**Parlay risk slicing.** A parlay's liability is spread across its legs' matrices:
- loss share per leg is `wᵢ = (oᵢ−1)/Σ(oⱼ−1)`;
- principal share per leg is `vᵢ = (1−1/oᵢ)/Σ(1−1/oⱼ)`.

Each leg's red line is checked in the same transaction. As in the original, a payout above
min(5% TVL, 50k USDC) is truncated to that cap (the ticket's effective odds become cap ÷ stake), and
only a stake at or above the cap is refused. Differences from the original: slices are booked across
all legs once, at placement (the original slices only matches that overlap in time and re-slices as
legs settle), and combined odds are floored after each leg rather than once.

**Loss waterfall** (applied on every settlement):
1. LPs absorb a first-loss band of 3% of equity.
2. The **Platform Reserve** covers the next slice, up to a cap that tightens as the reserve
   runs low: >20% water level → 3% of TVL, 10–20% → 1.5%, 5–10% → 0.5%, <5% → 0.
3. Anything beyond that is shared pro rata by LPs.

40% of each match's net house profit is retained in the reserve (the original's per-match
settlement mode, without its 1% protocol fee on turnover).

**Utilisation-priced instant exit.** LPs hold gUSDC shares (SPL mint, PDA authority). The
instant-withdraw fee is 1% at 0% utilisation, rises linearly to 4% at 50% and to 15% at 100%.
The fee stays with the remaining LPs. Capital that backs open bets cannot leave. Utilisation here
is the sum of netted per-match worst cases over TVL (the original uses gross locked payouts), and
the original's 24h queued withdrawal is not ported.

**Settlement.** Settlement uses regular-time results only (90 minutes plus stoppage time). The
keeper settles from the API's `regularTimeResultStatus`. As in the backend, a cancelled match is
voided at once; postponed, suspended, interrupted, abandoned, awarded and walk-over matches are
voided 24h after kick-off (or as soon as the API marks the result a refund). Only half-point lines
exist (as in the original pricing engine), so there are no pushes. The keeper puts the three most
balanced O/U and handicap lines of each match on its price board. It then
cranks the payouts (`claim` is permissionless and always pays the bet owner).

These rules are ported from GoalFi's own off-chain risk engine and backend (`math.rs` header names the sources): the logic was rewritten as integer-only Rust, and those repos are not part of this repository.

**Limits, stated plainly.** The per-match red line caps each match's worst case, and `check_risk` additionally requires the book-wide `locked_after <= tvl` (`tvl = LP equity + reserve`) for any risk-increasing bet, so the sum of per-match worst cases cannot be pushed past TVL by new bets. Caveats: parlay liability is booked as slices in each leg's match and released when that leg's match settles while the parlay stays open (see `docs/hackathon/TEST_REPORT.md` finding 2), and the oracle key sets prices, kickoff and final scores (finding 3). The loss waterfall is applied per settlement event, not to cumulative drawdown.

## 3. Why Solana

- **Risk check and money move are atomic.** On EVM, GoalFi needed an off-chain engine to sign
  every quote. Here, the 39-state update, red-line check, parlay slicing and USDC transfer all
  happen in one sub-second instruction for a fraction of a cent, so the book itself is the
  source of truth.
- **One account per match means parallel books.** Each match's matrix is its own account, so
  bets on different matches don't contend for write locks.
- **Cheap oracle updates.** The keeper re-prices 21 matches × up to 11 selections every cycle
  for less than a cent.
- **No-friction onboarding.** The Demo Wallet is a burner key kept in the browser. The keeper's
  gas station sponsors the SOL and the faucet mints test USDC, so a judge can place a bet in
  about 10 seconds. Phantom, Solflare and any other Wallet Standard wallet also work.

## 4. What was built during the hackathon

**Risk Engine Live (this branch, `hackathon/risk-engine-live`):**

- The Risk Room page (`goalfi-frontend/src/pages/RiskRoom.tsx`, `src/components/risk/`, `src/hooks/useRiskBook.ts`).
- The bet-slip risk preview (`src/components/solana/RiskPreviewPanel.tsx`, `src/hooks/useRiskPreview.ts`) with a tested TypeScript mirror of the program's risk math (`src/solana/risk.ts`, `risk.test.ts`), and a fix for the away-handicap line sent to the program.
- The on-chain netting rebate and exposure-delta events (`math.rs`, `lib.rs`) with program hardening, and Proof of Solvency (`src/solana/solvency.ts`, `src/components/risk/` panel, `solana/scripts/verify.ts`).
- The labelled flow bot (`solana/keeper/flowbot.ts`) and a deployable keeper: env config, `/health`, rate-limited gas station, CORS.
- Hackathon docs: `docs/hackathon/` (submission, demo script, plan, research, frontend audit, screenshots).

*Base work (the Anchor program, SDK, first keeper, Solana frontend and Vault page, listed below) comes from the first commits in this repository; see the submission doc for how we separate base from additions.*

**Base:**

- The Anchor program: vault, LP shares, faucet, markets with price boards, singles, parlays,
  settlement, void, claim, the full risk math, 22 Rust unit/property tests and 21 typed errors.
- A Codama-generated TypeScript client plus an SDK (`goalfi-frontend/src/solana/`) built on
  `@solana/kit` 8.
- A keeper that syncs the GoalFi API to on-chain price boards, settles and voids markets, cranks
  payouts and runs the gas station.
- The e2e walkthrough `demo.ts`. It runs on sandbox markets cloned from live prices, so real
  fixtures are never touched.
- The existing GoalFi frontend moved from Base/wagmi/Coinbase CDP to Solana:
  - wallet connect with Wallet Standard plus the Demo Wallet;
  - on-chain bet placement, bet history and portfolio;
  - the House Pool LP panel;
  - a new **Vault** page with health tiles, the loss waterfall, per-match red-line bars,
    39-state heatmaps and live data-source probes.

  All EVM code and packages were removed.

## 5. Run it locally

Prerequisites: Rust, Solana CLI (Agave 4.x), Anchor 1.1.2 (for the IDL/Codama client) and Bun.

The program must be built as **SBPF v3**: devnet (and Agave 4.x validators) only accept v3 programs
(SIMD-0500), and `anchor build` 1.1 emits v0. `cargo-build-sbf` from Agave 3.1 with platform-tools v1.58
builds v3 (Agave 4.5 no longer ships `cargo-build-sbf`).

```bash
# 1. local chain with the program preloaded
cd solana
cargo-build-sbf --tools-version v1.58 --arch v3 --manifest-path programs/goalfi_vault/Cargo.toml --sbf-out-dir target/deploy
solana-test-validator --reset --bpf-program 3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae target/deploy/goalfi_vault.so

# 2. (new terminal) mock USDC + vault + seed liquidity, writes goalfi-frontend/src/solana/deployment.json
solana airdrop 100 $(solana-keygen pubkey .keys/deployer.json) -u localhost
bun scripts/setup.ts

# 3. keeper: syncs live GoalFi matches + prices on-chain, settles, pays out, gas station on :8790
bun keeper/keeper.ts

# 4. (optional) the full on-chain walkthrough / integration test
bun scripts/demo.ts
# 4b. before recording the demo video: load one match to ~85% of its red line (see DEMO_SCRIPT.md)
bun scripts/stage-demo.ts

# 5. (optional) Proof of Solvency: recompute the book's invariants from raw accounts, exit code 0 if all hold
bun scripts/verify.ts            # add --rpc <URL> for another cluster

# 6. app
cd ../goalfi-frontend && bun install && bun run dev    # http://127.0.0.1:8080
```

Keypairs go in `solana/.keys/` (gitignored): `deployer.json`, `oracle.json`, `program.json` and
`usdc-mint-localnet.json`.

Flow bot (labelled simulated flow, optional): `FLOW_BOT=1 bun keeper/keeper.ts`, or `bun keeper/flowbot.ts` on its own.
Keeper env vars, `/health`, gas-station limits and the flow bot settings are in [solana/keeper/README.md](solana/keeper/README.md).
Risk Room: open `http://127.0.0.1:8080/risk` once the keeper and (optionally) the flow bot have run for a few minutes.

In the app, open **Vault** → *Connect* → **Play instantly (Demo Wallet)** → *Get 1,000 test
USDC* → **Match** → pick a price → *Sign & Place Bet*.

### Devnet (live)

The program is deployed on **Solana devnet** and bootstrapped (2026-12-08):

| | Address |
|---|---|
| Program (SBPF v3, upgradeable) | [`3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae`](https://explorer.solana.com/address/3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae?cluster=devnet) |
| ProgramData | `61ayk3hCkrNk2LHfCF5hEPN34E9qqm9epWymQULj2nDv` |
| Upgrade authority / vault admin (deployer) | `3uCLKUQ1TBAswweugENmJfh1TpneZEDhXBvoHnn68PGR` |
| Oracle (keeper) | `36wcpebT2ZBheWbgeaF9dgRWW8Q21vqq2T3dxks3xAjr` |
| Vault | `8Yg7TLNhp1gYW3JzWqBVPrsF4EVSzNJUUvJhWcurpzpY` |
| Vault USDC token account | `2g4HrVZ6uxZhCjk6UfP7DTti3ZVis9FSbu32dhd8xuXc` |
| gUSDC share mint | `A9RLqm6Bt9E5Vsykss2Sg5zb3ciqZ3wa8JHoT111vdrM` |
| Test USDC mint (faucet-only) | `xXFWJpHqkrMfLxg699JrWXUEEZ1V9eBedFxovP18g4z` |
| Deploy transaction | [`2PuWFCKV…Ns34q`](https://explorer.solana.com/tx/2PuWFCKVN9UoaTP18yMDEy5MrMAupa8PxGbcAMSc4vz4Uv2We84o6DFYQrCfkjDB1zga24gNWRN6VxWxkwNYs34q?cluster=devnet) |
| Vault `initialize` | [`4mYaVRG9…9gP7LdAW`](https://explorer.solana.com/tx/4mYaVRG92j4VBqhjsHpaxJNTebAci2F5mM5sAwfUuf6dZbcFzaXoKbhB93y42yKrRnCb9LjSjn4M5U4c9gP7LdAW?cluster=devnet) |
| LP seed deposit (25,000 test USDC) | [`57AL6YXL…ByMfV75`](https://explorer.solana.com/tx/57AL6YXL4pTwbckEJcgP5ZMjTpYtbdz6wc2CsxYDjEunkcGFGnLTdqQU2YJQGeSmVQCcYSaTqJRm8bCBTByMfV75?cluster=devnet) |

`goalfi-frontend/src/solana/deployment.json` points at devnet; `bun scripts/setup.ts` (localnet) rewrites it.

To redeploy or upgrade:

```bash
cd solana
cargo-build-sbf --tools-version v1.58 --arch v3 --manifest-path programs/goalfi_vault/Cargo.toml --sbf-out-dir target/deploy
solana program deploy target/deploy/goalfi_vault.so --program-id .keys/program.json --keypair .keys/deployer.json --max-len 500000 -u devnet
CLUSTER=devnet bun scripts/setup.ts      # idempotent; rewrites deployment.json for devnet
CLUSTER=devnet FLOW_BOT=1 CORS_ORIGINS=<app origin> bun keeper/keeper.ts   # oracle, settlement, payouts, gas station, flow bot
# app: VITE_GAS_STATION_URL=<public keeper URL> bun run build
```

The public devnet RPC rate-limits hard (HTTP 429): with it the keeper needs several cycles to create every
market. For a hosted demo set `RPC_URL` (keeper) and `PUBLIC_RPC_URL` (written to `deployment.json` for the
app) to a dedicated devnet RPC.

`CLUSTER=localnet keeper/keeper.ts settle <matchId> <home> <away>` and `void <matchId>` force a
result during a demo. `settle` only works after kick-off (error 6020); to show settlement and
payouts on upcoming fixtures, run `bun scripts/demo.ts`, which uses sandbox copies.

## Repository layout

```
solana/
  programs/goalfi_vault/src/lib.rs    instructions, accounts, events, errors
  programs/goalfi_vault/src/math.rs   39-state matrix, red line, fees, waterfall, parlay slicing (+tests)
  keeper/keeper.ts                    oracle: API → price boards, settlement, payout crank, gas station
  scripts/setup.ts | demo.ts | verify.ts | stage-demo.ts | codama.ts
goalfi-frontend/
  src/solana/        client/ (Codama), sdk.ts, risk.ts, solvency.ts, wallet.ts, quotes.ts, deployment.json
  src/pages/Vault.tsx, src/components/solana/   House Pool, risk heatmaps, data-source probes
  src/pages/RiskRoom.tsx, src/components/risk/  Risk Room (hackathon)
  src/hooks/useRiskBook.ts, useRiskPreview.ts   live risk book + bet-slip preview
solana/keeper/flowbot.ts                        labelled flow bot (see solana/keeper/README.md)
docs/hackathon/                                 submission, demo script, plan, screenshots
```
