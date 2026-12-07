# Spec Alignment — the five reference documents vs. the shipped system

Date: 2026-09-04
Reviewer: frontend (CTO)

## What was compared

Documents (all in `CONTEXT/`, which is gitignored — on disk only):

| # | Document | Version | Absolute path |
|---|---|---|---|
| 1 | Internal Token Flow & Staking System Functional Requirements | V3.4 | `/Users/giovannifulin/Documents/goalfi-frontend/CONTEXT/GoalFi_Internal_Token_Flow_&_Staking_System_Functional_Requirements.docx` |
| 2 | Sub-Ledger A: LP Token Subsidy Pool (300M) — Final Confirmed | V1 | `/Users/giovannifulin/Documents/goalfi-frontend/CONTEXT/Sub_Ledger_A_LP_Token_Subsidy_Pool_300_Million_Tokens_—_Final_Confirmed.docx` |
| 3 | GoalFi Whitepaper | 2026-09-03 copy | `/Users/giovannifulin/Documents/goalfi-frontend/CONTEXT/GoalFi_Whitepaper.docx` |
| 4 | LP Setup Document | V1.7 | `/Users/giovannifulin/Documents/goalfi-frontend/CONTEXT/GoalFi LP Setup Document (V1.7).docx` |
| 5 | Dashboard master (CEO/Kami mock) | v9 EN | `/Users/giovannifulin/Documents/goalfi-frontend/CONTEXT/goalfi_dashboard_master_v9_en.html` |

Plain-text extractions of 1–4 sit beside them as `.txt` for grep/diff.

Code, pulled 2026-09-04:

- `risk-engine` @ `a8476f7f` (develop) — includes the brand-new Sub-Ledger A three-tier work.
- `goalfi-contracts` @ develop tip — includes `GoalFiVault_V6_10_DividendSurplus`.
- `goalfi-backend` @ `c03e2e8` (dev) — matches/feed/social only; no token or LP surfaces.
- `goalfi-frontend` @ `da4a7d2` + this pass.

## Verdicts

| Document | Verdict | What is genuinely outstanding |
|---|---|---|
| 1. Token Flow V3.4 | **Aligned, one panel unbuilt** | §XII's "Token Incentive (GOAL)" track and progress indicator have no implementation and no read endpoint. §XII also still describes the *deprecated* annual schedule ("which year is active, remaining for the year, daily amount"), which §9.1 V3.4 removed — a doc conflict to settle before it can be designed (**C1**). §XIII's open parameters stay open. |
| 2. Sub-Ledger A V1 | **Backend done, dormant, no UI** | `risk-engine/src/esgoal-distribution/sub-ledger-a.tiers.ts` implements all three tiers, the 20% ceiling, the accrual carry and the weekly Merkle batch, config-driven per §VII. It is flag-gated dormant (`SUBLEDGER_A_START_UNIX` / `SUBLEDGER_A_DISTRIBUTOR` unset), exposes no read surface beyond `GET /esgoal/allocation/:epoch/:wallet`, and has no frontend surface. The §VIII doc-sync tasks are **complete** (see rows 1 and 3). |
| 3. Whitepaper | **Aligned** | §5.7 already carries the three-tier model and the "~4 years, pace depends on growth" wording; the precise annual decay table is gone. §5.5's Line ② formula, §5.6's tiers, the loss waterfall and the pro-rata haircut all match V3.4/V1.7. The pitch deck contains no annual-distribution table, so §VIII's third sync task needs nothing. |
| 4. LP Setup V1.7 | **Aligned** | V1.7's Active TVL (`LP Equity + Retained Reserve`, carving out gCash + pending dividend pool) is implemented on-chain in `GoalFiVault_V6_6_LossReserve._activeTvl`, reserve health uses Retained only, `_reserveCapBps` is the 3/1.5/0.5/0% table, and loss cover draws from Retained alone. The frontend renders all three capital layers and the LP's `position × 3%` first-loss cap. Outstanding: the buyback carve-out exclusion (step 2, deliberately deferred until the buyback ships), Buzz Solo LP exit design (undefined by the doc itself), and the per-user deposit ledger. |
| 5. Dashboard v9 | **Shipped and QA'd** | v9 differs from the previously-audited mock only in the Token panel (quantity-first Free/Locked/Vesting, Buy/Sell, $GOAL price chart) — exactly the CEO screenshots covered by `CEO_DASHBOARD_GAP_ANALYSIS.md` and delivered in `ac3a286`/`a4e1718`. `design-qa.md` records P0/P1/P2 = none. Residual items are the data-blocked ones below (P&L history, APR curve, per-period boosted yield) plus the unhealthy-pool states the mock never drew. |

## Shipped in this pass (frontend, unblocked)

| Change | Spec | Files |
|---|---|---|
| Crisis-subsidy wipe warning + mandatory acknowledgement on the withdraw sheet. The vault calls `EsGoalVester.onPrincipalWithdrawn` on **every** principal exit, which burns 100% of still-vesting crisis esGOAL — identical for $1 and a full exit, irreversible — and the sheet said nothing. It now quotes the exact at-risk amount and blocks confirm until acknowledged. | Token doc §10.3 / §10.4 | `src/components/sheets/WithdrawLiquiditySheet.tsx`, `src/test/withdrawCrisisSubsidyBurn.test.tsx` |
| §12.1's mandatory volatility disclosure added to the Platform APR basis note (past rate, no smoothing, one match can move NAV, no guarantee of steady growth). | Token doc §12.1 | `src/pages/Profile.tsx` |
| §5.1's mandatory "up to 2.5x" disclaimer, as one shared constant, now printed beside the lock sheet's Projected Boost and inside the boosted-yield basis note. | Token doc §5.1 / §5.6 | `src/lib/boostMultiplier.ts` (`BOOST_PRORATA_NOTE`), `src/components/sheets/LockGoalSheet.tsx`, `src/hooks/useBoostedYield.ts` |
| Line ③ labelled as a time-limited subsidy rather than yield, with V3.4's pace wording (no "Year N of 4" claim). | Token doc §5.1 / §9.1 | `src/components/goal/RewardsCard.tsx`, `src/components/goal/goalUi.tsx` (`MutedNote`) |

### Second pass, after re-checking every row against the document text and the live engine

The first task table had four rows that no document asks for (a Platform APR curve appears
nowhere in v9), two already shipped (`nav-curve` `asOf`/window filtering, and
`/vault/dividend-ledger` — both verified live), two badly overstated (Your APR needs
`VAULT_DEPLOY_BLOCK` set, not a ledger built; boosted-yield periods need the round's
entitlement and haircut persisted, not new accounting), and eight document requirements
missing entirely. The corrected board — 32 items, every row traced to a document line — is at
https://claude.ai/code/artifact/9fed0606-6993-42af-b976-3b9c5d8740e9

Three of the eight missing items needed nothing from anyone and shipped in this pass:

| Change | Spec | Files |
|---|---|---|
| **Dividend records** beside the NAV curve. §XII's Real Yield track is "the NAV growth curve *+ the shareholder dividend pool's acceleration-dividend records*" — we shipped the curve only, and the curve is structurally silent about Line ② because dividends pay to the wallet and never touch the share price. `/vault/dividend-ledger` was already live and never called. Includes the sub-5-USDC accrued balance that §IV rolls forward, so a wallet with no payouts yet can tell "not funded yet" from "broken". | Token §XII · LP §IV | `src/components/dashboard/DividendRecordsCard.tsx`, `src/services/riskEngine.ts`, `src/hooks/useDashboardRequirements.ts`, `src/pages/Profile.tsx`, `src/test/dividendRecordsCard.test.tsx` |
| **Token position "% today"** from the live 24H price feed — the position is valued at the $GOAL price, so its day move is the price's day move, and the caption says so rather than implying the holding changed. | Dashboard v9 | `src/components/goal/TokenBalanceCard.tsx`, `src/components/goal/GoalSection.tsx`, `src/test/tokenPositionCard.test.tsx` |
| **LP position "% today"** from the NAV curve, gated on the curve actually spanning 24h. It does not on testnet today (two settlements, 15h apart), so it correctly renders nothing — a day-labelled figure off a 15-hour span would be invented. | Dashboard v9 | `src/lib/seriesChange.ts`, `src/pages/Profile.tsx`, `src/test/seriesChange.test.ts` |

The total-assets "+0.6% today" is the one delta that cannot ship this way — it spans wallet,
bets, LP and token, and no endpoint carries that history (board row B6).

Verification: `tsc -b --noEmit` clean; production build clean; full suite **59 files / 526
tests passed, 1 skipped**.

## Task table

Owner keys: **BE** = backend/risk-engine, **SC** = smart contracts (Jakub), **UX** = designer, **FE** = frontend, **PM** = product/risk decision.

| # | Owner | Task | Source | Blocks |
|---|---|---|---|---|
| B1 | BE | `GET /vault/subledger-a/status`: Tier 1/2A paid vs. hard cap, Tier 3 pool remaining, accrual carry, last daily distribution, `throttled`, implied APR, `asOf`. The state already exists in `esgoal_tier_state`; nothing reads it. | Token §XII, §9.1 | FE1, UX1 |
| B2 | BE | `GET /esgoal/subledger-a/:wallet`: Tier 1 / Tier 2A awards (amount + when), current Tier 3 weight, un-batched accrual, next batch time. Data exists in `esgoal_onetime_awards`. | Token §9.1.2–9.1.4 | FE2, UX2 |
| B3 | BE | Activate Sub-Ledger A on testnet: set `SUBLEDGER_A_START_UNIX` + `SUBLEDGER_A_DISTRIBUTOR`, publish the first weekly root. Until then esGOAL claim/vest and every tier surface are untestable by anyone. | Token §9.1, §X | FE2, QA |
| B4 | BE | Per-user deposit/withdrawal ledger so `/vault/your-apr` can leave `pending-deposit-data`. Every wallet still returns that status. | LP APR spec AC3 | FE6 |
| B5 | BE | Boosted-yield **period** accounting: period start/end, theoretical entitlement, actual paid, payout ratio, pool demand/available. Today only an annual entitlement + `prorated` boolean exist, so "$18.60 this period · 82% paid out" is unbuildable — never divide the annual figure by 52. | Token §5.6 | FE3, UX4 |
| B6 | BE | Expose the dividend distribution ledger (amount, token, timestamp, paid state, $GOAL price at distribution) for QA and Your-APR verification. | LP APR spec AC5 | QA |
| B7 | BE | Betting P&L history (`/profile/pnl-history` 404s today): 1D/1W/1M/1Y/All series, realized total, settled count, `asOf`, documented basis. | Dashboard v9 | FE4, UX7 |
| B8 | BE | Platform APR **history** series (the current endpoint returns one rate per window, not chart points). | Dashboard v9 | FE5, UX5 |
| B9 | BE | Add `asOf` to `/vault/nav-curve` and confirm `window` really filters; keep settlement steps unsmoothed. | LP APR spec | FE |
| B10 | BE | Formally deprecate `vault.estApy`, `estApyBoosted`, `rewardApr` — `estApy` reports 0.00 where `/vault/platform-apr` reports 2.56 for the same window. | LP APR spec | — |
| B11 | BE | Enable `DIVIDEND_SURPLUS_BUYBACK_ENABLED` once V6.10 `sweepDividendSurplus` is deployed, so Line ②'s surplus follows V3.1's buyback path instead of resting in the pool. | Token §5.6 V3.1 | — |
| B12 | BE | Retire the `target-apr` module (Chainlink Treasury feed, quarterly snapshot, `setTargetAprBps`). V2.8 deleted this mechanism outright and LP V1.3 reversed the Yield Buffer it served; it is dormant dead code implementing a reversed spec. | Token §5.1 (deleted) | — |
| C1 | PM | Settle §XII vs. §9.1: §XII still asks for "which year / remaining for the year / daily amount", which the three-tier model has no equivalent of. Decide the replacement content (suggested: tier caps consumed, Tier 3 pool remaining, last weekly distribution, throttle state). | Token §XII vs §9.1 | UX1, B1 |
| C2 | PM | Calibrate the still-open numbers: reserve-health thresholds (20/30/40%) under V1.7's smaller denominator, Sub-Ledger A tier thresholds/caps/ratios, the 20% network ceiling, Line ①'s rolling window (7/30/90d), and the LP 3% / reserve 3-1.5-0.5-0% figures. | Token §XIII, LP §VIII | SC, BE |
| C3 | PM | Confirm on-chain sybil detection for Tier 1/2A is feasible (Jakub / Ser G.) — the doc specifies none. | Sub-Ledger A §VII | B3 |
| C4 | PM | Doc fix: Token §3.4's note that "the deployed `lock()` performs no identity check" is stale — `VeGoalLock.lock` now reverts `NotLp()` when the caller holds no vault shares. | Token §3.4 | — |
| S1 | SC | Buyback engine + wiring (V6.8/V6.9) ship disabled: needs the live $GOAL/USDC DEX pool, a Treasury-health signal, and the slippage/dust params set. | Token §XI | S2, FE |
| S2 | SC | Then step 2 of V1.7's Active TVL: exclude the not-yet-executed buyback carve-out, once that balance exists on-chain. | LP V1.7 §V | — |
| S3 | SC | Rehearse the crisis-rescue chain end-to-end on testnet (Sub-Ledger B → force-locked crisis esGOAL → paper-hand burn). esGOAL supply is 0 and no root was ever published, so the crisis surfaces — including this pass's withdraw warning — are code-verified only. | Token §9.3, §10.3 | QA |
| U1 | UX | **Token Incentive panel (§XII)** — the one genuinely missing dashboard surface. Needs C1's content decision, then: tier chips with caps consumed, a pool-consumed progress bar (green→yellow), throttle/dormant/exhausted states. | Token §XII | FE1 |
| U2 | UX | Tier 1 / Tier 2A reward moments on the deposit and lock sheets: eligible, earned, cap-exhausted, and program-dormant states. Copy must not promise a reward while the pool can be exhausted mid-flow. | Token §9.1.2–9.1.3 | FE2 |
| U3 | UX | **Unhealthy-pool states.** The mock only ever draws a healthy reserve (28%, "Standard baseline · protected"); live testnet is 0.51% / "Full Shared Risk", i.e. reserve cap 0% and every shortfall back on LPs. That is the state that actually ships and it is undesigned — Safety Meter + Risk Exposure card. | LP §IV tier table | FE7 |
| U4 | UX | Boosted-yield period card: actual period payout, numeric payout ratio, annualized reference, FULL/PRO-RATED, expandable calculation. | Token §5.6 | FE3 |
| U5 | UX | Platform APR history curve, visually distinct from the independent NAV window selector; sparse-history and unavailable-window states. | Dashboard v9 | FE5 |
| U6 | UX | Resolve the Your-APR split conflict: the mock splits base + lock boost; we ship NAV appreciation + dividend return per APR spec §4.6. One of the two has to win. | Dashboard v9 vs APR spec | FE |
| U7 | UX | Betting P&L chart states (positive/negative/zero/loading/no-history/unavailable, settled count). | Dashboard v9 | FE4 |
| U8 | UX | Design pass over this pass's crisis-burn warning and acknowledgement (shipped on design-system defaults), plus accessibility specs for the new charts. | Token §10.3 | FE |
| F1 | FE | Wire the Token Incentive panel + progress indicator once B1 and U1 land. | Token §XII | — |
| F2 | FE | Surface Tier 1 / Tier 2A on the deposit and lock sheets once B2/B3 and U2 land. | Token §9.1 | — |
| F3 | FE | Replace the "period payout pending" state with real per-period figures when B5 lands (the layout already reserves the space). | Token §5.6 | — |
| F4 | FE | Feed `ProfitLossChart` real series when B7 lands (it currently renders its unavailable state). | Dashboard v9 | — |
| F5 | FE | Render the Platform APR curve when B8 lands. | Dashboard v9 | — |
| F6 | FE | Move Your APR from `pending-deposit-data` to live states when B4 lands. | LP APR spec | — |
| F7 | FE | Implement U3's unhealthy-pool visuals. | LP §IV | — |

### Nothing to do (verified aligned, listed to stop re-litigation)

veGOAL ratio table 0.35/0.60/0.80/1.00 (contract `ratioForYears`) · LP-only lock gate (`NotLp`, plus the frontend funnel) · MPs at 0.27397%/day and their proportional burn on both exit channels · proportional auto-unlock preview with the time-decayed 10% penalty · early-unlock penalty · esGOAL Option A/B (50% burn / 365-day vest) read from the vester, not hardcoded · Active TVL three-layer breakdown and reserve protection tier · LP `position × 3%` first-loss cap · Entry NAV + DAO management fee at deposit · instant-exit dynamic fee from the engine · T+24h queue · 5 USDC payout threshold and Tuesday 02:00 UTC batch · governance voting weight (holdings + locked) · token position Free/Locked/Vesting with Buy/Sell and the $GOAL price chart · Line ② entitlement formula and pro-rata haircut (engine-side) · V3.1 dividend-surplus sweep (code present, flag off).

## Third pass — 2026-09-07

Backend shipped **B1** (`GET /esgoal/status`, live and deployed) and **S3** (crisis-rescue
stress test); contracts added `TokenVesting.sol` for §10.1's Team/Investor unlocks. Kami
resolved **C1** ("proceed on the current conclusions"), **C2** ("ship with this set of numbers,
iterate on real data") and took **C7** as a doc fix. That cleared F1's last blocker.

**F1 shipped** — the §XII Token Incentive panel (Line ③), the last genuinely missing dashboard
surface:

- `src/components/goal/TokenIncentiveCard.tsx` — tier caps consumed, pool remaining, §XII's
  green→amber progress bar over the whole 300M, the reference daily rate, the carry the 20%
  ceiling has clipped, the accrual/payout/vest cadence, and §5.1's mandatory "time-limited
  subsidy, not platform yield" label.
- `src/lib/line3Status.ts` — the phase derivation, with tests. This is the part that matters:
  every interesting state shows a zero. The live engine reports `distributedTokens: 0` with
  ~523K tokens carried at epoch 5, i.e. weeks of accrual with the ceiling clipping every day.
  Rendered naively that is indistinguishable from a broken programme, so the panel names the
  phase — idle / accruing / throttled / distributing / exhausted — and each phase carries its
  own sentence.
- A wallet's pending accrual is shown as accrued-not-granted: the 365-day clock starts at the
  weekly Merkle root, so it is deliberately not presented as a claimable balance.

Deliberately not claimed: whether the programme has "started". `currentEpoch: 0` means either
"no start timestamp configured" or "the first week", and the payload cannot separate them.

**Two small follow-ups for backend, from building against the shipped shape:** `/esgoal/status`
carries no `asOf`, and no explicit `throttled` flag (the frontend infers it from
`carriedTokens > 0`). Both were in B1's original ask.

Still blocked, verified live on 7 Sep: B2 (only the pending accrual half shipped — no Tier 1/2A
award history, no Tier 3 weight), B4 (`pending-deposit-data` for every wallet), B5, B6, B7.

Verification: `tsc -b --noEmit` clean; production build clean; full suite **63 files / 560 tests
passed, 1 skipped**.

### FE-1 reversed — 2026-10-09: winnings are paid out automatically, there is no manual claim

**Read the FE-1 section below as history, not as the current design.** Claiming is automatic on
the backend, so the app has no claim step: the "Winnings to claim" card, the TO CLAIM badge on won
tickets, `useClaimableWinnings`, `lib/claimableWinnings.ts` and the `getClaimableWinnings` read
were all removed. A won ticket shows WON and nothing else. Do not rebuild a claim CTA; if a won
bet looks unpaid, that is a settlement/backend question, not a missing frontend button.

Why it existed: the vault credits `claimableWinnings[player]` on settlement and
`withdrawClaimable()` is `msg.sender`-keyed, so the old code assumed the player had to send it.
That assumption was wrong for the product — a tester asked "do winning bets need to be claimed?"
and the answer is no. Also stale: the RE-8 row below (`POST /bets/claim`) — the app never calls it.
**Unverified from this repo:** neither `goalfi-backend` nor `risk-engine` origin/develop (checked
2026-10-09) shows the code that pays out, so confirm the mechanism with the backend dev.

### FE-1 and FE-2 shipped — 2026-09-11

**FE-1** (`107441f`) — a "Winnings to claim" card under Available Cash, and a TO CLAIM marker on
won tickets. Three findings from building it:

- **PM-3 was answered by the contract, not by product.** `withdrawClaimable()` reads
  `claimableWinnings[msg.sender]`, so the claim can only be sent by the player. Through
  `useSmartWrite` a CDP smart account still claims gaslessly on the paymaster and only an EOA
  pays gas — the same deal as every other action in the app.
- **`POST /bets/claim` cannot work as written** (new row RE-8 below). `executeRelayerClaim`
  simulates with `account: wallet` but signs with the relayer's key, so on-chain it claims the
  relayer's own empty balance and reverts `Illiquid()` into a 500.
- **Illiquidity is a state, not an error.** The contract reverts when the balance exceeds
  `freeAssets()`, and free assets fall as open bets lock collateral. The card disables the
  button and names what the vault can pay rather than offering a guaranteed revert. A failed
  chain read goes the other way — an unknown is not a refusal, so the claim stays offered.

The marker's copy stays wallet-level ("To claim", not "this bet is unclaimed") because the
contract keeps one balance per wallet, not one per ticket. Bet History deliberately does not
repeat it — one wallet-level fact does not need three surfaces.

**FE-2** (`34d79fa`) — the losing-pool re-test found three components still drawn for a winning
one: both APR tiles sat on a fixed green wash under their sign-coloured figures; the NAV chart
hardcoded stroke, fill and dots to `#00E676` and drew the falling curve in the gain colour beside
the red APR figure for the same period; and Reserve health painted the water level *and the cap*
in one fixed lime, so 0.51% at Cap 0.0% looked like a healthy 28% at Cap 3%. All three now take
their colour from the state. Tests pin the live figures.

**Note for UX-1:** this closes the *colour* half of the unhealthy-pool gap. The layout half is
untouched and still needs a designer — a losing pool has no explanatory copy anywhere, and the
Fully Shared tier says what the reserve will not cover without saying what an LP should do.

| # | Owner | Task |
|---|---|---|
| RE-8 | BE | `POST /bets/claim` claims the relayer's own balance, not the player's — `withdrawClaimable()` is `msg.sender`-keyed. Either remove the endpoint or add a `withdrawClaimableFor(address)` to the vault (SC) and route it through that. The frontend claims from the user's wallet and does not depend on it. |

## Fifth pass — 2026-09-13/14

`risk-engine` and `goalfi-backend` re-pulled: **no new commits since 2026-09-11**, and a live
re-probe confirms nothing the frontend was waiting on has moved. `/profile/pnl-history` and
`/profile/quests` still 404; `/esgoal/status` still ships no `asOf` and no `throttled`; there is
still no Platform APR series. Sub-Ledger A is accruing normally (distributed 2,017 → 2,486
tokens, carry 1.22M → 1.57M, still epoch 6).

So rather than wait, three things shipped and three open product decisions are now closed.

### Product decisions — taken as CTO, 2026-09-14

**PM-2 — does v9 want a Platform APR history curve? No.** It appears in no mock, and the NAV
step chart already carries the history: spec §3.4 makes that chart the *evidence* for the APR
figure beside it. A second time series over the same data, showing the annualized derivative of
it, would be two charts of one dataset — and the annualized view is the noisier of the two, which
is why §3.2 already refuses a real-time APR window for the same reason. **Closes FE-5, RE-7/B8,
and the APR half of UX-5.** Three tickets removed rather than built.

**PM-1 — is on-chain sybil detection for Tier 1/2A feasible? Proceed without it, bounded and
monitored.** The tiers are live and paying, so "decide later" is itself a decision. The exposure
is bounded by the pool caps in a way the doc never spells out:

- Tier 2A is effectively self-defending. It needs a **$500 lock for at least a year**, and the
  1-year coefficient is 0.35, so the award is $8.75 on $500 of capital locked for twelve months.
  Splitting that across wallets multiplies the locked capital, not the yield.
- Tier 1 is the farmable one — $100 deposited, $1 awarded, one shot per wallet — and its whole
  pool is **15M tokens, 5% of the programme**. A sybil who exhausted it entirely would need
  150,000 funded wallets and would capture 5% of Sub-Ledger A.

So the decision is: ship, don't gate the UI, and **monitor Tier 1 `paidTokens` on
`/esgoal/status`** — it stands at 1,080 of 15,000,000. The trigger to revisit is Tier 1
consumption outpacing Tier 3 distribution, which is the signature of farming rather than use.
Jakub still owns the question of whether detection is *possible*; this decides only that the
programme does not wait for the answer.

**PM-3 — what does a bettor see between "won" and "claimed"? Closed by the contract**, not by
product: `withdrawClaimable()` is `msg.sender`-keyed, so the player sends it. Through
`useSmartWrite` a CDP smart account claims gaslessly on the paymaster and only an EOA pays gas.
Shipped in `107441f`.

**UX-1 — the losing-pool copy ships now, the layout review folds into UX-3.** Five surfaces have
already shipped on design-system defaults with a review pass behind them; making the one that is
live and unexplained wait for a Figma node would be the only inconsistent choice here.

### Shipped in this pass

| Change | Why | Commit |
|---|---|---|
| **The deposit sheet quotes the price the vault mints at.** `/vault/entry-nav.currentNav` is `totalAssets / totalSupply` = **1.0341**; the vault overrides the ERC4626 conversions to price off `lpNav()`, and `convertToAssets(1 share)` = **1.013663**. The 2% gap is player money inside `totalAssets` — $456.90 gCash + $22,173 unclaimed winnings (ADR-002). The tile exists to say whether this deposit mints above or below the LP's weighted entry, and the wrong basis **inverts that answer** for anyone sitting between the two figures. Now read straight off the vault, with no fallback: a dash costs one unknown, a wrong entry price costs the decision. | LP V1.7 · ADR-002 | `d63d88e` |
| **Inline loss notes on both APR tiles**, shown only while the figure is negative. §12.1's full disclosure is complete but sits behind an (i), so the largest number on the screen was unexplained unless tapped. | Token §12.1 · UX-1 | `98931b8` |
| Test fixtures + the losing-pool colour work from the fourth pass. | — | `0c3d8af`, `34d79fa` |

### New backend rows

| # | Owner | Task |
|---|---|---|
| RE-9 | BE | `/vault/entry-nav.currentNav` and `/vault/deposit-info.currentNav` both compute `totalAssets / totalSupply`, which this vault does not price shares by — 1.0341 against the vault's own 1.013663. The engine's `profile/wallet` handler already carries a comment saying canonical NAV is the LP-equity share price "NOT the raw totalAssets/totalSupply ratio (which counts player gCash)"; these two fields were never brought in line. The frontend now reads the vault directly and no longer depends on either. |
| RE-8 | BE | (from the fourth pass) `POST /bets/claim` claims the relayer's own balance. |

### Still blocked, verified 2026-09-13

FE-3 ← BE-1 (`/profile/pnl-history` 404) · FE-4 ← RE-1 (`asOf` + `throttled`) · RE-2, RE-3, RE-6
unchanged · SC-1 through SC-5 unchanged.

Verification: `tsc -b` clean, production build clean, **77 files / 715 tests passing, 1 skipped**.

## Sixth pass — 2026-09-14 · the frontend has delivered all five documents

All three repos re-pulled. `risk-engine` had diverged (one local docs commit, four remote); the
local commit was rebased onto `origin/develop`, nothing lost. `goalfi-backend` and
`goalfi-contracts` unchanged.

**Sergei shipped B7 and B6 overnight, and both are wired.** That closes the last visible hole
in Dashboard v9.

### Correction to the previous board

B7 was filed under **matches-api** for a week. It is on the **risk engine** —
`GET /v6/risk-engine/profile/pnl-history?window=&wallet=`. The frontend was probing
`/matches/api/v1/profile/pnl-history`, which is why it read as 404-forever. The row was never
Allen's; it was Sergei's, and he delivered it.

### Dashboard v9, panel by panel — complete

Every visible element of `goalfi_dashboard_master_v9_en.html` now has an implementation:

| v9 panel | Status |
|---|---|
| Total assets header, 4 rows, "% today" | ✅ — "% today" from B6, live today |
| Betting / LP / Token switcher | ✅ |
| Active + finished bets | ✅ (plus the TO CLAIM marker v9 never drew) |
| Profit/Loss, 1D–All | ✅ — B7, shipped this pass |
| My LP position + "% today" + current NAV | ✅ |
| Your APR = Base yield + Lock boosted yield | ✅ (U4) |
| NAV step chart, Live/7D/30D | ✅ |
| My risk exposure (position × 3%) | ✅ |
| Platform vault health — Global TVL, Active TVL, LP equity, Retained reserve, health + cap | ✅ |
| Platform APR + volatility label | ✅ |
| My token position, Free/Locked/Vesting, Buy/Sell | ✅ |
| $GOAL price chart, 24H | ✅ (price feed is stale — RE-3) |
| Lock status: boost m, veGOAL, MPs, add/early-unlock | ✅ |
| Lock boosted yield this period, % paid out, why | ✅ (B5) |
| Token incentive vesting (Sub-Ledger A) | ✅ |
| Crisis rescue subsidy (Sub-Ledger B) | ✅ |
| Governance voting weight | ✅ |

### Verdict — all five documents

| Document | Frontend | What is left, and whose |
|---|---|---|
| Token Flow V3.4 | **Delivered** | RE-4 (buyback flag), RE-5 (dead `target-apr` module). §XIII parameters deliberately left to calibrate on real data. |
| Sub-Ledger A V1 | **Delivered** | Nothing. Live, distributing, fully wired. PM-1 decided. |
| Whitepaper | **Delivered** | Nothing. |
| LP Setup V1.7 | **Delivered** | SC-1 (ADR-002 carve-out), SC-2 (exit fee unverified), SC-4 (buyback carve-out). All contracts. |
| Dashboard v9 | **Delivered** | Nothing. Last hole closed this pass. |

**Nothing on the five documents is now waiting on the frontend.** What remains is ledger
integrity, two backend consistency bugs, and the contract queue.

### What would embarrass us in a CEO demo — and none of it is a missing feature

1. **The vault does not balance.** `/vault/reconciliation`: `reconciled: false`, $1,088
   unaccounted, solvency **−$21,085**, risk denominator overstated **26.9%**. Every figure the
   dashboard renders is a correct rendering of a ledger that does not add up. (RE-6, SC-1)
2. **The $GOAL price is 41.6 days stale.** `/vault/goal-price.asOf` = 1785777408. The token
   position, its "% today" and the price chart are all frozen at $0.1000. (RE-3)
3. **Platform APR is negative** — −3.10% / −6.27%. Real, correctly rendered, and now explained
   on the card face. Worth briefing rather than discovering live.
4. **Two endpoints disagree on Active TVL** by $1,088 — `/vault/health` vs
   `/vault/dividend-rate`. (RE-2)

### Shipped this pass

| Change | Commit |
|---|---|
| P&L chart on B7 — working window selector, realized-basis caption, and an empty window rendered as "nothing settled" rather than "$0.00". | `95f4a46` |
| Today's PnL on B6, with signed-zero normalised: the payload sends `"-0.00"` and `-0 >= 0` is `true` in JS, so a flat day would have rendered as a green gain on the page's largest number. | `95f4a46` |

Verification: `tsc -b` clean, production build clean, **79 files / 736 tests passing, 1 skipped**.

## Seventh pass — 2026-09-14 evening · e2e on the deployed build

### Correcting the sixth pass

The sixth pass said "all five documents delivered" and marked LP V1.7 green. **That was too
generous.** The documents specify invariants as well as features, and LP V1.7 §V defines Active
TVL as a risk denominator with player-owed money carved out. Production violates that by $22,173
(SC-1). The features are built; the document is not done. LP V1.7 is now amber.

The right phrasing is: **every feature in the five documents is built. One invariant is unmet,
and it is one contract change.**

### Sergei's two claims, checked

| Claim | Verdict |
|---|---|
| "Fixed same day with LP indexing deployment" (ADR-003 indexer ABI) | **Confirmed.** `admin/settlement/booking-repairs` returns `pending: 0` — no matches awaiting P&L repair. |
| "Already implemented by someone; I added 90D window & alerts" (Line ① rolling window) | **Confirmed and now consumed.** `81b158d9` adds 90D to `/vault/platform-apr` and `/vault/nav-curve`, plus `NavDataAlerter` for the null-NAV path both the dividend batch and Your APR were silently treating as a genuine 0%. Frontend picked it up in `e730022`. |

This also **downgrades RE-6**: the reconciliation gap is not an open mystery. The queue is
drained; what is left is SC-1's carve-out plus the $1,088 residue ADR-001 already documents as an
accounting artefact rather than sweepable money.

### The e2e pass — one real find

Walked `test.app.goalfi.io` in a browser. Feed, Trade Hall, match list, match detail (5D radar,
expected strength score, AI summary, the weighted dimension breakdown), Buzz's Phase-2 teaser and
the signed-out Profile all render correctly.

**`GET /trade/parlay/default-legs` 404s once per route change and always has.** matches-api only
ever exposed `parlay/smart`; the default-legs route has no controller and no history. The call
seeded nothing into the parlay cart and reported itself through `.catch(console.error)` on every
mount. Removed in `3cb6fbd`.

Worth noting *why* six source-level passes missed it: the UI looked correct throughout, because
an empty parlay cart is also the correct state for a new session. Only the console disagreed.
**An e2e pass finds a different class of defect than a spec review, and this board had never had
one.**

**Gap in this pass:** the LP and Token dashboards sit behind the wallet sign-in, so the claim
card, APR tiles, NAV chart and P&L chart are verified by test and against live payloads, not by
clicking them in the deployed app. Closing that needs a signed-in session.

Verification: `tsc -b` clean, production build clean, **80 files / 741 tests passing, 1 skipped**.

## Eighth pass — 2026-09-14 · signed-in e2e, gap closed

Walked the LP, Token and Bets tabs on `test.app.goalfi.io` with a signed-in wallet
(`0x22F2…8A2F`). This closes the gap the seventh pass left open.

### Confirmed working, end to end

- **Total Assets $19,946.41 with Today's PnL −$0.01** — B6 rendering live.
- **Your APR (Live) −93.50%** with the sign colour, the base/lock split and the inline loss note.
- **Reserve health 0.51% · Cap 0.0% · Fully Shared**, red, with the "reserve contributes nothing"
  note. The unhealthy tier renders correctly.
- **Dividend records** correctly explaining *why* nothing has paid: "reserve health must pass 20%
  — it is at 0.51%".
- **P&L chart +$19,577.52 · All · 7 settled**, with the realized-only caption — shipped this
  morning, working on the first signed-in look.
- **Token tab**: position, Free/Locked/Vesting, lock status (4y, ratio 1.00, veGOAL 95.03, MPs
  4.48 + ~0.26/day), Sub-Ledger A tiers with the 20%-ceiling carry, a **published Week 5 batch of
  1.08 esGOAL ready to claim**, and the wallet's Tier 3 network share.
- **Claim-winnings card correctly absent** — `claimable-winnings` is `"0"` for this wallet, so
  the "none" state is doing its job rather than failing silently.

### Three faults found, all backend

| # | Fault | Detail |
|---|---|---|
| **RE-10** | `/vault/dividend-preview` **400s on a negative `line1Rate`** | "line1Rate must be a non-negative number". Line ① is −3.10%, so the **entire Rewards section rendered "—"** — boost, entitlement and period. A rule written when the pool was assumed profitable. Frontend now clamps at zero (`8814f1c`); the engine should accept a negative rate and return a zero entitlement. |
| **RE-11** | **Global TVL is BELOW Active TVL** | `/vault/health` reports `globalTvlUsd 85,455.23` against `activeTvlUsd 103,548.62`. That is definitionally impossible — Global is the display total *including* player chips, Active *excludes* them. It appeared when a player claimed $19,638.52 of winnings: real USDC left the vault, `globalTvl` followed it down, and `activeTvl` did not notice because the ledger never counted the liability. **This is ADR-002's feedback loop made visible on the dashboard**, and it reads as nonsense to anyone looking at the vault health card. |
| **RE-12** | **Two different "my LP position" figures on one screen** | The LP card shows `$39.14` (`profile/wallet.vault.currentValue` = shares × NAV), while `/vault/risk-exposure` returns `lpPositionUsd 32.46`, so the risk card shows `$0.97 = My Position × 3%`. A user multiplying the number above it gets $1.17. The two endpoints disagree on the wallet's share balance (38.61 vs ~32.02). |

Also worth flagging, not a bug: `profile/wallet.vaultHealth.safetyMeter` reports **0.62%** while
`/vault/health.healthPercent` reports **0.51%** — reserve over `globalTvl` versus over
`activeTvl`. The frontend renders the `/vault/health` figure, which ADR-001 makes authoritative,
so the screen is right; the two endpoints still disagree.

**What this pass proves about method:** eight spec reviews over the source found none of these.
All three need a signed-in session against live data, and two of them only exist *because* the
pool went negative and a player claimed. Source review cannot find a rule the engine only
enforces under conditions the source never describes.

Verification: `tsc -b` clean, production build clean, **81 files / 742 tests passing, 1 skipped**.

## Ninth pass — 2026-09-14 · Jakub's review. Four of my rows were wrong.

Checked each rebuttal against the source and the chain rather than taking it on trust. **All four
hold, and so does the new finding.** Corrections below; the board is updated.

### What I had wrong

| My row | Correction | Verified how |
|---|---|---|
| SC-3/4 — "buyback engine ships disabled" | **Both halves are enabled.** `buybackSettlementEnabled` is `true` on-chain and `buybackRouter` is set. It does not fire for three reasons, none of them a missing feature: the carve-out needs reserve health ≥20% and we are at 0.62%; the fee source has earned $9.70 total, so its 50% share is far under the $50 dust floor; and **`buybackTreasuryHealthBps` is 0 and no keeper ever updates it**, so health-based buybacks would accumulate rather than burn even if they fired. The keeper is the real gap. | Read on Base Sepolia: `buybackSettlementEnabled true`, `buybackTreasuryHealthBps 0`, `buybackRouter 0x94cC0AaC…` |
| SC-2 — "the 3.5% instant-exit fee was not charged" | **The withdrawal was correct.** That tx is `executeSecureWithdraw(user, 2000000, 0)` on 28 Aug — the **delayed** channel, which is zero-fee **by design**. The instant channel charges via `writeSecureWithdraw`. And the fee is not a flat 3.5%: it is a UR curve, 3.4% at 40% UR. **Row deleted.** | Jakub's tx read; consistent with `/vault/instant-exit-fee` returning `feeBps 340` at `urBps 4000` |
| RE-5 — "delete the dead `target-apr` module" | **Not dead.** `src/price/goal-price.service.ts:3` imports `AGGREGATOR_V3_ABI` from `../target-apr/target-apr.service`. Deleting the directory breaks the $GOAL price oracle. Move the ABI out first, then delete. | `grep -rn "target-apr" src` |
| RE-6 — "drain the queue to fix reconciliation" | **The queue cannot fix it.** It only catches skips from now on; the 22 affected matches predate it and have no rows. That is the repair-plan script, which is its own signed-off step. The −$21,085 is also the same test-bet-dominated figure as the NAV one, with the same 0.44% caveat. | `admin/settlement/booking-repairs` → `pending: 0`, i.e. empty for the reason he gives |

And one more, which I had called a quick win: **SC-1 / ADR-002 is blocked behind the facet split**,
exactly like a dedicated parlay entry point. Carving `claimableWinnings` out of `_activeTvl()` is
a contract change of the same 11 bytes. It is not "one contract change away" — it is "after the
facet split", and it should be scheduled with it rather than ahead of it.

### The finding that outranks everything on this board

**There is no parlay settlement path in the risk engine.** Verified: `src/settlement/` contains
zero references to parlay, and the only settle method is `settleSingleBet`. Parlays are queried
for risk exposure and rendered on the profile, and have never been settled.

- **All 9 parlays ever placed are still open**, $367.40 of stake, oldest from block 44695666.
- They hold **$5,918 of the $6,055 in `lockedAssets`** — confirmed on-chain at **$6,054.62**.
  That is the unexplained lock this board has been carrying as a mystery.
- `lockedAssets` comes straight off `freeAssets`, which gates **LP withdrawals and
  `withdrawClaimable()`**. Today `freeAssets` is $79,400 so nothing is actually blocked, but the
  drag is structural and grows with every parlay placed.

The parlay **booking event** Jakub was asked to gate before mainnet is the *last* step of a
feature whose *first* step does not exist. Scope the settlement path, not the event.

Two things settled while scoping it:

- **Namespace for the ADR:** `matchId = (1 << 255) | ticketId`. Top bit set means parlay,
  reversible, audit-separable.
- **Prerequisite:** `OnChainService.finalizeMatchSettlement` takes `matchId: number`
  (`src/onchain/onchain.service.ts:362`) and ticket ids are `uint256`, so any offset rounds past
  `MAX_SAFE_INTEGER`. **Widen to `bigint` before anything is namespaced.** Confirmed — the
  function signature is `number` and the call does `BigInt(matchId)`, which converts *after* the
  precision is already gone.

Jakub's guard analysis is also correct and needs no action: `finalizeMatchSettlement` guards on
`matchFinalized[matchId]`, keyed per id, and V6.9 routes both flag branches through `super`, so a
synthetic id is an independent key and cannot collide with a real fixture.

### Frontend impact: none

Parlays sitting open forever is a faithful rendering of a vault that never settles them. The P&L
chart's `settledCount` excludes them correctly, and its "realized only — settled bets" caption is
already the honest statement. Nothing to build or hide here; the fix is entirely engine-side.

One piece of frontend hygiene this surfaces: `readDynamicFeeRate` in `src/hooks/useVaultWrites.ts`
is exported, **never consumed**, and falls back to a hardcoded `0.035` — the flat 3.5% Jakub just
corrected. The live path uses `/vault/instant-exit-fee`, so no user has ever seen it, but it
should go before someone wires it up.

## Tenth pass — 2026-09-16 · the last two frontend rows close

All three sibling repos re-pulled. `goalfi-backend` unchanged at `13096b3`. `risk-engine` has one
new commit, `9086c19e` — **ADR-001/002/003 accepted**, and the contradiction between the first two
settled rather than restated. It changes no endpoint and no payload, so nothing here had to move,
but two of its rulings are worth recording because they confirm frontend decisions already shipped:

- **The risk denominator is now stated as a bound** — size against the *lesser* of `snapshot[1]`
  and `riskCapitalUsd` — rather than ADR-001's "match the contract" against ADR-002's "not when
  matching it means sizing against 27% more capital than exists". The dashboard reads the
  authoritative figure either way, so this is engine-side only.
- **Parlays keep the `isParlay:false` booking filter and get their own settlement event at
  final-leg resolution.** That is SC-0 restated as an accepted decision, not a new task, and it
  confirms the ninth pass's "frontend impact: none".

With that, **every remaining row on the board is backend or contracts.** The two UX rows that were
still open are closed below.

### UX-3 — the review pass over the Figma-less surfaces

Eight surfaces shipped on design-system defaults with this pass owed against them. Walking them
found one defect repeated four times rather than eight separate ones.

**Four cards had each grown their own copy of the "could not load, retry" block** — Token
Incentive, Tier Position, Dividend Records and Risk Exposure — copied from each other rather than
from a reviewed original, so all four carried the same two faults:

- **The retry control was a 24px target**, `p-1` around a `size-4` icon: a little over half the
  44px minimum, on the only interactive element in the block, appearing exactly when the user is
  already frustrated. On the $Goal tab two of them can stack a few pixels apart.
- **The message was not announced.** A panel silently swapping its numbers for an amber box tells
  a sighted user plenty and a screen-reader user nothing.

Now one `RetryNotice` component, used by all four. `role="alert"` rather than `aria-live="polite"`,
because this replaces content the user asked for with an explanation of why it is missing — the
matching *loading* states stay polite, and the two that still read a bare "Loading…" now name what
they are loading. The 44px target is a `::after` overlay, not a bigger button: the box was
design-QA'd at its current height, and growing it would push every card below it down on the one
render where that is least welcome.

### UX-1 — the layout half, closed

The fourth pass closed the colour half and left this: *"a losing pool telling an LP what to do,
rather than only what the reserve will not cover."* That is exactly what the risk card did — it
stated the absorption rule and stopped, which at the Fully Shared floor leaves an LP with a number
and no next step.

Each tier now carries an `actionNote` beside its `absorptionNote`, rendered under the figures in
the tier's own colour so it reads as a consequence of the tier rather than a separate alarm.
`null` at Maximum Protection, where an action line would only manufacture alarm.

Every one states a **mechanism, never a recommendation** — which lever exists and what pulling it
costs. An LP deciding to stay or leave is making a financial decision the product has no business
making for them; leaving them to guess at the mechanics is what the row was about. At the floor:
holding keeps full exposure, withdrawing ends it — instantly for the utilisation fee, or free
through the queued channel — and either exit burns Multiplier Points. Both channel facts verified
against `WithdrawLiquiditySheet` before being written into the UI, and a test asserts the copy
never acquires "you should" / "we recommend" / "consider".

The Reserve Health tile's own floor note was trimmed to state the fact only, and now points at the
risk card below it for the levers. Two action lines one card apart read as two instructions.

### Today's PnL — the CEO's note, checked against the engine

**No change required; the sounder of the two options is already what shipped.** The CEO's rule —
*cash inflows and outflows must not be treated as gains or losses* — is enforced on both sides of
the fraction in `PortfolioChangeService`:

- **Numerator:** `goalLeg + lpLeg + betsLeg` — $GOAL price movement, LP NAV movement, and P&L on
  bets settled in the window. A deposit, a withdrawal, a token purchase and a new stake are all
  absent by construction.
- **Denominator:** `tokenAssets + lpPosition + activeBets`, with wallet cash explicitly excluded —
  `vault.service.ts:1205`, and the engine's own field comment says so.

So Sergei's scenario — a large cash balance flattening the other assets — cannot arise: cash is
not in the base. Dropping the module is therefore unnecessary, and would remove the only
portfolio-level performance figure on the page.

**One residual caveat, engine-side and already documented.** The legs multiply *current* holdings
by the *old* price/NAV ("Option A"), so a position opened inside the 24h window rides the full
period's delta on capital that was not held for it. That is the one way an inflow can still tint
the figure. It overstates or understates performance, never invents it from the cash movement
itself, and the exact fix ("Option B" — segment-weighted sums from ERC20 `Transfer` checkpoints)
is specified in `portfolio-change.service.ts`. Filed as **RE-13**, not a blocker.

### New backend row

| # | Owner | Task |
|---|---|---|
| RE-13 | RE | `PortfolioChangeService` legs use current holdings against the baseline price/NAV (Option A), so a position opened inside the 24h window rides the full period's delta on capital not held for it. The CEO's rule that inflows must not read as gains is met in principle — cash is excluded from both numerator and denominator — but this is the residual case. Option B is already specified in the file's doc comment. |

Verification: `tsc -b` clean, production build clean, **82 files / 755 tests passing, 1 skipped**.

## Eleventh pass — 2026-09-16 · the parlay thread, and a record that was already wrong

Jakub's scoping reply concedes nothing new against the board — the four rows he corrects were
already accepted in the ninth pass (SC-2 deleted outright, `target-apr` staying until
`AGGREGATOR_V3_ABI` moves, the repair-plan script kept as its own step, and SC-1 no longer
described as "one contract change"). His addition is that **ADR-002 is blocked by the same bytes
as the parlay entry point**: carving `claimableWinnings` out of `_activeTvl()` is a contract
change, so it queues behind the facet split exactly as the per-leg arrays do. One gate, two
tracks — recorded here because the board had them as independent rows.

### The frontend finding — parlays carry only leg 1's market

Found reading `BetConfirmationFlow` for the ABI change, not on chain. `placeBet` takes ONE
`marketType`/`selectionIndex`/`lineValue` for the whole ticket, and the flow filled all three
from `betFlowParlayLegs[0]`. A ticket of "Over 2.5" + "Barcelona Win" + "Under 1.5" is therefore
recorded on-chain as **three legs of Over 2.5**, and nothing said so.

No money is wrong: the stake and the combined odds are the ones the user was quoted, and parlays
settle off `matchIds`, not off this field. What is wrong is the on-chain record of *what was
picked*, for every leg after the first.

Two consequences beyond the frontend:

- **It argues for voiding the 9 rather than migrating them.** JP's caveat is that
  `voidMarketAndRefund` returns the stake, not winnings, so any of the 9 that would have won gets
  less. With leg 2+ market data unreliable, *which of them would have won is not a determinable
  question* — so it is not a tradeoff to weigh, and the clean refund is the only evaluable option.
- **It is a second, independent reason for the per-leg arrays.** They do not only enable
  settlement; they repair a record that is already wrong.

Shipped as visibility, not a block (`4549ef6`): `encodeParlayMarket` encodes every leg, still
sends leg 1's encoding byte for byte, and returns `divergentLegIndexes`. Legs agree only when
market type, side AND line all match — the ticket carries one `lineValue`, so Over 2.5 and Over
3.5 diverge as surely as 1X2 and O/U. Refusing a mixed parlay would remove a product the user can
legitimately build; the fix is the arrays, not a narrower cart.

### Timing recommendation on the void

Run it now rather than waiting for the new event structure. The $5,918 comes off `lockedAssets`
into `freeAssets` immediately, and `freeAssets` gates `withdrawClaimable()` — `/vault/reconciliation`
reports **$2,234.07 claimable across 5 wallets** today, down from $22,173 across 7, so players are
actively claiming and the lock is in their way. Nothing about the refund path depends on the
contract change.

### Live figures, re-read 2026-09-16

| Field | Value | Note |
|---|---|---|
| `reconciled` | `false` | unchanged |
| `solvencyUsd` | −21,085.15 | unchanged; test-bet-dominated, 0.44% caveat |
| `unaccountedUsd` | −18,851.08 | tracks the claimable-winnings drawdown |
| `riskDenominatorOverstatementPct` | **2.7** | was 26.9 — improved, not fixed |
| `claimableWinningsUsd` / wallets | 2,234.07 / 5 | was 22,173 / 7 |
| `globalTvlUsd` vs `activeTvlUsd` | 85,204.44 vs 103,548.62 | RE-11 still inverted |
| `goal-price.asOf` | 1785777408 = 2026-08-03 17:16 UTC | **43.8 days stale** |

### New row

| # | Owner | Task |
|---|---|---|
| RE-14 | BE (Sergei) | **Re-fetch the V6.4 `BetPlaced` block range.** Widening `lineValue` to `int256` changed `topic0`; the indexer kept decoding the old signature, so bets placed after 12 August were never indexed at all. The ABI fix is merged, but those logs were never persisted and will not replay — the range needs re-fetching from chain before we know how many rows genuinely lack a placed-time. Jakub confirms it is on no one's list. Frontend needs no change either way: `betHistory.ts` already omits `placedAt` and `formatHistoryDate` renders `—`. |

Verification: `tsc -b` clean, production build clean, **83 files / 764 tests passing, 1 skipped**.
