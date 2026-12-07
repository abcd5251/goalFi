# CEO Dashboard vs Current Frontend — Gap Analysis

Date: 2026-08-31  
Reference: `/Users/giovannifulin/Downloads/goalfi_dashboard_master_en_borders_fixed.html`  
Token update: two CEO screenshots supplied on 2026-08-31 (Buy/Sell + $GOAL price chart)  
Frontend reviewed: `/Users/giovannifulin/Documents/goalfi-frontend`

## Executive summary

The current frontend already contains most of the underlying Wallet, Bets, LP, NAV/APR, $GOAL lock, and esGOAL vesting functionality represented in the CEO's HTML. The HTML is **not a completely different product**.

However, it is also **not only a UX restructure**. Several information requirements in the CEO's dashboard do not exist in the current UI, and some cannot be implemented correctly with the current frontend data contracts.

The clearest net-new gaps are:

1. A consolidated total-assets breakdown that includes token assets and daily change.
2. A historical betting Profit/Loss chart with time ranges and settled-bet counts.
3. The user's explicit LP loss-exposure cap and explanation.
4. A fuller vault-health breakdown: Active TVL, LP equity, retained reserve, reserve health, and the current reserve cap/tier.
5. A historical Platform APR curve, not only an APR number.
6. Actual boosted-yield period payout and payout percentage, not only an annual entitlement and FULL/PRO-RATED boolean.
7. A combined Token Position Overview and historical $GOAL price/volatility chart.
8. A functional Buy/Sell flow—the current buttons are present, but their handlers only show an availability toast and do not quote/confirm/execute a trade.
9. Fiat valuations and a few missing token/lock fields.
10. A visible governance voting-weight card.

So the designer's summary is directionally correct—many concepts already exist—but it understates the missing reporting/data surfaces.

## Important interpretation notes

- The CEO HTML contains hardcoded demo values. Those values should not be copied into production.
- The HTML should be treated as a product/content requirements reference, not as production styling or an API specification.
- The updated Token reference defines the displayed token position as **Free + Locked + Vesting**. Its example uses `2,400 + 5,000 + 1,400 = 8,800` tokens, where the 1,400 vesting total appears to combine the 1,100 normal incentive and 300 crisis subsidy. veGOAL and Multiplier Points are not included. Backend/product should still confirm whether crisis esGOAL is valued at full spot price despite its withdrawal restrictions.
- The updated reference explicitly says only Free $GOAL is tradable; locked and vesting tokens must first be unlocked/claimed. Buy spends wallet balance and Sell returns proceeds to wallet.
- The updated governance example needs clarification: its caption says “Holdings + locked amount,” but the displayed Free (2,400) + Locked (5,000) equals 7,400, not the shown 9,400. Production should render the contract's authoritative `votingWeight`; the demo arithmetic must not be copied.
- The browser could render the current frontend, but browser security blocked direct rendering of the local CEO HTML file. This comparison therefore uses the full HTML/JavaScript source plus a rendered current-frontend check; it is not a pixel-by-pixel visual comparison.
- The authenticated Wallet/$Goal/Bets panels could not be exercised in the browser without a signed-in test user. Their implementation was verified from code, data contracts, and tests.

## Feature-by-feature verification

| CEO HTML requirement | Current status | What exists now | What is still missing |
|---|---|---|---|
| Total assets headline | **Partial** | `TOTAL PORTFOLIO` exists in Profile → Wallet. | Current fallback is cash + active bets + LP value; token assets are not included. No `+/- today` value. |
| Wallet / active bets / LP / token breakdown | **Partial** | Cash, active bets, and LP appear as separate cards; token balance exists under `$Goal`. | No single four-part breakdown under Total Portfolio; no token-assets subtotal. |
| Wallet Deposit / Withdraw | **Implemented** | Both actions and sheets exist. | Placement differs from CEO HTML. |
| Betting / LP / Token grouping | **Implemented differently** | Profile has Wallet / `$Goal` / Bets / Account. | Designer must decide whether to keep the current four-tab IA or consolidate into the CEO's three dashboard panels. |
| Active bets | **Implemented** | Active singles and parlays, filters, cards, and detail actions exist. | CEO's compact summary/list presentation is not used. |
| Finished bets | **Implemented** | Finished singles and parlays plus Bet History exist. | CEO's “last 3” compact summary is not used. |
| Betting Profit/Loss chart: 1D / 1W / 1M / 1Y / All | **Missing** | A current P&L scalar exists in store/profile data. | No historical range selector, time series, or settled-count metadata. |
| LP position value, shares, NAV | **Implemented** | Current value, total gUSDC shares, share price, add liquidity, and withdraw exist. | CEO's exact compact composition and daily LP change are not present. |
| Your APR | **Implemented, backend-gated** | Real per-wallet APR component exists with NAV/dividend breakdown and live/building/no-position/pending states. | Live values remain gated by the missing per-user deposit ledger. |
| Base yield + lock-boosted yield summary | **Partial** | Platform APR and boosted-yield entitlement are implemented in separate areas. | No CEO-style three-number LP summary. “Base yield” must be defined against Platform APR/current window before combining. |
| NAV step chart with Live / 7D / 30D / 1Y / All | **Implemented** | Independent NAV window selector and real settlement step chart exist. | Backend still needs to confirm real window filtering and add NAV `asOf`. |
| My risk exposure: position × 3% | **Missing** | The code comments acknowledge the 3% fixed-absorption model. | No visible user-loss-cap card, amount, calculation, or excess-loss explanation. |
| Vault health: Global TVL | **Implemented** | Global TVL card exists. | None for this one field. |
| Vault health: Active TVL / LP equity / retained reserve | **Missing from UI** | The dividend-rate response already includes similarly named network stats. | Values are not surfaced in Profile and are not part of the profile wallet contract. |
| Reserve health, current cap, protection tier | **Partial** | Safety Meter / reserve ratio and `protectionLevel` label exist. | No explicit retained-reserve amount or current reserve cap percentage; CEO explanation is absent. |
| Platform APR filters | **Implemented** | 7D / 30D / 1Y / All with volatility and young-pool states exist. | No visual APR time-series curve. |
| Platform APR curve | **Missing** | Only the rate per selected window is returned/rendered. | A backend history series and chart design are required. |
| Combined Token Position Overview | **Missing** | Free balance, lock, and vesting positions exist in separate current cards. | No combined USD headline, daily change, total-token count, current-price label, or Free / Locked / Vesting breakdown. |
| Buy / Sell | **Partial; controls only** | `TokenBalanceCard` renders Buy and Sell, hides Sell at zero free balance, and exposes market-disabled states. The risk engine has a quote-read endpoint. | Both handlers currently only show `market.disabledReason`; there is no amount input, live quote, approval, confirmation, slippage/expiry handling, transaction execution, success state, or refreshed balances. |
| $GOAL price chart: 24H / 7D / 30D / 1Y / All | **Missing** | A current $GOAL price is available through the risk engine. | No historical price endpoint/hook, range selector, curve, daily change, or stale/unavailable chart states. |
| Free $GOAL balance | **Implemented** | Token Balance card reads the on-chain balance. | No fiat equivalent next to the balance and no integration into the combined Token Position Overview. |
| Lock status, locked $GOAL, veGOAL, MPs, expiry | **Mostly implemented** | My Lock card includes all four core values/states and contract-backed management flows. | No fiat equivalent, explicit lock-term/ratio line, or CEO-style direct `Add to lock` / `Early unlock` placement. Early unlock currently lives inside Manage Lock. |
| Boost multiplier | **Implemented** | Estimated Boost is shown from the risk-engine multiplier. | Placement differs. |
| Boosted yield for this period + payout percentage | **Partial** | Annualized entitlement, info copy, and FULL/PRO-RATED state exist. | No actual period payout, period dates, or numeric payout ratio such as `82% paid out`. |
| Expandable boosted-yield explanation | **Partial** | Explanation is provided through an info action/toast. | CEO HTML uses a persistent expandable details block; designer must choose the final interaction. |
| Normal esGOAL incentive vesting | **Mostly implemented** | Amount, vesting progress, instant claim with 50% burn, and 365-day vesting exist. | No fiat equivalent. Button wording/layout differs. |
| Crisis rescue subsidy | **Partial** | Crisis track, vesting progress, burn warning, and no instant-claim path exist. | The crisis amount is present in the track data but is not displayed; no fiat equivalent. |
| Governance voting weight | **Missing from UI** | `votingWeight` is already read on-chain by `useVeGoalPosition`. | The value is not passed into/rendered by `GoalSection`; a card and product copy are needed. |

## 1. List for the designer

Please provide final desktop/mobile designs and states for the following. Use the current GoalFi dark/Oxanium design system; the CEO HTML supplies content hierarchy, not final visual styling.

1. **Final dashboard information architecture (P0).** Decide whether Profile keeps `Wallet / $Goal / Bets / Account` or whether Wallet/Bets/$Goal content is reorganized into the CEO's `Betting / LP / Token` dashboard structure. Include the destination of Account settings.
2. **Consolidated Total Assets card (P0).** Add total value, daily change, four components (wallet, active bets, LP position, token assets), explanatory copy, privacy state, loading/error/empty states, and Deposit/Withdraw actions.
3. **Betting P&L card (P0).** Design positive, negative, zero, loading, no-history, and unavailable states for 1D / 1W / 1M / 1Y / All, including settled-bet count and chart behavior.
4. **LP position summary (P0).** Resolve the compact hierarchy for current value, daily change, gUSDC shares, NAV, Your APR, Base Yield, and Lock Boosted Yield without duplicating the existing detailed APR cards.
5. **My Risk Exposure card (P0).** Show the user's fixed loss cap (`LP position × 3%`), the reserve's role, and what happens when the reserve cap is exhausted. Supply concise copy and an info/details treatment.
6. **Expanded Vault Health Dashboard (P0).** Add Global TVL, Active TVL, LP equity, retained reserve, reserve-health ratio, active reserve-cap percentage, and protection-tier status. Define which values are primary versus explanatory.
7. **Platform APR history chart (P1).** Design a real time-series chart for 7D / 30D / 1Y / All, including sparse history, unavailable windows, volatility warnings, and “as of last settlement.” Keep it visually distinct from the independent NAV selector.
8. **Combined Token Position Overview (P0).** Design the updated CEO hierarchy: total USD value, total token count, current $GOAL price, daily change, and Free / Locked / Vesting quantities plus fiat values. Specify whether the crisis track is included at full spot value and how privacy/loading/stale-price states work.
9. **$GOAL price/volatility chart (P0).** Design 24H / 7D / 30D / 1Y / All states, positive/negative/flat colors, sparse/no-history behavior, current price, daily change, timestamps, and a non-visual summary for accessibility.
10. **Buy/Sell flow, placement, and restrictions (P0).** Reuse the existing button component, but design the missing amount-entry, quote, review/confirm, wallet approval, pending, success, and failure flow. State that only Free $GOAL is tradable, Buy consumes wallet balance, and Sell proceeds return to wallet. Include disabled market, no free balance, insufficient wallet balance, slippage, quote expiry, and transaction-rejection states.
11. **Token valuation treatments (P1).** Add fiat equivalents for free $GOAL, locked $GOAL, normal esGOAL incentive, and crisis esGOAL where appropriate. Define stale/unavailable price behavior.
12. **Lock summary/actions (P1).** Decide whether `Add to lock` and `Early unlock` remain inside Manage Lock or become direct card actions. Add lock term, ratio, and penalty disclosure without duplicating the existing sheets.
13. **Boosted-yield period card (P1).** Design actual-period payout, numeric payout ratio, annualized reference, FULL/PRO-RATED state, and expandable calculation explanation. Include missing-period-data and no-lock states.
14. **Crisis subsidy and governance (P1).** Show crisis subsidy amount/value above its vesting progress, and add a Governance Voting Weight card with its calculation note.
15. **Interaction/accessibility specifications (P1).** Provide keyboard/focus behavior, accessible names, minimum tap targets, chart non-visual summaries, selected-tab/range states, reduced-motion behavior, and readable color/contrast values. Screenshots alone cannot establish WCAG compliance.

### Designer decisions needed before frontend implementation

- What exactly counts toward **Token assets** and Total Assets?
- Is crisis/Treasury esGOAL counted at full spot value in Token Position even though it cannot be instantly claimed and can be burned by principal withdrawal?
- Is **daily change** absolute, percentage, or both, and what timezone/day boundary is used?
- Is betting P&L realized-only or realized plus marked-to-market open bets?
- Is “Base yield” the selected Platform APR window, another protocol rate, or a period-specific value?
- Should the CEO's compact cards replace the current detailed cards, or act as summary cards linking to them?
- Should the current Account tab stay inside Profile after the dashboard restructure?

## 2. List for the backend developer

The frontend should not derive or invent financial values when the server owns the ledger. Please confirm field definitions, units, timestamps, and availability states for every item below.

1. **Expand portfolio/asset summary (P0).** Return an authoritative total that includes `availableCash + activeBets + lpPosition + tokenAssets`, plus each component and daily change. Suggested shape:
   - `portfolio.totalAssetsUsd`
   - `portfolio.change1dUsd`, `portfolio.change1dPct`, `portfolio.asOf`
   - `components.walletUsd`, `activeBetsUsd`, `lpPositionUsd`, `tokenAssetsUsd`
   - Document token-assets inclusion/exclusion and valuation rules.
2. **Add betting P&L history (P0).** Provide 1D / 1W / 1M / 1Y / All series, total realized P&L, settled count, and `asOf`. Each point needs timestamp and cumulative or interval P&L with the basis explicitly documented. Confirm whether open-bet mark-to-market is excluded.
3. **Return an authoritative LP risk/vault-health snapshot (P0).** The UI needs:
   - User LP equity/current position value.
   - User fixed loss cap and/or the inputs to verify `position × 3%`.
   - Global TVL, Active TVL, LP equity value, retained reserve.
   - Reserve ratio/health, current reserve-cap percentage, protection tier, and `asOf`.
   - Prefer one coherent snapshot so values cannot come from different blocks/timestamps.
4. **Add Platform APR history series (P0/P1).** Existing `/vault/platform-apr` supplies one rate per window, not chart points. Add timestamped APR-history data for 7D / 30D / 1Y / All, or formally confirm that the CEO's APR curve should not ship.
5. **Complete boosted-yield period accounting (P0/P1).** In addition to annual entitlement and `prorated: boolean`, return period start/end, theoretical entitlement, actual paid/accrued amount, payout ratio, pool available/demand where permitted, payout status, and `asOf`. This is required to render `82% paid out` honestly.
6. **Provide a Token Position aggregate (P0).** Return or formally define the authoritative quantities and USD values for Free, Locked, and Vesting plus their total, current price, `change24hPct`, and `asOf`. Confirm whether Vesting includes both normal and crisis tracks and whether restricted/crisis balances are valued at full spot value.
7. **Add $GOAL price history (P0).** The existing price endpoint only supplies the latest value. Add timestamped 24H / 7D / 30D / 1Y / All series, current price, range/24h change, source, granularity, and `asOf`. Define stale/unavailable behavior and use deterministic UTC window boundaries.
8. **Enable Buy/Sell quote execution (P0).** The frontend currently has buttons and a one-unit quote probe, but no execution flow. Configure the $GOAL/USDC market and specify the router/transaction contract: executable quote, token in/out, minimum output, fee, slippage, deadline/expiry, approval target, calldata or typed contract parameters, chain ID, and normalized errors. Only free $GOAL may be sold. If execution is entirely on-chain, confirm the authoritative ABI/address and whether the backend quote must be signed.
9. **Provide consistent $GOAL valuation (P1).** Confirm price source, freshness, unavailable/stale semantics, and which historical price is used for esGOAL/dividends. Avoid valuing historical distributions at the current price.
10. **Keep full vesting-track data available (P1).** Confirm every normal/crisis position exposes tag, remaining esGOAL amount, claimed amount, start/end, claimability, and burn rules. The frontend currently shows only the closest-to-maturity position and summarizes extras.
11. **Finish the existing Your APR blocker (P0).** Backfill/query the per-user deposit and withdrawal ledger so wallets can move from `pending-deposit-data` to `live`. The live calculation must include dividend cash flows.
12. **Expose/confirm the dividend distribution ledger for QA (P0).** Include amount, token type, timestamp, claimed/paid state, and $GOAL price at distribution time. This is necessary to verify Your APR and token-valued distributions.
13. **Tighten NAV history behavior (P1).** Add `asOf` to `/vault/nav-curve` and confirm the `window` parameter really filters points. Preserve settlement-step timestamps and do not smooth/interpolate NAV.
14. **Formally deprecate contradictory legacy APY fields (P1).** Confirm `/vault/platform-apr` is authoritative and deprecate `vault.estApy`, `estApyBoosted`, and `rewardApr` so they cannot be accidentally reused.

### Backend work that is probably *not* required

- Governance voting weight is already available from the veGOAL contract and is already read in `useVeGoalPosition`; this is currently a frontend/UI wiring gap. Backend/product should only confirm the copy/formula because the CEO example's 9,400 does not equal its displayed Free + Locked amounts.
- Free $GOAL balance, locked amount, veGOAL, Multiplier Points, lock expiry, penalty constants, and vesting positions are already read from contracts/hooks. Backend work is needed only for valuations, historical accounting, and any authoritative aggregate endpoint the team chooses.

## Suggested reply to the designer

> Hey — yes, I compared Kami's HTML against the current frontend in detail. Your read is broadly right: most of the core functionality is already there, and a large part of the difference is the UX restructure/component placement plus the NAV treatment. But there are a few genuine missing requirements beyond layout.
>
> The main gaps are: the consolidated total-assets breakdown including token assets and daily change; a historical betting P&L chart; the user's explicit LP loss-exposure cap; the fuller vault-health breakdown (Active TVL, LP equity, retained reserve, reserve cap/tier); a Platform APR history curve; the new combined Token Position Overview and $GOAL price chart; actual boosted-yield period payout/payout percentage; fiat values for the token/lock/vesting sections; the crisis-subsidy amount; and the governance voting-weight card. Buy/Sell buttons are already present visually, but the actual amount/quote/confirm/execute transaction flow is still missing and remains dependent on the configured $GOAL/USDC market.
>
> So I would describe it as “mostly existing foundations, but with a meaningful reporting/data layer still missing,” rather than a completely new dashboard or only a visual rearrangement. I’ve split the remaining work into a designer list and a backend list so we can close the gaps without rebuilding what already works.

## Verification evidence

- Current rendered signed-out Profile screenshot: `audit-evidence/01-current-profile-signed-out.jpg`

![Current GoalFi Profile shell (signed-out state)](audit-evidence/01-current-profile-signed-out.jpg)

- Updated CEO Token reference — overview, price chart, and lock: `audit-evidence/02-ceo-token-overview-price-lock.png`

![Updated CEO Token reference: position overview, Buy/Sell, price chart, and lock](audit-evidence/02-ceo-token-overview-price-lock.png)

- Updated CEO Token reference — boosted yield, vesting, crisis, and governance: `audit-evidence/03-ceo-token-yield-vesting-governance.png`

![Updated CEO Token reference: boosted yield, vesting, crisis subsidy, and governance](audit-evidence/03-ceo-token-yield-vesting-governance.png)

- Primary implementation reviewed: `src/pages/Profile.tsx`, `src/components/goal/*`, `src/components/NavStepChart.tsx`, `src/components/PlatformAprTile.tsx`, `src/components/YourAprTile.tsx`
- Data contracts reviewed: `src/services/riskEngine.ts`, `src/hooks/useBoostedYield.ts`, `src/hooks/useYourApr.ts`, `src/hooks/usePlatformApr.ts`, `src/hooks/useVeGoal.ts`
- Existing specification context reviewed: `LP_APR_SPEC.md`, `PROFILE_API_SPEC.md`
- TypeScript typecheck: passed.
- Automated tests: **51 test files passed; 448 tests passed, 1 skipped**.
- The test run emitted existing deprecation and React `act(...)` warnings; there were no failing tests.

## Audit steps and health

1. **CEO reference inventory — Healthy.** All HTML sections, controls, demo states, and JavaScript range behaviors were catalogued from the supplied file.
2. **Current frontend implementation mapping — Healthy with auth limitation.** Each reference item was mapped to production components, hooks, and API/contract types; the signed-out Profile shell was rendered successfully.
3. **Interaction/data comparison — Mixed.** Existing NAV/APR/LP/token flows are substantial, but the missing reporting surfaces above are confirmed.
4. **Build verification — Healthy.** Typecheck and the full automated test suite passed.
