# GoalFi launch checklist — 19 October 2026

> **Scope: the launch is on testnet (Base Sepolia).** Items tagged **[mainnet only]** come from the team's mainnet-readiness docs and apply only if Kami confirms a mainnet launch. Skip them otherwise.

Dates: **regression 19–23 Oct · rehearsal + fixes 26–29 Oct · go/no-go 30 Oct.** Feature freeze (16 Oct) has passed: from today only fixes, config and ops. Merged ≠ done: every item needs evidence (link/log/tx) in the owner's reply.

Sources: git history of all four repos to 19 Oct, `LAUNCH_PLAN_2026-10-02.md`, risk-engine `docs/regression-checklist.md` (updated 15 Oct) and `mainnet-readiness-contracts.md`, `SETTLEMENT_TEST_PLAN.md`. Not verified: what is actually deployed.

## Gio (frontend) — due Fri 23 Oct unless noted
- [x] Ticket → match navigation and positions (GOA-487/488) — done 20 Oct, card tap, parlay picker, View match link; verify on test.app
- [ ] Parlay UI finish: deselect states, V3.2 ticket states (Partially complete / Leg dropped / Refunded), receipt/Resale. Cut Copy Bet if not already built
- [ ] `ODDS_CHANGED` / `PAYOUT_CAPPED` handling verified against the backend once server pricing is on (**Wed 21 Oct**, unblocks Allen's flag)
- [x] Expiry check now uses the engine's `serverTime` (2.10b) — verify with a fast device clock
- [ ] Launch is on testnet (Base Sepolia): set `VITE_RPC_URL` Actions secret and the Sentry auth token
- [ ] Re-run SETTLEMENT_TEST_PLAN on a fixture with odds; wallet/LP flows from the regression list
- [ ] Safe signer address (Gio's) → Jakub **today**

## Tomy (UI/UX) — designs done, so QA now
- [ ] Pixel/mobile pass on the shipped parlay, positions and bet-confirmation screens; file bugs to Gio by **Wed 21 Oct**
- [ ] Design sign-off of final screens, empty/error states, and launch copy (risk disclaimers, fees)
- [ ] Walk the full regression flows on a phone with Gio, Thu 22 Oct

## Allen (backend / AI / feed)
- [ ] Flip `PARLAY_SERVER_PRICING` behaviour accepted end to end (2.13–2.15) after Gio's Wed check
- [ ] Cross-day parlay kickoff (2.13a): frontend fix `930944a` is in; confirm on the live backend — **Wed 21 Oct**
- [ ] Serve parlay leg counts / config from backend (frontend still derives)
- [ ] Production data: fixtures with odds present, feed/preview jobs stable for 7 days, no LLM/provider rate-limit failures
- [ ] Cover regression §1–§3 API cases with Gio; fix what fails
- [ ] Decide fate of the 15-second portfolio poll vs WebSocket (poll is acceptable for launch)

## Sergei (AWS / infra / security)
- [ ] Indexer backfill from block 45908822 (RE-14); no known gap in the bet ledger — **Wed 21 Oct**
- [ ] Ledger cleanup #111 run on testnet; reconciliation solvency no longer ≈ −21k (needs Gio's ADR-003 call; Gio decides by Tue 20 Oct)
- [ ] The five owner-only admin routes (`mark-finished`, `void-refund`, `blast-door`, `update-signer`, crisis-rescue) removed or turned into Safe transactions, with a runbook
- [ ] **[mainnet only]** Mainnet infra: separate env/SSM, remove `POST /faucet/goal`, KMS signer gas balance with alert and a named top-up owner
- [ ] CDP paymaster production policy: contract allowlist, per-user and global limits, budget alert
- [ ] Monitoring/alerts: signer events, paused state, failed bookings, 5xx; Elastic IP for the box
- [ ] Release rehearsal environment ready by **Fri 23 Oct**

## Jakub (risk engine / contracts)
- [ ] Safe 2-of-3: collect the third signer address, deploy Safe, run regression §6–§7 — **Thu 22 Oct**
- [ ] `PARLAY_RISK_MODE=enforce` after one live parlay passes 4.1–4.3; then 4.5/4.6
- [ ] Parlay §8.6 rollover and §8.7 cancellation re-slice (waiting on Kami's reply)
- [ ] Flip `SIGN_BET_ODDS_CHECK` to `enforce` once `[odds-check:log-only]` is quiet; keep the 39-state matrix on `enforce` for mainnet
- [ ] **[mainnet only]** Mainnet price source: Chainlink feed or $GOAL TWAP with real pool depth and raised observation cardinality
- [ ] **[mainnet only]** Fix `DeployMainnet.s.sol` (pause/operator checks were reverted, CI stack-too-deep); run the full mainnet script on a fork — **Mon 26 Oct**
- [ ] Audit/review sign-off status for the vault upgrade: state it explicitly

## Kami (CEO) — decisions needed
- [ ] LP withdrawals open or frozen during pause (6.3/6.4)
- [ ] Answer §8.6/§8.7 parlay questions
- [ ] Safe signer address; **confirm testnet vs mainnet launch** (mainnet price source and pool depth only if mainnet)
- [ ] Launch scope: which of Copy Bet / Resale / Telegram Mini App are out

## Gates
| Date | Gate |
|---|---|
| Wed 21 Oct | Backfill done, server pricing on, cross-day fix, Tomy's bug list in |
| Fri 23 Oct | Regression §1–§7 run once, failures triaged, rehearsal env ready |
| Wed 28 Oct | Fork rehearsal of the exact mainnet script, smoke tests, runbook |
| Thu 29 Oct | Fixes frozen, deployed revisions match accepted ones |
| Fri 30 Oct | Go/no-go. No-go if any payout, accounting or price-authority failure is open |

## Likely to slip (say so early)
- Safe migration (waiting on signer address).
- Mainnet $GOAL price source (no Chainlink feed until listing).
- Any change that needs a contract redeploy after 26 Oct.
