
## Fourth pass — 2026-09-11

Repos re-pulled (`risk-engine` `fe1d222f`, `goalfi-backend` `13096b3`, `goalfi-contracts`
`4712706`, frontend `0c3d8af`) and every claim below re-probed against the **live** dev
deployment, not against the source.

### Twelve of the sixteen backend/contract rows closed since 2026-09-07

| Row | Status | Evidence (live, 2026-09-11) |
|---|---|---|
| B1 | **Done**, two follow-ups open | `/esgoal/status` 200. Still no `asOf` and no explicit `throttled` — the frontend infers throttle from `carriedTokens`, today **1,220,962 tokens** carried. |
| B2 | **Done** | `/esgoal/position/:wallet` 200 with `tier1`/`tier2`/`tier3.weightUsd`/`networkWeightUsd`/`nextBatchAt`. Wired: `TierPositionCard`, `lib/tierPosition.ts`. |
| B3 | **Done — Sub-Ledger A is live** | `currentEpoch: 6`, Tier 1 `paidTokens: 1080`, Tier 3 `distributedTokens: 937.39`. Roots are publishing; esGOAL claim/vest is testable for the first time. |
| B4 | **Done** | `/vault/your-apr` answers `method: "xirr"` for funded wallets (Sergei #59 + Jakub #61). |
| B5 | **Done** | Per-round entitlement/haircut persisted; `lib/boostedYieldPeriod.ts` renders v9's "$18.60 · 82% paid out" from the frozen round. |
| B6 | **Done** | `/vault/dividend-ledger` 200, consumed by `DividendRecordsCard`. |
| B7 | **OPEN** | `/matches/api/v1/profile/pnl-history` → **404**. `ProfitLossChart` still renders its unavailable state. Owner is the indexer aggregation (Allen), not matches-api. |
| B8 | **OPEN, and probably not needed** | `/vault/platform-apr` returns one rate per window, no series. v9 draws no platform-APR curve — confirm with product before anyone builds it. |
| B9 | **Done** | `/vault/nav-curve` returns `asOf`; `window` filters. |
| B10 | **Done** | `estApy`/`estApyBoosted`/`rewardApr` removed from the payload; frontend strips them and has a regression test. |
| B11 | **OPEN** | `DIVIDEND_SURPLUS_BUYBACK_ENABLED` still unset. |
| B12 | **OPEN** | `src/target-apr/` still present — dead code implementing the mechanism V2.8 deleted. |

C1/C2/C4 were settled by Kami; S3 shipped. **F1–F3, F6 and U4 have all shipped** on the
frontend (`bfaa8ca`, `378abb3`): `/esgoal/params` drives the Tier 1/2A copy instead of
hard-coded numbers, the boosted-yield period card shows a real round, and U4 was resolved in
Figma on the `Assets_LP` frame (2717:4642) — **Your APR = Base Yield + Lock Boosted Yield**, a
rename of `navReturn` + `dividendReturn`, not a recomputation.

### What the live probe found that no document predicted

1. **Platform APR is negative.** `/vault/platform-apr` → 7D **−6.05%**, 30D/All **−3.10%**.
   This is correct — it is the honest number after ADR-003's unbooked-P&L fix took NAV per
   share down ~20% — but the LP card's headline figure is now a loss, and no mock or Figma
   frame draws a losing pool. The frontend colours by sign already (`bfaa8ca`); the *design*
   of a losing state is still U3's gap and it is now the live state, not a hypothetical.
2. **`/vault/reconciliation` reports the vault as unreconciled.** `unaccountedUsd 1,088.23`,
   `reconciled: false`, `claimableWinningsUsd 22,173.38` across 7 wallets,
   `riskDenominatorOverstatementPct 26.9`, `solvencyUsd −21,085.15`. ADR-002 is accepted but
   the `_activeTvl()` carve-out is not on-chain yet — the protocol still sizes its risk as if
   it did not owe players $22k.
3. **There is no claim-winnings surface anywhere in the app.** Winnings land in
   `claimableWinnings[player]` and only leave via `withdrawClaimable()`. The engine serves both
   halves — `GET /claimable-winnings/:wallet` and `POST /bets/claim` — and the frontend calls
   neither; `withdrawClaimable` appears in `VaultABI.ts` and nowhere else. $22,173 is sitting
   unclaimed on testnet because nothing in the UI tells anyone it is there.
4. **Two endpoints disagree about Active TVL.** `/vault/health` (ledger, ADR-001's authority)
   says `103,548.62`; `/vault/dividend-rate.stats.activeTvlUsd` (contract) says `104,636.85`.
   The frontend reads `/vault/health`, so nothing is wrong on screen — but the two must not
   ship disagreeing.
5. **`/vault/goal-price.asOf` is 1785777408 — about 37 days stale**, while
   `/vault/goal-price-history` is current to the minute. Same price, two freshness stories.
6. **`tsc -b` was red on `main`** — three test fixtures behind their own types. Fixed in
   `0c3d8af`; suite is 72 files / 668 tests passing, 1 skipped.

### Verdict per document

| Document | Can it be marked done? |
|---|---|
| Token Flow V3.4 | **Yes for the product surface.** Every §XII track is built and live. Open: B11 (flag), B12 (dead code), §XIII's parameters deliberately left to calibrate on real data. |
| Sub-Ledger A V1 | **Yes.** Backend live, distributing, frontend fully wired end to end. Open: C3's sybil-detection decision, and the thresholds stay `provisional: true` by design. |
| Whitepaper | **Yes.** No delta found in this pass. |
| LP Setup V1.7 | **Not yet.** Three items: ADR-002's `_activeTvl()` carve-out (SC), S2's buyback exclusion (blocked on S1), and the 3.5% instant-exit fee that did not appear in the 2026-08-28 payout and has not been re-tested since. |
| Dashboard v9 | **One visible hole.** Profit/Loss-over-time renders "unavailable" because `/profile/pnl-history` 404s. Everything else on v9 is shipped and QA'd. |

### Task board — 2026-09-11

**Frontend (FE)**

| # | Task | Blocked by |
|---|---|---|
| FE-1 | **Claim winnings surface.** `GET /claimable-winnings/:wallet` for the balance, then either `withdrawClaimable()` via the wallet or `POST /bets/claim` via the relayer. Needs a home (Profile → Wallet, plus a badge on a settled winning bet), a zero state, and copy that says why a win is not yet cash. | nothing — both endpoints live |
| FE-2 | Re-test the whole LP flow against a **negative** Platform APR and a **falling** NAV curve: tile colour, the step chart's axis, the basis note's wording, and the Safety Meter at 0.51% / "Fully Shared". | nothing |
| FE-3 | Feed `ProfitLossChart` the real series. | BE-1 |
| FE-4 | Drop the inferred throttle once `/esgoal/status` ships `throttled` + `asOf`. | BE-2 |
| FE-5 | Platform APR curve — **only if product confirms v9 wants one.** | BE-3, PM-2 |

**UI / Figma (UX)**

| # | Task | Note |
|---|---|---|
| UX-1 | **Losing-pool and unhealthy-reserve states.** The only states the mocks draw are healthy (28% reserve, "Standard baseline") and profitable. Live is 0.51% / "Fully Shared" and −6% APR. Needed: Platform APR tile negative, Your APR negative, NAV curve declining, Safety Meter at the 0% cap tier, Risk Exposure card when every shortfall is on LPs. This is the sharpest remaining design gap and it ships whether or not it is designed. |
| UX-2 | **Claim-winnings moment** for FE-1: where it lives, the badge on a settled win, the in-flight and failed states. |
| UX-3 | Review pass over the surfaces built without a Figma node: `TokenIncentiveCard` (§XII), `TierPositionCard`, `TierRewardNote` on the deposit/lock sheets, `DividendRecordsCard`, and the crisis-subsidy burn warning on the withdraw sheet. All shipped on design-system defaults. |
| UX-4 | Betting P&L chart states — positive / negative / zero / no-history / unavailable, with the settled count. | 
| UX-5 | Accessibility specs for the new charts (NAV curve, $GOAL price, P&L). |

**Backend — matches / indexer**

| # | Task |
|---|---|
| BE-1 | `/profile/pnl-history`: 1D/1W/1M/1Y/All series, realized total, settled count, `asOf`, documented basis. Still 404. Blocks FE-3 and UX-4. |
| BE-2 | `/profile/quests` — still 404; Career Growth Center is a Phase-2 teaser until it lands. |

**Backend — risk engine**

| # | Task |
|---|---|
| RE-1 | Add `asOf` and an explicit `throttled` flag to `/esgoal/status` (B1's original ask). |
| RE-2 | ~~Make `/vault/dividend-rate.stats.activeTvlUsd` agree with `/vault/health`.~~ **Closed 2026-09-30 (risk-engine #106):** `/vault/health.activeTvlUsd` is now the contract figure; the ledger sum moved to `ledgerActiveTvlUsd`. |
| RE-3 | ~~Refresh `/vault/goal-price.asOf`.~~ **Partly closed 2026-09-30 (#107):** a price older than 24h is refused for valuation and served with `stale`/`ageSeconds`; the app labels it "Last price … feed not updating". The real source (pool TWAP until listing, then Chainlink) is still to build. |
| RE-4 | Enable `DIVIDEND_SURPLUS_BUYBACK_ENABLED` once V6.10 `sweepDividendSurplus` is deployed (B11). |
| RE-5 | Delete `src/target-apr/` — dead code for a mechanism V2.8 removed and LP V1.3 reversed (B12). |
| RE-6 | Drain the booking-repair queue and get `/vault/reconciliation` to `reconciled: true`; `solvencyUsd` is −$21,085 today. |
| RE-7 | Platform APR **history** series — only if PM-2 says v9 wants the curve. |

**Smart contracts**

| # | Task |
|---|---|
| SC-1 | **ADR-002:** carve `claimableWinnings` out of `_activeTvl()`. The risk denominator overstates unencumbered capital by ~26.9%, and it is worst right after a run of player wins. |
| SC-2 | Confirm the **3.5% instant-exit fee** is actually charged. A $2.00 withdrawal on 2026-08-28 paid out $2.00 at full NAV; the UI quotes the fee and says it goes to remaining LPs. Not re-tested since. |
| SC-3 | S1 — buyback engine (V6.8/V6.9) still ships disabled: needs the live $GOAL/USDC pool, a Treasury-health signal, slippage/dust params. `/vault/goal-quote` now reports `configured: true`, so re-check which half is actually missing. |
| SC-4 | S2 — then exclude the not-yet-executed buyback carve-out from Active TVL (LP V1.7 §V step 2). |
| SC-5 | `TokenVesting.sol` shipped 2026-09-07 for the Team/Advisor and Investor unlocks. Decide whether beneficiaries claim through a UI or out-of-band — no frontend surface exists and none is specified. |

**Product / PM**

| # | Decision |
|---|---|
| PM-1 | C3 — is on-chain sybil detection for Tier 1 / Tier 2A feasible? The doc specifies none and the tiers are now paying. |
| PM-2 | Does v9 want a Platform APR history curve at all? It appears in no mock; BE-3/RE-7, FE-5 and UX-5 all hang off the answer. |
| PM-3 | What does a bettor see between "won" and "claimed"? FE-1's copy depends on whether the relayer claims for them or they pay their own gas. |
