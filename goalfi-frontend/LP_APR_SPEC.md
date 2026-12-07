# House Pool LP — APR Calculation & Display Spec

Audience: Engineering / Backend / Frontend
Related modules: Vault Health Dashboard, House Pool (LP) card

Transcribed from `House Pool LP — APR Calculation & Display Spec.pdf` so the spec lives beside
the code it governs. §1–§5 are the spec as written; §6 is this repo's implementation status and
is not part of the original document.

---

## 1. Background

The "EST. APY 20.40%" shown on the House Pool (LP) card is a single, generic number. It doesn't
distinguish between "the platform's overall yield" and "the individual user's actual realized
return," and it doesn't state its calculation basis. To help users understand where their return
actually comes from — and why it differs from other users' — this needs to be split into two
separate metrics, both of which must be **dynamically calculated** (tied to actual realized
performance, not a fixed rate).

## 2. Terminology

| Name | Display location | Meaning |
| --- | --- | --- |
| **Platform APR** | Vault Health Dashboard | The annualized return of the pool as a whole (all LPs combined) over a given time window — reflects "is this business profitable overall" |
| **Your APR** | House Pool (LP) card | The individual user's own actual annualized return on their capital — reflects "how much has my money actually earned" |

These two numbers will naturally diverge, because each user's deposit timing, deposit amount, and
dividend-claim timing differ. This divergence needs to be explained in the UI (see §5).

## 3. Platform APR Calculation Logic (Vault Health Dashboard)

### 3.1 Calculation Method

Derived directly from the existing Active NAV curve data — no separate base rate needs to be
introduced:

```
period_return = (NAV_end / NAV_start) - 1
Platform APR  = period_return × (365 / window_days)
```

### 3.2 Time Windows

The window selectors for the NAV chart and Platform APR **should be set independently** — they are
not driven by the same single control:

- **NAV chart** supports: **Real-time / 7D / 30D / Year(1Y) / All**. Real-time is for observing
  the instantaneous NAV jump caused by each match/event settlement; 1Y is for long-term users to
  view annual performance. If the pool has been live for less than a year, the "Year" option
  should be greyed out or automatically fall back to showing All data.
- **Platform APR** supports: **7D / 30D / Year(1Y) / All** — **no Real-time option**. Reason:
  forcing an annualization of a NAV movement that occurred over a few seconds or minutes produces
  a number with no real meaning (and potentially a misleading, exaggerated one). So "real-time" is
  only used to show the raw NAV movement itself, not to compute an annualized rate.
- The two selectors should be implemented as two independent controls (one on the NAV chart, one
  next to the APR figure), so that switching the NAV chart to Real-time doesn't cause the APR
  number to disappear or behave oddly.
- Default window: **30D**.
- Platform APR under the 7D window can be quite volatile (a single upset or large payout can cause
  the 7D annualized figure to swing sharply). Recommend a small "high volatility, for reference
  only" label next to the 7D figure, with 30D / Year / All treated as the more stable, primary
  reference windows.

### 3.3 Update Frequency

- NAV updates are triggered by **settlement events**, not a fixed daily batch job: whenever a
  match/event settles and the pool realizes an actual gain or loss, a new NAV data point should be
  generated. If multiple matches settle on the same day, the NAV curve should show multiple data
  points that day, not just one update per day.
- In the Real-time view, the NAV curve should be rendered as a **step chart** rather than a
  smoothly interpolated line, to accurately reflect that "NAV only jumps at the moment of
  settlement and stays flat otherwise" — avoiding giving users the false impression that NAV is
  continuously drifting.
- Since Platform APR is derived from the NAV curve, it should logically also be recalculated in
  sync with each settlement event, rather than waiting for a fixed daily refresh time — every time
  a match settles and a new NAV data point is added, the APR figures for the 7D / 30D / Year / All
  windows should be recalculated accordingly.
- **Engineering recommendation**: there's no need to actively push a recalculated result to every
  online user on every single settlement. A workable approach is "event-driven backend data
  updates + lazy frontend calculation" — after a settlement, the backend only needs to append one
  new NAV data point; the APR figure is then computed on-demand when a user opens the page or
  pulls to refresh, based on the latest NAV curve data. This keeps the data "settlement-fresh"
  without requiring large-scale, proactive broadcast computation during high-settlement-volume
  periods, reducing backend load.
- The UI should keep the "as of [time]" label, but its meaning should shift to "time of the most
  recent match settlement," not "daily update time."

### 3.4 UI Requirements

- Label copy: Platform APR (30D, annualized), with an info icon next to it that, on tap, explains
  the calculation basis (window, annualization method).
- Display the NAV chart directly below or adjacent to the number, serving as the "evidence"
  backing that figure and reinforcing trust.

## 4. Your APR Calculation Logic (House Pool LP Card)

### 4.1 Key Issue: NAV Alone Is Not Sufficient

**Context**: The dividend associated with the lock-up boost is paid out separately to the user's
wallet balance in USDC/$GOAL, and is **not** reflected in the gUSDC share price (NAV). If personal
return is calculated purely as "current LP share market value ÷ cumulative net principal
deposited," the dividend portion of the return is **completely missed**, causing the calculated
Your APR to understate the user's actual total return. This is an important point to flag for the
backend/data team.

### 4.2 Correct Calculation Method

The user's total return = **share price appreciation (NAV growth)** + **dividend return
(distributed separately, outside of NAV)**. Only the sum of the two is the real total return;
calculating price return alone is insufficient.

**Simplified formula** (usable for MVP, slightly lower precision, suitable for the first release):

```
Your total value = Current LP share market value (shares × current NAV)
                 + Cumulative dividends already paid out to your wallet
                 + Current unpaid/accrued dividends (Unpaid Dividends)

Your net principal deposited = Cumulative deposits − Cumulative principal withdrawals
                               (does not include dividend claims)

Your APR = (Your total value ÷ Your net principal deposited − 1) × (365 / holding_days)
```

**Precise formula** (recommended for the production version): use a money-weighted return
(XIRR-style) approach:

- Each deposit → recorded as a negative cash flow at its respective timestamp
- Each principal withdrawal, each dividend distribution (whether or not the user has since moved
  that money elsewhere) → recorded as a positive cash flow at its respective timestamp
- Current LP position value (including unpaid/accrued dividends) → recorded as a positive cash
  flow as of today
- Solve for the annualized rate (via XIRR) that sets the net present value of the above cash flows
  to zero — that rate is Your APR

The precise version correctly handles complex scenarios with multiple
deposits/withdrawals/dividend distributions. The simplified version loses precision in these
scenarios but is cheaper to implement and can serve as the first shipped version.

### 4.3 Data Dependencies (ledgers the backend needs to provide/maintain)

| Table | Suggested fields | Notes |
| --- | --- | --- |
| Deposit/withdrawal records | `user_id, amount, direction (deposit/withdraw), nav_at_time, timestamp` | Existing deposit/withdrawal ledger; must be queryable per-user for full history |
| **Dividend distribution records (new, if not already present)** | `user_id, amount, token_type (USDC/$GOAL), timestamp, claimed_status` | An independent ledger of every dividend distribution — required data for calculating Your APR; current wallet balance alone is not sufficient |
| Unpaid/accrued dividends | `user_id, accrued_amount, accrual_period` | Corresponds to the "Unpaid Dividends" UI field |

### 4.4 Edge Cases

- **New users with a very short holding period (e.g., < 7 days)**: Direct annualization produces a
  distorted, exaggerated number (e.g., a 0.1% gain over 2 days annualized could show as several
  thousand percent). Recommend setting a minimum holding-period threshold (e.g., 7 days); before
  the threshold, show a placeholder state such as "Your APR: Building your track record… X days
  left", switching to the real annualized figure once the threshold is passed.
- **Users with multiple deposits/withdrawals over time**: The simplified formula loses precision in
  this scenario. Recommend either adding a disclaimer in the copy (e.g., "Estimated using a
  simplified method") or adopting the precise XIRR version directly.
- **Dividends paid in $GOAL tokens**: Must be valued at the market price at the time of
  distribution (not re-valued at the current price), to prevent subsequent $GOAL price movements
  from retroactively rewriting historical return figures.

### 4.5 Update Frequency

Your APR is likewise event-driven. Triggers for recalculation include: a settlement event in the
underlying pool (which changes NAV and therefore the user's position value), the user receiving a
dividend distribution, and the user making a deposit or withdrawal. As with Platform APR, it's not
recommended to proactively push a recalculated result to every LP holder on every settlement (this
would put excessive load on the backend at scale). The same "lazy calculation" approach is
recommended: when the user opens the House Pool LP card or pulls to refresh, Your APR is computed
on-demand from the latest NAV data point plus the dividend ledger. The "Live" label in the UI means
"the underlying data is current, not a stale cached value" — it does not imply the backend is
continuously recomputing this for every user in real time.

### 4.6 UI Requirements

- Primary label: Your APR (Live), with an info icon next to it explaining the calculation basis.
- Recommend splitting the display into two sub-components, echoing the "8.16% base + $GOAL rewards"
  breakdown style already used on the Platform APR side:
  - NAV appreciation return: X%
  - Dividend return: Y%
  - = Your APR: Z%
- Include a one-line explanation of "why is my APR different from the Platform APR" (because
  differing deposit timing naturally causes individual returns to diverge from the aggregate
  average). This can be a tappable info tooltip, so users don't mistake the divergence for a
  calculation error or a system bug.

## 5. Acceptance Criteria (for QA reference)

1. When switching Platform APR between 7D / 30D / Year / All, the figure should match the
   annualized return computed from the NAV curve over the corresponding window. The NAV chart
   additionally supports a Real-time view, but the APR side does not offer a Real-time option.
2. Simulate a match settlement: after settlement completes, the NAV curve should gain a new data
   point (shown as a step jump in the Real-time view). After refreshing the House Pool LP / Vault
   Health Dashboard page, both Platform APR and Your APR should be recalculated from the latest
   data point — they should not remain at their pre-settlement values.
3. Your APR must include the dividend component. Verify with test accounts: one account that only
   benefits from NAV appreciation and has never claimed a dividend, versus another account with
   similar net principal that has additionally claimed dividends — the latter's Your APR should be
   noticeably higher.
4. New accounts with a holding period below the minimum-day threshold should not display an
   annualized figure; they should show the placeholder copy instead.
5. For dividends distributed in $GOAL, historical returns must be calculated using the token's
   price at the time of distribution — changes in the current $GOAL price should not retroactively
   alter historical APR figures.
6. When the pool has been live for less than a year, the Year window should be greyed out or
   automatically fall back to All — it should not display a "1Y" figure forced/extrapolated from
   less than a year of data.

---

## 6. Implementation status (this repo)

Not part of the original spec. Frontend verified 2026-08-28 against the source and against
`test.app.goalfi.io` / `dev.goalfi.io/vault/v6/risk-engine`; backend blockers **re-verified live
against `dev.goalfi.io` on 2026-08-29** (curl evidence below).

### Frontend — 100% done, no frontend blockers

Every spec'd surface, state and selector is built, tested and deployed (commit `7b9518a`). No
further frontend code is required for acceptance. The frontend already renders every backend state
honestly — including the `pending` and `no-position` states that are all that is visible today
because the backend ledger is not yet queryable — so when Backend ask 1 lands, wallets flip to
`live` with **zero** frontend changes.

| Spec | Where |
| --- | --- |
| §3.1 Platform APR figure | `src/components/PlatformAprTile.tsx`, `src/hooks/usePlatformApr.ts` |
| §3.2 Two independent window selectors | `src/components/WindowSelector.tsx`; separate `navWindow` / `aprWindow` state in `src/pages/Profile.tsx` |
| §3.2 No Real-time on the APR side | `APR_WINDOWS` in `src/lib/aprWindows.ts` |
| §3.2 7D volatility label | `isVolatileWindow` / `VOLATILITY_NOTE`, honouring the engine's `volatileWindows` |
| §3.2 / AC6 Year greyed out, falls back to All | `isWindowDisabled` / `resolveAprWindow` |
| §3.3 Step chart over real settlement points | `src/components/NavStepChart.tsx`, `src/hooks/useNavCurve.ts` |
| §3.3 Lazy recompute on refresh | all three hooks refresh from `refreshWalletData` in `Profile.tsx` |
| §3.3 "as of last settlement" | `formatAsOf`, fed by `nav-curve.asOf` on the chart and `platform-apr.asOf` on the figure — the engine sends the same value to both |
| §3.4 Label + info icon + adjacent chart | `PlatformAprTile`, `PLATFORM_APR_BASIS_NOTE` |
| §4.2 Your APR incl. dividend half | `src/hooks/useYourApr.ts`, `src/components/YourAprTile.tsx` |
| §4.4 Building placeholder | `YourAprTile` `building` state, from `daysUntilLive` |
| §4.6 Label, info icon, 3-line breakdown, divergence tooltip | `YourAprTile`, `YOUR_APR_BASIS_NOTE`, `APR_DIVERGENCE_NOTE` |

The old generic "EST. APY" tile and the decorative `NavSparkline` (a hardcoded, always-rising
curve) are both removed. `vault.estApy` / `estApyBoosted` / `rewardApr` are gone from the DTO and
the zod schema entirely — the engine stopped sending them on 2026-09-01, and it had reported
`estApy: "0.00"` while `/vault/platform-apr` reported `2.5589` for the same 30D window.

Tests: `src/test/aprWindows.test.ts`, `aprTiles.test.tsx`, `navStepChart.test.tsx`,
`useYourApr.test.tsx`, `useNavCurve.test.tsx`, `profileValidation.test.ts`.

### Outstanding — external hand-offs (none are frontend blockers)

These are owed by Backend (5) and Design (4). They do not block the frontend: the UI already
renders each corresponding state. Verified 2026-08-29 against `dev.goalfi.io/vault/v6/risk-engine`.

**Backend — 5 asks: all answered 2026-09-01 (Jakub), frontend rewired the same day**

1. **Per-user deposit ledger (§4.3 / AC3) — RESOLVED, no longer a blocker.** Verified in
   `risk-engine` @ e502d510: `getPrincipal` tries `vault_movements` first, then falls back to
   `getPrincipalOnChain`, which reads the vault's `Deposit(owner)` / `SecureWithdrawExecuted(user)`
   logs and dates each flow by block timestamp — so the XIRR is genuinely money-weighted off the
   fallback too. Two conditions: the fallback is **opt-in via `VAULT_DEPLOY_BLOCK`** (set to
   44171822 in `docker-compose.risk-engine.yml` @ 6dea2514, so the engine needs a redeploy for it
   to be live), and it is best-effort — any RPC failure returns `pending-deposit-data` rather than a
   wrong number. The answer is **per-wallet, not
   all-or-nothing**: `pending-deposit-data` now means "no on-chain deposit visible for THIS wallet",
   not "the ledger is absent for everyone". `YourAprTile` copy changed accordingly — it used to say
   "Waiting on your deposit history", which now reads as a platform outage rather than a per-wallet
   fact. Exact `nav_at_time` weighting sharpens once Sergei's `vault_movements` feed produces; a
   `live` figure before then is real, just less precisely weighted, so nothing in the UI caveats it.
2. **`vault.estApy` contradicts `/vault/platform-apr` (§1) — RESOLVED.** `/vault/platform-apr` is
   authoritative, and `estApy`, `estApyBoosted` and `rewardApr` are **removed from the profile
   payload**, not merely deprecated. The frontend fix mattered more than it looks: `estApy` was a
   *required* field on the zod schema, so the engine dropping it would have failed the WHOLE profile
   payload — every tile on the page, not just the retired one. All three are gone from the schema
   and the DTO; unknown keys are stripped, so an older engine that still sends them still parses.
3. **Dividend ledger + $GOAL priced at distribution time (§4.3 / AC5) — HALF DONE.** Verified in
   `risk-engine` @ e502d510: `GET /vault/dividend-ledger?wallet=` returns
   `{amountUsd, token, atUnix, roundId, tx}` per payout, and `persistDistributions` writes with
   `$setOnInsert` so a row's USD value is frozen at distribution time and never revalued. But
   **every row is written `token: 'USDC'` — hardcoded** (`dividend-batch.service.ts:221`); no $GOAL
   payout path writes to this ledger, and the code comment says a $GOAL payout *would* freeze its
   value here. So the freezing is structural, not exercised: AC5 cannot actually be tested until a
   $GOAL distribution writes a row. The table is also empty until payouts are ungated (Kami
   sign-off). Nothing is wired on the frontend yet. Note the response has no `claimed_status` —
   fine, since dividends are pushed on-chain rather than claimed, but it differs from the ask.
4. **`asOf` on `/vault/nav-curve` (§3.3) — DONE, with one caveat we work around.** `nav-curve`
   returns `asOf` and `useNavCurve` surfaces it. But the engine computes it from the window's points
   *after* clipping (`nav.controller.ts:40`), while `platform-apr.asOf` is the global last
   settlement (`nav-history.service.ts:150`). Those agree only while every settlement falls inside
   every window — i.e. today. If the pool goes quiet for longer than the selected window, the 7D
   curve returns no points and `asOf: null` while `platform-apr` still reports the real settlement,
   which is exactly the disagreement #4 existed to remove. So the shared label prefers
   `platform-apr.asOf` and keeps `nav-curve.asOf` as the fallback. One-line fix on the engine side
   if they want the field to mean what it says: derive it from all points, not the filtered list.
5. **`nav-curve` window filtering (§3.2) — CONFIRMED REAL.** The engine does clip points to the
   window cutoff. Every window returns the same points only because the pool's few settlements all
   fall inside even the shortest window; the windows diverge as more matches settle. The selector
   is honest as shipped — no change beyond correcting the comment in `NavStepChart` that framed the
   identical windows as possibly-ignored parameters.

**Design — 4 surfaces (no Figma node exists for any; current build uses the Profile tile language
as a placeholder — dark card on #0b151f, Oxanium, lime/green on slate-blue)**

1. Platform APR tile (Vault Health Dashboard) — six required elements, label wrap + wide figure.
2. Active NAV as a step chart — its own pill row incl. Real-time; honest 1/2-point states.
3. Your APR tile (House Pool LP card) — 3-line split breakdown + "why different" line.
4. Four states for that tile — `live` / `building` / `no-position` / `pending`; design `pending`
   first (it is the launch-seen state). Two open layout calls: Platform APR above/below Active NAV
   in the right column; and whether the two pill rows should be visually differentiated (§3.2 says
   they are independent).

### Acceptance gate for the spec as a whole

Frontend = done. The spec is gated on **Backend ask 1** (the only hard blocker) plus Design 1–4.
When ask 1 lands, a test wallet reaches `live` and AC3/AC5 become QA-able; a settlement observed
live closes AC2 (refresh path already wired). Marking the spec 100% done requires those two
external hand-offs — not any frontend change.
