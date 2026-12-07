# Parlay Design Specification V3.2 — status against the code, and what "done" needs

Source: *GoalFi Parlay Design Specification V3.2.docx* (CEO, received 2026-10-06; kept in
`CONTEXT/` with a `.txt` copy — gitignored, on disk only). No comments or tracked changes
in the file. It **replaces** *GoalFi_Parlay_Design_and_UI_Spec.docx* (shared 2026-09-29,
unversioned — assumed to be V3.1), which has been deleted from `CONTEXT/`.

Checked 2026-10-06 after `git fetch` on all four repos, against:

| Repo | Revision | Note |
|---|---|---|
| goalfi-frontend | `main` @ `82301be` | |
| risk-engine | `develop` @ `e2f3a570` (up to date, 6 local commits ahead of origin) | **Plus branch `origin/feat/parlay-spec-v32-alignment` @ `afa8d90f`** (2026-10-06, 0xneuraldev) — **not merged, not deployed.** |
| goalfi-backend | `dev` @ `1ca7756` | up to date |
| goalfi-contracts | `develop` @ `ccc278a` | up to date |

Backend status below is read from that code. Where a behaviour exists **only on the
unmerged branch** it is marked **(branch)** — do not tell the team it is live.

> **Authority (Kami, 2026-09-29, still the working rule):** the docx fixes the parlay
> **logic**. Its visuals are reference only — the UI follows Tomy's current design. V3.2
> drops the ASCII mocks entirely, which settles the old USDT / 5-leg-receipt mock
> questions. "The Shelf" (§4) is the existing Trade → Parlay tab, not a new screen.

---

## 0. What V3.2 changed (and what that does to the old status)

V3.2 is a rewrite, not a patch. It adds an odds-generation section (§2), a per-ticket
payout cap (§1.3), and the whole risk-engine design (§8). It also **reverses or closes**
several things the old doc left open:

| Topic | V3.1 / old doc | V3.2 | Effect |
|---|---|---|---|
| Leg counts | "3 and 5 only" *and* Min 3 / Max 5 (ambiguous, admits 4) | `allowedLegCounts = [3, 5]`, one config key. Min/Max Legs is gone. | Old open question #1 **closed**. |
| Ticket left below the minimum | **Force-settled** on the remaining legs | **Downgraded and continues**: not voided, not force-settled, not refunded; waits for the unplayed legs and pays on what completes (§1.1, §6.3, §9.2: "forced liquidation or cancellation is prohibited"). | **Reversal.** The "Force-Settled (Partial)" state no longer exists. |
| All legs cancelled | Not covered | Total odds 1.0, **full refund**, state "Settled – Refunded" (§1.1, §7). | Old open question #2 **closed**. `develop` still sends it to manual review; the **(branch)** settles it automatically as a "win" of exactly the stake and the history shows `refunded`. |
| Postponement | "Postponed" = dropped | Pending for 24 h after original kickoff (`postponeVoidAfterHours`), then treated as cancelled (§1.1). | New rule. |
| Payout cap | none | min(5% of Active TVL, 50,000 USDC), locked per ticket at acceptance, never lowered by a leg drop (§1.3). | New. |
| Odds and payout | not specified | Server quote is authoritative; the front end **must not multiply odds itself** (§2.4, §5.1, §10.2). Total odds floor to **4 dp** (backend proposes keeping **3 dp**), payout to 6 dp. | New; the client-side calculation still conflicts (§2 item 4). |
| Tolerance / lifecycle | none | 1% slippage, 15 s quote TTL, `ODDS_CHANGED` re-confirm dialog, 60 s pre-kickoff cutoff (§2.5, §2.6). | New. |
| Ticket states | 6 incl. Force-Settled | Pending, Partially completed – Pending, Leg dropped, Lost, Won, **Refunded** (§7). | Tomy's "6 states" list changes. |
| Per-leg backend gaps (`legsWon`, repriced payout) | Open warnings | Not mentioned — they were closed by risk-engine #105. | Nothing to do. |

---

## 1. Business rules (§1) — status

| Rule | Status |
|---|---|
| Football, pre-match only | Live. |
| 3- and 5-leg; extendable via `allowedLegCounts` with no redeploy | **Partly.** Signer reads the set from config, but the frontend hardcodes it (`PARLAY_TARGETS`, `lib/parlayUtils.ts`). The swappable setter exists (`setAllowedParlayLegCounts`, `hooks/useParlayLegCounts.ts`); **no endpoint serves it.** |
| Same-match exclusion, UI greys out | **Partly.** Cart refuses a 2nd pick on a match; greying in place + tap-to-deselect is built (`lib/parlayPickState.ts`) but **not switched on** — waits on Tomy's Parlay rework. |
| NFT minted; resale reserved, off for now | Mint live (parlays only). Resale needs `GoalFiParlayNFT._update` to stop reverting only if/when resale opens — nothing to change now. Receipt "Resale (Coming Soon)" **not built.** |
| Many concurrent parlays, each settles alone | Live in contract and signer; Profile renders a list. |
| §1.1 drop cancelled leg and reprice | Live (ADR-006, rules modal, slip note). |
| §1.1 below minimum → **downgrade and continue** | **Engine already matches** (`decideParlay`, ADR-006): it waits while any leg is pending, then pays on the legs that won — no force-settle exists in the engine. Only the **frontend label** conflicts: it calls this `force-settled` (`lib/parlaySettlement.ts`, `parlaySettlement.test.ts`). Pure copy/state fix. |
| §1.1 all cancelled → automatic refund, "Settled – Refunded" | **`develop`: manual review** (`parlay_all_legs_void`). **Branch: automatic** refund, `status: 'refunded'`. Frontend shows "under review for a refund" (`all-void`). |
| §1.1 postponed > 24 h = cancelled | **`develop`: not implemented** — a postponed/abandoned fixture is dropped at once. **Branch:** `POSTPONE_VOID_AFTER_HOURS` (24) keeps PST/SUSP/INT pending, then drops; cancelled/abandoned still drop at once. |
| §1 same-match exclusion | **`develop`: UI-only — the signer would sign two picks from one match.** Branch adds `SAME_MATCH` in the signer. |
| §2.8 reprice by re-multiplying stored odds | **`develop` divides** by the dropped legs' odds (what V3.2 forbids). Branch re-multiplies, in integers, capped at the signed payout. The two can differ by a micro-USDC. |
| §1.2 early loss | Live, verified on testnet 2026-09-30 (ticket 950000000001). Lost + cancelled combination still needs its explicit test. |
| §1.3 payout cap | **Built in the signer and the vault** — `maxParlayPayout()` on-chain (signer falls back to min(`MAX_PAYOUT_BPS`=5%, `MAX_PAYOUT_ABSOLUTE_USDC`=50,000) of Active TVL). It is env-config, not hot-config. **Not** stored per ticket as `maxPayoutAtPlacement`, and the branch notes over-cap orders are "signed at cap ÷ stake", not truncate-and-confirm. **Frontend: nothing** — no capped message, no max effective stake. |
| §2.6 60 s pre-kickoff lock | **Built** (T-60 in the signer, kickoff read from the fixture document). Frontend does not warn before the signer refuses. |

## 2. Frontend code that conflicted with V3.2

**Decisions from Jakub (backend), 2026-10-07 — agreed in principle, product sign-off pending:**
- Total odds stay at **3 decimals, rounded down** (vault stores ×1000; 4 dp would need a contract, signed-format and indexer change). The frontend already works at 3 dp — **no frontend change**, and the `API_SPEC.md` "truncate once" rule stays correct.
- Over the cap: the quote shows the capped payout and max effective stake, the player confirms, and the ticket is signed at cap ÷ stake. Real odds stay in the engine. No contract change.
- Jakub builds: quote endpoint, odds-changed handling, spec error codes, per-ticket fields in the engine, and **one config endpoint** (`allowedLegCounts`, odds factor, cap, slippage, quote TTL). `/parlay/smart` will call the quote endpoint.
- He still needs from product: `oddsMaxAgeSec`, and min / max stake. **The frontend has no stake limits of its own** (only the wallet balance), so it cannot answer that.

**Decisions in the group, 2026-10-07/08 (Kami, JP) — frontend impact**
- 3-dp, round-down odds confirmed in principle. Per-ticket cap = min(5% Active TVL, 50,000 USDC). **No separate max stake**: the quote gives the stake at which the cap is hit; above it the player confirms the capped payout. A stake at or above the cap itself is refused (payout can't exceed the cap); between the max effective stake and the cap it goes through the PAYOUT_CAPPED confirm. **Confirmed by CEO 2026-10-14.**
- **The 20% is the per-match red line in the 39-dim matrix, not a sum of parlay payouts** (Kami, 10-08). JP built "all open parlays <= 20% of Active TVL". **CEO 2026-10-14: there must be NO separate cap on all open parlays combined** — JP's interim aggregate cap must be removed (backend).
- Forward-booking limit k: **k = 2 confirmed by CEO 2026-10-14** (tune later from data). **Min stake 0.01 USDC** (Polymarket parity; CEO 2026-10-14), no max stake. First release = 3-leg only and 1X2 / O-U / handicap only, both **served by config** (`allowedLegCounts`, new `parlayAllowedMarkets`) — the frontend still hardcodes 3/5, so the 3-leg-only rule needs the config wiring.
- Signature validity is short (15-30 s, never past the close); reservations expire on no-submit / revert.

**Built 2026-10-09 (frontend)** — `/sign-bet` 409 handling: `parseSignBetConflict` (`services/riskEngine.ts`) reads `ODDS_CHANGED` / `PAYOUT_CAPPED`; `BetConfirmationFlow` shows the (previously dead) odds-changed screen and re-signs at the accepted prices, and a "Max payout reached" confirm that resends with `acceptCappedPayout: true`. **Verified 2026-10-12 against risk-engine `develop`:** the 409 body is `{ code, message, latest }`, `latest` being the server quote (`combinedOddsScaled`, `legs[].odds` decimal, `estimatedPayout`, `maxEffectiveStake`); the parser reads exactly that. Server pricing stays off until `PARLAY_SERVER_PRICING=true`.

**Fixed on 2026-10-07 (frontend, no backend needed)**
1. ~~`force-settled` kind, note and test~~ — removed. The engine never force-settles; a ticket left with fewer legs is a `repriced-won`. `summarizeParlaySettlement` / `parlaySettlementNote` no longer take a minimum-leg argument.
2. ~~Client-side repriced payout~~ — `repricedPayoutBaseUnits` and the fallback in `settledParlayPayout` are gone. A won ticket shows the engine's `paidOut`, then the engine's `repricedPayout`, then the bare slip. (If neither is served the slip shows, which is too high after a drop — the engine serves both today.)
3. ~~Rules modal~~ — "Parlays" now says a ticket with one or two legs left waits and pays on what completes, and that the payout cap is fixed at acceptance and does not move on a drop. It deliberately does **not** state the 24 h postponement rule (branch only) or the cap's numbers (config, not fixed).

**Still open (frontend — blocked)**
4. **Client-side odds and payout** in `ParlayStakeDrawer` (`computeCombinedOdds` → `payoutBaseUnits`). Replace with the quote once Jakub's endpoint exists.
5. **No odds-changed, slippage, quote-TTL, cap or max-effective-stake handling** in the parlay bet path.
6. **`all-void` copy** ("under review for a refund") — flips to "Refunded" when the engine branch is merged and deployed.
7. **Hardcoded `PARLAY_TARGETS`** — switch to the config endpoint when it exists.
8. **60 s kickoff warning** — the signer refuses at T-60, but the cart's legs carry no kickoff/close time to warn from. Needs the quote endpoint or a field on the cart leg.

---

## 3. Task lists — what must be true to mark V3.2 done

"Done" = every item below ticked **and** the §4 acceptance run passes on testnet.
Items marked ⛓ block others. Owners follow `LAUNCH_PLAN_2026-10-02.md`. **3a was re-checked against the sibling repos on 2026-10-06 — see the revision table at the top.**

### 3a. Backend — risk-engine / goalfi-backend (JP, Sergei)

Legend: ✅ on `develop` · 🌿 only on unmerged branch `feat/parlay-spec-v32-alignment` · ❌ not built.

**Already done — don't ask for it**
- ✅ Per-leg status, `paidOut`, `repricedPayout` (risk-engine #105); early loss; drop-and-reprice (divide method).
- ✅ Payout cap: `maxParlayPayout()` on-chain, signer fallback min(5%, 50,000). ✅ T-60 kickoff lock. ✅ Leg counts from `PARLAY_ALLOWED_LEGS` (env).
- 🌿 `SAME_MATCH` in the signer · re-multiply repricing (§2.8) · 24 h postponement · automatic all-cancelled refund shown as `refunded`. 896 tests, 20 new.

**To do**
- [ ] ⛓ **Merge and deploy** `feat/parlay-spec-v32-alignment`, then flip the frontend states (§3c). Until then, V3.2's same-match, postponement and refund rules are *not live*.
- [ ] ⛓ **Parlay quote endpoint** ❌ (§2.5): legs + stake → per-leg odds, total odds, estimated payout, net profit, cap, capped flag, max effective stake (Cap ÷ O). Frontend renders only this. (`/parlay/smart` is the only parlay endpoint today.)
- [ ] `ODDS_CHANGED` + slippage (1%) + quote TTL (15 s) ❌; order carries `quotedOdds[]`. Note the signer already enforces *exact* quoted-odds match (`SIGN_BET_ODDS_CHECK`, still `log` by default — flip to `enforce`); V3.2 wants tolerance on the *total*.
- [ ] Error codes ❌ except `SAME_MATCH` 🌿: `LEG_COUNT_INVALID`, `MARKET_CLOSED`, `MATCH_CLOSED`, `ODDS_STALE`, `ODDS_INVALID`, `STAKE_OUT_OF_RANGE`.
- [ ] Serve `allowedLegCounts` on an endpoint ❌ (env only). Also fix: `MIN_PARLAY_LEGS = 2` in the signer would accept 2 or 4 if env widened — fine by design, but the frontend only knows 3/5.
- [ ] **Total odds precision:** V3.2 says 4 dp; vault is ×1000 = 3 dp. Jakub proposes **3 dp, round down** (spec already marks it "to confirm"). Needs the CEO/Kami to confirm and the spec to be amended.
- [ ] Store per ticket: `maxPayoutAtPlacement`, `oddsFactorAtPlacement`, per-leg `oddsAtPlacement` — leg picks exist (`legPicks`), the other fields do not. `parlayOddsFactor` ❌.
- [ ] Over-cap: Jakub's plan = quote shows capped payout + max effective stake → player confirms → ticket signed at cap ÷ stake, real odds kept in the engine. Not live; today the signer refuses an over-cap parlay.
- [ ] `/parlay/smart`: **3 legs today, no AI-confidence field** (V3.2 §3 wants 5 + confidence) ❌. Deep link by selection id + re-quote ❌.
- [ ] **§8 risk engine ❌ — not started.** The risk matrix *deliberately does not see parlay legs* (cron only reports a "parlay blind spot" alert at 25% of a match limit). Missing: overlap clusters, odds-weighted slicing, 39-dim injection of parlay slices, `sliceRecords`, early-loss reversal, force-booked rollover. This is the largest item by far and is **not required for the user-facing flow** — decide whether it gates "V3.2 done".
- [ ] §9 config: hot-update mechanism and the TBD values (`oddsMaxAgeSec`, `minStake/maxStake`).
- [ ] §11 test list (cap-then-drop, chained cluster merge, reversal path) — only the leg-drop and refund cases exist (🌿).
- [ ] Legacy: app tickets signed before the leg-pick fix still need voiding.

### 3b. Contracts (Kami / JP)
- ✅ Parlay cap lives on-chain (`maxParlayPayout`). ✅ Resale disabled (`TransfersDisabled`) — correct for V3.2.
- ✅ **No refund path needed:** the branch refunds by settling as a "win" of exactly the stake through the existing settle call. (My first draft listed an owner-free refund path — withdrawn.)
- [ ] **Odds precision:** no contract change if 3 dp is confirmed (4 dp would need a new vault, a new signed-bet format and an indexer change).
- [ ] Optional: store `maxPayoutAtPlacement` / leg odds on the ticket NFT (V3.2 §2.8 lists them as ticket fields; the branch keeps them off-chain). Product decision, not a blocker.
- [ ] `GoalFiParlayNFT` unchanged; no contract change is *required* for the user-facing V3.2 flow.

### 3c. Frontend (Gio)

**Done 2026-10-07** — `force-settled` removed; client-side repricing removed (engine figures only); rules modal updated.

**Done 2026-10-12** (checked against the live dev engine: config, quote, ODDS_CHANGED and a capped quote all answered in the shapes below)
- [x] `useParlayConfig` reads `GET /parlay/config` app-wide → `allowedLegCounts` and `parlayAllowedMarkets` replace the hardcoded 3/5 and the market list; stake range, quote TTL, kickoff lock, tolerance and postponement hours reach the drawer and rules modal. Defaults stand if the endpoint is down.
- [x] `ParlayStakeDrawer` shows odds, payout and profit from `POST /parlay/quote` only (`useParlayQuote`, refresh at 80% of the TTL, per-leg ▲/▼, `quotedCombinedOdds` on every ask). A price drop beyond tolerance holds the old figures behind an "Accept new odds" step. Falls back to the old client maths **only** on a 404 (engine without the endpoint).
- [x] Cap UI: "Max payout reached" with the real max payout and max effective stake; the confirm step on `PAYOUT_CAPPED` from `/sign-bet`.
- [x] Every §2.6 code plus `FORWARD_BOOKING_FULL` and `PARLAY_LEGS_MISMATCH` mapped to a message (`lib/parlayErrors.ts`), in the drawer and in the bet flow.
- [x] Expired signature: checked before the chain call, and a `BetExpired` revert gets its own message.
- [x] Pre-kickoff warning (5 min out, counted to the lock) and a closed state (`lib/parlayKickoff.ts`).
- [x] Rules modal states the postponement window from config; `all-void` copy now says the stake is refunded (the engine settles it and `/profile/bets` reports `refunded`).
- [x] Dead `/my-bets/` fallback removed; `API_SPEC.md` parlay-odds rule rewritten.

**Still open (frontend)**
- [ ] **Test the sign-bet 409 screens against the real engine** once `PARLAY_SERVER_PRICING=true` — the quote endpoint is verified, `/sign-bet` ODDS_CHANGED / PAYOUT_CAPPED is verified only by unit tests.
- [ ] **Slippage chooser.** There is no per-order tolerance parameter: the engine reads one value from config. The drawer states the tolerance (read-only). A chooser needs the engine to accept one.
- [ ] Capped tickets confirm twice (drawer banner, then the bet flow's confirm). Passing `acceptCappedPayout` from the drawer needs a field on `BetFlowData` — a UX call for Tomy.

**Waiting on Tomy's designs**
- [ ] Switch on anti-correlation `pickState` on the Parlay tab (greyed-out in place, tap-again-to-deselect).
- [ ] Copy Bet: cart prefilled, drawer auto-opens, prices re-fetched; Smart Receipt with 5 legs + confidence (also needs `/parlay/smart` to serve them).
- [ ] Ticket receipt: "Minted as NFT", disabled Resale, View Ticket Details.
- [ ] Ticket after a drop: original odds struck through + new odds (the new odds are computed client-side today and should come from the engine).

### 3d. UX/UI designer (Tomy / Tomas)

The docx no longer ships mocks, so these are design deliverables, not redlines.

- [ ] **Order Detail — 6 states, updated list:** Pending · Partially Complete – Pending · Leg Dropped (repriced, original odds struck through) · Settled – Lost (early) · Settled – Won · **Settled – Refunded** (new). **Remove** "Force-Settled (Partial)".
- [ ] **Downgrade state:** a 3-leg ticket left with 1–2 legs still reads Pending with an explanation — design the copy ("downgraded, waiting for remaining matches").
- [ ] **Cap states** in cart: capped banner, max-effective-stake line, soft over-stake warning, confirm-truncation dialog.
- [ ] **`ODDS_CHANGED` re-confirm dialog** and per-leg up/down odds indicator; quote-expired (15 s) state; error states for the §2.6 codes.
- [ ] **Slippage tolerance** control in the cart (default 1%).
- [ ] **Trade → Parlay rework:** greyed-out + tap-again-to-deselect states on every market row, incl. expanded "More"; decide **multiple draft carts** vs one cart (frontend assumes one today).
- [ ] **Smart Receipt (Feed):** 5-leg bundle, AI-confidence figure, Copy Bet → Trade Parlay, drawer auto-opens.
- [ ] **Bet Confirmed ticket:** NFT line, disabled Resale, and the open call: show tokenId / explorer link or not (Tomas). Helper exists (`lib/parlayNft.ts`).
- [ ] **Refunded / cancelled-leg copy** matches the rules modal wording.

---

## 4. Acceptance run (testnet) — the evidence for "done"

All against one deployed build, with UI / API / indexer / chain amounts compared:

1. New app-placed **3-leg and 5-leg** tickets, concurrent, each settling alone.
2. Quote → `ODDS_CHANGED` re-confirm → accepted at `O_server`; stale (>15 s) quote refreshes; <60 s to kickoff refused.
3. Cap: a ticket over the cap is truncated with confirmation; leg drop afterwards **keeps** the locked cap (1000x → 500x → still 50,000).
4. Early loss with unplayed legs; **lost + cancelled** combination.
5. Repriced win; payout shown = engine `paidOut` (6 dp).
6. Below-minimum: downgraded ticket stays Pending, then settles on what completes.
7. All legs cancelled → automatic full refund, "Settled – Refunded".
8. Postponed match crosses 24 h → dropped.
9. Rollover into a second cluster force-books and raises an alert.
10. Legacy tickets (pre-2026-09-29) resolved.

## 5. Open questions for product

1. ~~Does the engine force-settle below-minimum tickets?~~ Closed: it waits and pays on what completes. Frontend label fixed 2026-10-07.
2. Is the §8 risk engine (clusters, slicing, matrix injection) required for "V3.2 done", or is it a later phase? Nothing is built and the matrix cannot see parlays today. (Kami / JP)
3. Where does config live — config centre or on-chain? (§11)
4. Multiple draft carts on Trade → Parlay, or one cart → many tickets? (Tomy)
5. NFT display depth: tokenId / explorer link? (Tomas)
6. §6.3 says the ticket "downgrades to a single bet" — presentation only, or a real product type? Assumed presentation only.
7. `oddsMaxAgeSec` and `minStake/maxStake` are TBD in V3.2 — the stake form cannot validate range until set.
8. §5 Feed bundle is **5 legs**; today `/parlay/smart` serves 3.
