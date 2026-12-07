# Judge review (technical panel): GoalFi "Risk Engine Live"

Panel: senior Solana engineer + prediction-market / DeFi-risk innovation judge. Read-only review of
branch `hackathon/risk-engine-live` at `6b8416c`. Files read: README, SUBMISSION, TEST_REPORT, E2E_LOCALNET,
PLAN, RESEARCH, `lib.rs`, `math.rs`, `keeper.ts`, `flowbot.ts`, `risk.ts`, `sdk.ts`, `useRiskBook.ts`,
`useRiskPreview.ts`, `RiskRoom.tsx`, `CapitalEfficiency.tsx`. Nothing was run; the verdicts below are from code and docs.

## Scores (0-10)

| Dimension | Score | Evidence |
|---|---|---|
| Innovation | 6.5 | Exact-score exposure matrix is standard trading-desk practice. What is new is that it is public, enforced inside the bet instruction (`lib.rs:305-311`) and rendered live. That is a real and explainable angle. Not yet unmistakable: the UI only reads state, and nothing on-chain was added for the hackathon. |
| Technical depth | 6.5 | Sound integer math with property tests (18 in `math.rs`). Per-match PDA with a fixed 39-cell matrix, parlay slicing, waterfall and exit fee are well built. Weaknesses: no instruction-level Rust tests (TEST_REPORT), the parlay accounting hole (finding 2), and the waterfall is applied per event (see Correctness). |
| Solana-nativeness | 5.5 | Atomic check-plus-transfer and one account per match are legitimate. But the added work is all off-chain (React, bot, preview). Events are emitted (`lib.rs:353-364`) yet no code consumes them (grep: zero `logsSubscribe` or event-decoder use). The UI re-reads every Market and Bet with `getProgramAccounts` on each websocket tick (`useRiskBook.ts:87-91`, `sdk.ts:fetchAllBets`). No composability (CPI), no `simulateTransaction`, no oracle accountability. |
| Security | 5 | Account validation is good (TEST_REPORT "found sound"). One trusted oracle can settle any score, move `kickoff` and reopen betting (`lib.rs:233,239`). `max_odds_age` is 1800 s (`setup.ts:76`). `settle_market` does not require `now >= kickoff`. The faucet is open. The parlay liability hole is High (finding 2). The settlement waterfall is per event. |
| Credibility of claims | 5.5 | The Known-limitations and FAQ sections are unusually honest. But about 8 specific claims are wrong, stale or stronger than the code (list below). Devnet and the demo URL are still TBD, which hurts "working e2e". |

Rule risk: RESEARCH.md says judges score only what was built during the hackathon. SUBMISSION admits the
program, keeper and base app are a teammate's pre-existing commit, and `math.rs:3-6` says it is a port of GoalFi's
production risk engine. The additions are mostly visualisation. Closing this gap with on-chain additions matters
more than any polish.

## Differentiation vs Polymarket / Kalshi / Drift BET / SX / Monaco / Web2

- Polymarket and Kalshi: binary, fully collateralised outcome tokens. They need no risk book, so "thin liquidity on small matches" is the only argument against them. It is a fair argument, but expect "why would LPs underwrite sharp flow at Pinnacle-derived odds?".
- Monaco and SX: peer-to-peer order books. GoalFi's edge is instant fill and correlated exposure across 1X2, O/U and AH inside one match. This is the strongest technical point, and the UI under-sells it.
- Drift BET: pooled risk exists there too. GoalFi's claim to be different is public per-match exposure plus enforced limits, which is true but needs proof.
- Web2 books: have the matrix but keep it private.
- Unmistakable would mean the risk book is a verifiable on-chain primitive, not a dashboard. That means a solvency check anyone can recompute, exposure deltas recorded in every bet event, and LP-facing stress metrics.

## Overclaims and doc fixes (file evidence)

1. SUBMISSION "Why Solana" L70, "There is no off-chain quote signer to trust": the keeper key pushes prices (`update_odds`, `lib.rs:210`) and the staleness window is 1800 s (`setup.ts:76`). Say "no off-chain signer on the risk check; prices are oracle-trusted, 30-min staleness bound".
2. SUBMISSION FAQ4 L139, "No single match can lose more than its red line": contradicted by TEST_REPORT finding 2 (parlay liability released at leg settlement can exceed TVL) and finding 3 (the oracle can post any score). PLAN.md L15 "provable, bounded LP loss" has the same problem.
3. SUBMISSION Known limitations L162 and FAQ4: "a book-wide cap across all matches is not enforced" is wrong. `check_risk` enforces `locked_after <= tvl` (`lib.rs:586-587`). It is a selling point, and the doc under-claims it. The caveat is parlay slicing and `tvl = equity + reserve`.
4. Capital efficiency (README, SUBMISSION L125, `CapitalEfficiency.tsx:8-12`, `risk.ts:198-207`): "% freed by netting" compares Σ(payout−stake) of all bets, parlays at full liability, against Σ per-match max loss. That baseline is a strawman, because no book reserves the sum of every payout. The honest baseline is the worst per-outcome liability. The number is inflated, and parlays are counted at full liability against sliced liability.
5. The bot manufactures the headline: `flowbot.ts:144-147` with `NET_PCT=50` deliberately picks bets that lower the worst case, so the live "freed %" partly reflects the bot. Disclose it in SUBMISSION FAQ11 and on the panel.
6. "Preview is exactly what the program does" and "e2e demo.ts checks the mirror against the program" (SUBMISSION FAQ9): `demo.ts:79` only checks `maxLoss(matrix) === stored maxLoss`. It does not check that `wouldAccept` predicts the program. The real evidence is four manual spot-checks (E2E_LOCALNET). The preview skips `paused`, status, kickoff-60 s and odds-age checks (`risk.ts` has no `assert_open`).
7. "Reads accounts directly ... no custom indexer ... polls every few seconds" (SUBMISSION L73) vs "websocket 0.5 s" (E2E_LOCALNET) vs "polling" (Known limitations L166): the code is a websocket trigger plus a full `getProgramAccounts` re-read (`useRiskBook.ts:164-174`). Make it one consistent statement. It does not scale linearly with bets.
8. Test and commit counts: README "9 unit tests" and SUBMISSION L63 "cargo test 9/9" vs TEST_REPORT 18/18. SUBMISSION L57 lists "4 commits" but `git log origin/main..HEAD` shows 10. SUBMISSION L63 still lists the `GLfsKMYv` program-id commit that `6b8416c` reverted. TEST_REPORT says the `.so` was not rebuilt, but `target/deploy/goalfi_vault.so` (14:25:50) postdates the last `lib.rs` change (14:25:23), so it is stale text. Re-run `demo.ts` against that `.so` and say so.
9. README "none of their code is used" (production risk engine): `math.rs` is described as a port of `risk-engine/src/...` and of `parlay-slicing.ts`. Say "ported from our own production engine, written before the hackathon". README L5 "the same risk engine that runs GoalFi's production book" cannot be verified from this repo.
10. FAQ2 on oracle risk ("red line limits what a bad price can cost"): the oracle also controls settlement and can drain up to about TVL across matches (TEST_REPORT finding 3). State that plainly.
11. README "134 to 62 USDC": the numbers are not reproducible from `demo.ts` source; they depend on live odds. Label as "example run".
12. The demo URL, devnet deploy and video are all TBD. Screenshots are localnet only. Wallet Standard (Phantom, Solflare) is unverified.

## Correctness and demo-breakers

- Math parity is good: `alphaBps`, `lambdaBps`, `redLine`, `exitFeeBps`, `checkRisk`, `parlaySlices`, `winMask` and `waterfall` all match `math.rs`. `maxAcceptedStake` binary search is valid, since the accept set is an interval from 0.
- Race: `useRiskPreview.ts:63-64` refetches every 8 s (staleTime 3 s) with no subscription. `locked` is vault-wide, so a bot bet on any match flips an `InsufficientFreeLiquidity` verdict. `blocking` then hard-disables Sign on stale data (a false refusal for up to 8 s). When the query errors but old data exists, the stale verdict is still shown (`query.isError` is ignored if `data` is set).
- Preview clock: `secsToKickoff` uses `Date.now()` (`useRiskPreview.ts:90`), not chain time. It only recomputes when data or stake changes.
- Preview misses `OddsStale` (`max_odds_age` is 1800 s), `MarketClosed` (kickoff−60 s) and `paused`. It can show green and then fail with 6008 or 6009.
- Waterfall semantics: `book_settlement` runs per settled market or per parlay (`lib.rs:257,570`). The 3% LP first-loss band and reserve cap restart on each event, so many small losses never touch the reserve. The waterfall protects against single large losses, not cumulative drawdown. Say so.
- What-if mismatch: the matrix includes parlay slices, but `settle_market` computes `pnl = total_stake − owed` from singles only (`lib.rs:243-252`). The what-if P&L at a score does not equal real settlement when parlays exist. Tail cells are conservative.
- Cosmetic bug: `useRiskBook.ts:119` clears all cell-flash state 2.6 s after any change, cutting newer flashes short.
- Demo killer: if the keeper or API dies, all markets go `OddsStale` after 30 min. The judging window is through 15 Dec, so the book looks dead. Run the keeper and flow bot under a supervisor (fulin-host, `/health` alert). The flow bot drains sponsor SOL (`flowbot.ts:100-110`), and `getProgramAccounts` plus `programNotifications` on a public devnet RPC can be throttled. Use a Helius or OrbitFlare key (RESEARCH.md lists free plans).
- Never verified end-to-end at HEAD: the program id was reverted in `6b8416c` after the localnet E2E.

## Ranked top 8 improvements (about 6 h if #4, #6 and the program parts of #1 share one redeploy)

1. **Devnet deploy, public URL, supervised keeper and bot** (S/M, 1.5 h; `setup.ts`, fulin-host). Rebuild the `.so` from HEAD, run `demo.ts`, then `update_config max_odds_age=300`. Add a `/health` alert. Use a keyed RPC. It decides "working e2e", and nothing else counts without it.
2. **Authoritative preview via `simulateTransaction`** (S, 1 h; `useRiskPreview.ts`, `sdk.ts`). Simulate the real `place_bet` (`sigVerify:false`), show the program's own verdict (6014 and so on), and re-simulate right before signing. This removes the stale-mirror race and the drift risk. Keep the TS math as the instant fallback. Also fixes `isError` and clock handling.
3. **Proof of Solvency panel** (M, 1.25 h; new `components/risk/Solvency.tsx`, uses existing `fetchAll*`). Recompute from raw accounts and show green or red:
   - Σ `max_loss(matrix)` equals `vault.locked`.
   - Token balance ≥ `open_stakes + unclaimed + reserve`.
   - Σ open stakes recomputed from Bet and Market accounts equals `vault.open_stakes` (singles on final markets excluded).
   - Σ settled-unpaid payouts equals `vault.unclaimed`.
   - `locked ≤ tvl`.
   Add a copyable `bun verify-solvency.ts` script. This is the "unmistakably novel" piece: verify instead of trust.
4. **Rich exposure-delta events plus event-driven UI** (M, 2 h; `lib.rs` events, `useRiskBook.ts`). Add `old_max_loss`, `worst_state`, `locked_after` and `tvl` to `BetPlaced`, and per-leg deltas to `ParlayPlaced`. Add the same to `MarketSettled`. Subscribe with `logsSubscribe` using the Codama `GoalfiVaultEvent` decoders. Drive the tape and cell flash from events and stop re-reading all Bets. The bet receipt becomes "you moved the house worst case from X to Y". This is also a real on-chain hackathon addition.
5. **Fix the overclaims** (S, 0.5 h; SUBMISSION, README, PLAN, TEST_REPORT): items 1-12 above. Do it last, once the numbers are final.
6. **Program hardening one-liners** (S, 0.5 h; `lib.rs`): `require!(now >= kickoff)` in `settle_market`, forbid `update_odds` from changing `kickoff` once it is set (or bound the change), and require a minimum `max_odds_age` bound in `update_config`. Better if time allows: `propose_result` plus a challenge window. Ship it in the same redeploy as #4 and rerun `cargo test`.
7. **LP-facing risk metrics** (S, 0.75 h; `RiskRoom.tsx` KPI row or new panel): worst concurrent case (Σ worst states) as % of TVL, which waterfall tiers it would hit, utilisation against exit fee, top-3 concentration. Optional: expected P&L per match using board-implied scoreline probabilities, clearly labelled as a model. Cut this first if time is short.
8. **Honest capital-efficiency baseline** (S, 0.25 h; `risk.ts:198`, `CapitalEfficiency.tsx`): compare to the worst per-selection liability (what a non-matrix book reserves) and show parlays separately. Add "includes labelled bot flow" and a toggle that hides bot bets (`useFlowBots.ts`).

Stretch (not in 6 h): on-chain odds skew from the matrix, so risk-reducing bets get a better price without the oracle. That would be the truly novel mechanism.
