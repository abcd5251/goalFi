# What the backend needs to do — 20 Oct 2026

Written from live testing on https://test.app.goalfi.io (Base Sepolia, risk-engine
`https://dev.goalfi.io/vault/v6/risk-engine`). Each point says what to do and why.

## Scope first: is launch on testnet or mainnet?

`LAUNCH_PLAN_2026-10-02.md` and `LAUNCH_CHECKLIST_2026-10-19.md` assume **mainnet**. If launch is on
testnet, these are **not** launch blockers and can follow: Safe 2-of-3 and the signer timelock,
`DeployMainnet.s.sol`, the mainnet $GOAL price source (Chainlink/TWAP depth), mainnet infra/SSM split,
the mainnet paymaster budget. Everything below is needed either way. **Kami to confirm the target.**

## Already verified (don't redo)

- `GET /parlay/config` matches V3.2: legs 3 or 5, odds 3dp, slippage 1%, quote TTL 15s, cap 5% of TVL.
- `POST /parlay/quote`: 3 and 5 legs; `LEG_COUNT_INVALID` (2 and 4); `SAME_MATCH`; `MARKET_NOT_ALLOWED`;
  `MARKET_CLOSED` (unpriced fixture); `ODDS_CHANGED` 409; `STAKE_OUT_OF_RANGE` (below 0.01 and at/above cap);
  `capped: true` at the cap. Payouts reconcile to the exact odds.
- Settlement of 21 finished tickets (13 singles, 8 parlays): statuses, `paidOut` and per-leg results all
  agree with the real final scores. 25 of 26 legs checked against scores; the 26th was still pending.
- `/vault/goal-price`: `source: twap`, not stale.

## Must do before launch (testnet or mainnet)

1. **Make a fixture void on testnet, then check repricing and refunds.**
   Why: `repricedPayout`, a `void` leg, "leg dropped" and the all-void refund have **never been seen**; nothing
   has been cancelled so far, and the frontend shows these states from backend data we can't produce. The
   all-void path is currently manual review, but V3.2 says automatic refund. Pick a fixture that sits in
   several open parlays (see `SETTLEMENT_TEST_PLAN.md` scenarios 10-14) and report what the
   engine did.

2. **Return the exact combined odds from `/profile/bets` (and exact leg odds).**
   Why: `odds` on a parlay is rounded to 2dp (63.299 comes back as 63300) while `potentialPayout` uses the exact
   3dp value, and `legDetails[].odds` is also 2dp. The app had to rebuild the exact figure from payout ÷
   stake. Serve the signed value (63299) or a `combinedOddsScaled` field so every screen can agree without
   a workaround.

3. **Add a settlement timestamp (`settledAt`) per ticket in `/profile/bets`, and serve `legsWon` for
   open parlays.**
   Why: we can prove *that* a ticket lost early but not *when* — the early-loss rule (a lost leg settles the
   ticket without waiting for unplayed legs) can only be shown with timestamps. `legsWon` is missing, so the
   V3.2 "Partially complete" state can't be shown from the API.

4. **Confirm the early-loss timing on the two tickets prepared for it** (below). The ticket must flip to lost
   within minutes of its first losing leg, with its other legs still `pending`, and its locked payout must be
   released (`/vault/health` Active TVL drops).

5. **Indexer backfill from block 45908822 (RE-14) and ledger cleanup #111**; make `GET /vault/reconciliation`
   respond. Today it returns **404 `Cannot GET /v6/risk-engine/vault/reconciliation`** though the regression
   checklist (5.6) relies on it. Why: without it nobody can prove contract Active TVL equals the ledger, and
   the solvency figure read about −21k before the cleanup. A payout/accounting failure is a no-go.

6. **Parlay risk engine §8.6 rollover and §8.7 cancellation re-slice (Sergei's two reports), then
   `PARLAY_RISK_MODE=enforce`.**
   Why: as written the engine books −400/+400 where the vault really faces −700/+100, and after a leg cancels it
   keeps −81 where the real exposure is −260. A match can end 30% over its red line with **no alert**.
   Waiting on Kami/Jakub's decision. `log` mode only logs; `enforce` is what actually refuses.

7. **Turn on `PARLAY_SERVER_PRICING` and confirm `ODDS_CHANGED` / `PAYOUT_CAPPED` end to end.**
   Why: today the price-drop and capped-payout prompts run client-side only. The frontend side is ready to be
   checked as soon as the flag is on (needs the flag on a testnet fixture with odds).

8. **Lock down the owner/admin routes (`mark-finished`, `void-refund`, `blast-door`, `update-signer`,
   crisis-rescue).** The plan notes `AdminVaultController` has no app-level auth guard. Why: on testnet it
   still lets anyone who can reach the ingress move funds or finish matches; confirm ingress restrictions
   or remove the routes.

## Should do for a stable launch

9. **Paymaster (CDP) policy and alerting.** On 14 Oct every parlay failed with "sender balance and deposit
   together is 0" because the **global sponsored-gas limit was $1 and 99% spent** (log:
   `pm_getPaymasterData Request denied`). It is now $1,000 on Base Sepolia. Why it matters: when this budget
   runs out, nobody can place any bet and the error looks like an empty wallet. Add a budget alert (e.g. 80%),
   a per-user cap, and a contract allowlist. Check the budget before each test round.

10. **Pricing window.** The matches service only prices a fixture roughly 2-3 days before kickoff, so on 17 Oct
    nothing in the next week had odds and every card said "Odds unavailable". Confirm that is intended; if not,
    extend it. Also keep the odds/preview jobs stable for 7 days (Allen's item) and alert when zero
    fixtures are priced.

11. **Monitoring:** signer events, paused state, failed bookings (the repair queue), 5xx rates, KMS signer gas
    balance with a named top-up owner; give the box an Elastic IP.

12. **Remove or gate `POST /faucet/goal` and the test minting paths** before any public launch.

## Not needed from backend

- Parlay config/leg counts are fine as-is; the frontend only reads them.
- Ticket → match navigation, positions and the Bet Placed screen are frontend work and done.

## Tickets prepared for you (test wallet `0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F`, all $10, 20 Oct)

| Ticket | Legs | Why |
|---|---|---|
| parlay `108033363805` | Roma–Slovan **Slovan away 18.31** (UCL 19:00 UTC today) · Kyoto Sanga–Kashima **Kashima away 1.91** · Fagiano–Mito **Fagiano home 1.81** (J1 10:00 UTC tomorrow) | **early loss**: the long shot should lose around 21:00 UTC tonight, hours before the J1 legs, so expect `lost`, legs 2-3 `pending` |
| parlay `172469292708` | Roma H 1.16 · Man City H 1.12 · Porto H 1.58 · Napoli H 1.78 · Liverpool H 1.50 (all 19:00 UTC today) | 5-leg favourites, expect won at $54.80 |
| single `103228527532` | Fenerbahçe H 1.62 (16:45 UTC today) | single win/loss |
| single `515393900105` | Dortmund away 1.31 (16:45 UTC today) | single win/loss |

To exercise repricing, cancel **one leg of the 5-leg ticket** (e.g. Napoli–Bodo/Glimt) *before* kickoff and
report `repricedPayout` (expected 1.16×1.12×1.58×1.50 = 3.079 → $30.79) and `paidOut`.
