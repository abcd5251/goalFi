# Settlement, repricing and payout test plan — test.app.goalfi.io

Prepared 2026-10-14. Everything below runs against **https://test.app.goalfi.io** (same release as
`app.goalfi.io`) on Base Sepolia, backend `https://dev.goalfi.io/vault/v6/risk-engine`.
Companion to the backend's `docs/regression-checklist.md` (risk-engine `origin/develop`, PR #119).

Test wallet (smart account): `0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F`.
Check anything with:
`curl -s "https://dev.goalfi.io/vault/v6/risk-engine/profile/bets?wallet=0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F"`
(`active` / `finished`, each with `singles` and `parlays`; parlays carry `legDetails[]`, `legsWon`,
and once settled `paidOut` / `repricedPayout`).

## Before you start

### Blocker recheck — 2026-10-16

BrowserOS neo placed a real 0.01 test-USDC, three-leg parlay on test.app using the
test wallet above, using picks from Trade. This covered cross-day Trade picks and sponsorship,
but did not cover switching dates in the Match calendar (see follow-up below):

- Ticket **257506986481**, transaction
  [`0x6a921750c981ede395a8a5d43db847f85ac7c65e7866dc9aace93ceb8051c6b7`](https://sepolia.basescan.org/tx/0x6a921750c981ede395a8a5d43db847f85ac7c65e7866dc9aace93ceb8051c6b7).
- Picks: Frankfurt home (1.94), Sanfrecce Hiroshima home (1.39), Manchester City home (1.25).
  `/sign-bet` returned 200 with separate kickoff timestamps `1792175400`, `1792213200`,
  `1792245600` (Oct 16 18:30 UTC; Oct 17 05:00 UTC; Oct 17 14:00 UTC).
  Combined odds 3.370; potential payout 0.0337 USDC.
- Receipt status `0x1`, block `0x2df23af` (48178095), with `BetPlaced`, ticket NFT mint,
  and a successful EntryPoint `UserOperationEvent`. The event identifies nonzero paymaster
  `0x709a4bae3db73a8e717aefca13e88512f738b27f`; sponsorship worked.
- `/profile/bets` returned the ticket as pending, with all three correct `legDetails`.
- The cross-day timestamp fix is already in `ad9c6ae`: carry each selected match's kickoff
  into the cart/signing snapshot rather than depending on the global date-filtered match list.
  The earlier sponsorship outage and its $1 global-limit cause are recorded below.

This verifies placement and indexing, not settlement of this new ticket.

### Calendar path follow-up — 2026-10-16

The user reported Tromso–KFUM Oslo (Oct 19), AS Roma–Genoa (Oct 18), and
Frankfurt–Köln (Oct 17) failing with “Tromso vs KFUM Oslo has no valid kickoff time”.
The earlier Trade-path result did not establish that the calendar path worked.

Root cause: Match list cards, detail-page markets, and the AI recommendation button
omitted the kickoff argument to `openDrawer`. The cart retained an undefined timestamp;
switching dates replaced the global match list and removed the signing fallback.

The local fix passes kickoff explicitly at those entry points and snapshots the current
fixture in `openDrawer` for legacy callers. BrowserOS neo rebuilt the exact three picks
through the patched calendar UI, switching 19 → 18 → 17. The cart retained timestamps
`1792343700`, `1792262700`, `1792175400`; signing timestamp resolution succeeded even
with an empty match list. Three regression tests cover date replacement, detail fixtures
absent from the list, and clearing a previous selection's timestamp. Deployment and a
post-deploy transaction on this calendar path remain to be verified.


- Gas is sponsored by the CDP Base Paymaster. If a bet ever fails with *"sender balance and deposit
  together is 0"*, the paymaster budget is exhausted, not the wallet: portal → Onchain Tools → Base
  Paymaster → Configuration → network **Base Testnet (Sepolia)** → raise the Global limit (now $1,000).
- The test wallet holds ~$19.6k test USDC. Every ticket below is a $10 stake.
- Kickoffs are shown in the app as UTC+7: **Oct 14 23:45** (Feyenoord–Como, Lask Linz–Liverpool),
  **Oct 15 02:00** (the 7 other Champions League fixtures), **Oct 15 23:45** (Europa League).
  Results should land within a few minutes of full time; allow until ~Oct 16 for everything.

## Tickets placed (all pending at 2026-10-14 ~20:00 UTC+7)

| Id | Ticket | Legs (pick @ odds) | Combined | Stake → payout | What it exercises |
|---|---|---|---|---|---|
| S1 | single `123609394920` | Feyenoord–Como: Como Win @ 1.98 | – | $10 → $19.80 | single win/loss, `paidOut` |
| S2 | single `646035810740` | Lask Linz–Liverpool: Liverpool Win @ 1.40 | – | $10 → $14.00 | single win/loss |
| S3 | single `197797052047` | Feyenoord–Como: Draw @ 3.96 | – | $10 → $39.60 | second single on one match (allowed); S1 and S3 can't both win |
| P1 | parlay `462821291871` | Man City H 2.07 · Aston Villa H 1.73 · Real Betis H 2.14 | 7.663 | $10 → $76.63 | 3-leg, all legs the same night (Oct 15 02:00) |
| P2 | parlay `350380315104` | Feyenoord H 3.55 · Lask–Liverpool **Liverpool** 1.40 · Aston Villa H 1.73 | 8.598 | $10 → $85.98 | **same match as singles** S1/S3 and S2; legs on two nights |
| P3 | parlay `679873312499` | Lask Linz H **8.27** · AZ Alkmaar H 1.32 · Sparta Praha H 1.39 | 15.173 | $10 → $151.73 | **early loss with unplayed legs**: long shot plays first, two Europa legs are a day later |
| P4 | parlay `790055649481` | Stuttgart A 1.36 · Liverpool A 1.40 · Real Madrid A 1.99 · Sunderland A 1.40 · AZ Alkmaar H 1.32 | 7.001 | $10 → $70.01 | **5-leg**, three nights, favourites |

Same match in several active parlays (Villa ×2, Lask–Liverpool ×3, AZ ×2) and in a single plus a
parlay (Feyenoord) is allowed by the confirmed rules. One selection per match *inside one cart* is not.

Already verified live (2026-10-14): placing a single and a 3-leg parlay; combined odds and payout
maths (one round-down at 3dp, e.g. 5 legs → 7.00199808 → 7.001 → $70.01); the stake sheet's available
balance falls by each stake; Profile Active Bets total matches; `legDetails[]` is complete with
each leg's pick and `pending` status; the cart refuses a second pick on the same match; Ticket ID shows
on Bet Placed after the redirect (fixed in `c7a48f4`).

## Results so far (checked 2026-10-17, API + app)

Every ticket above has settled. API `/profile/bets`, the Bet History P&L and the Profile cards agree.

| Ticket | Outcome | Paid | Leg detail |
|---|---|---|---|
| S1 Como Win | lost | 0 | Feyenoord won |
| S2 Liverpool Win | **won** | $14.00 (= stake × 1.40) | |
| S3 Draw | lost | 0 | |
| P1 | **lost** | 0 | Man City lost; Villa and Betis won. One lost leg loses the ticket |
| P2 | **won** | $85.98 (= signed payout) | all 3 legs won |
| P3 | **lost** | 0 | Lask Linz lost, AZ won, Sparta Praha lost |
| P4 (5 legs) | **won** | $70.01 (= signed payout) | all 5 legs won |

Bet History shows the matching net figures: +$75.98 (P2), +$60.01 (P4), +$4.00 (S2), −$10 for each loss.

Not yet proven, and why:
- **Early-loss timing (scenario 1):** P3's matches all finished before this check, so there is no
  evidence of *when* it settled relative to the unplayed legs. Needs a fresh ticket watched live.
- **Repricing and refunds (scenarios 10–14):** no fixture was cancelled, so no leg was `void` and
  `repricedPayout` stayed empty. Needs the backend to void a fixture (see below).
- **Balance reconciliation:** the test wallet is also used by other people (there are now other
  active parlays on it, including a $50 one), so wallet balance cannot be tied to these tickets
  alone. Use a dedicated wallet for the accounting check.
- `legsWon` is absent from the API for these finished parlays; per-leg `status` carries the result.

**Correction (2026-10-19): the "no odds" blocker noted on 17 Oct was not an outage.** The matches
service only prices a fixture roughly 2-3 days before kickoff. On 17 Oct nothing within the next week
was inside that window; by 19 Oct fixtures on the 20th, 21st and 22nd are priced (5/6, 18/19, 7/17), the
23rd not yet. So a fixture that shows "Odds unavailable" far ahead of kickoff is normal.
`GET https://test.app.goalfi.io/matches/api/v1/matches?date=YYYY-MM-DD` shows it (`markets.MATCH_ODDS_1X2`).

### Audit on 2026-10-19 (all finished tickets on the test wallet)

No active tickets remain; 13 finished singles and 8 finished parlays, **no inconsistencies**:
- Won tickets: `paidOut` equals the signed payout (e.g. $85.98, $70.01, $14.00).
- Lost tickets: `paidOut` 0. No parlay with a lost leg is marked won, none with all legs won is marked lost.
- **25 of 26 parlay legs checked against the real final score**, all agree (e.g. Man City 2-4 PSG lost,
  Aston Villa 6-0 won, Sparta Praha 1-1 lost). The 26th is a still-pending leg (Liverpool–Villarreal).
- **Early loss with an unplayed leg: confirmed.** Ticket `827861101514` is `lost`, `paidOut` 0, with its
  third leg still `pending`: it settled as soon as the second leg lost without waiting for the third.
  (This is a ticket from another user of the wallet, not P3, whose legs had all finished.)
- Still not exercised: a `void` leg / `repricedPayout` and all-void refunds (nothing was cancelled).

### Round 2 (placed 2026-10-20 on fixtures with odds) and a bug it found

| Ticket | Legs | Expect |
|---|---|---|
| parlay `108033363805` | Slovan Bratislava away 18.31 (UCL 19:00 UTC Oct 20) · Kashima away 1.91 · Fagiano Okayama home 1.81 (J1 10:00 UTC Oct 21); combined 63.299, $632.99 | **early loss**: Slovan leg loses ~21:00 UTC Oct 20, the J1 legs are still pending, ticket `lost`, payout released |
| parlay `172469292708` | Roma H 1.16 · Man City H 1.12 · Porto H 1.58 · Napoli H 1.78 · Liverpool H 1.50; 5.48x, $54.80 | 5-leg favourites, won at $54.80 (or repriced if a leg is voided) |
| single `103228527532` | Fenerbahçe H 1.62 (16:45 UTC Oct 20) | win/loss |
| single `515393900105` | Dortmund away 1.31 (16:45 UTC Oct 20) | win/loss |

Found live and fixed (`a577d5d`): parlay **details opened from Profile showed "Selection details unavailable"**
for every leg and 63.30x instead of 63.29x. `request()` quotes integer `odds` fields, so `legDetails[].odds` was
the string `"18310"` and the leg parser (numbers only) threw the whole list away. The earlier tests used numeric
fixtures, which is why it slipped through; the new tests use the quoted shape. Verified on the deployed build:
legs, picks and odds show, and Profile and the details screen agree.

Also seen: the new "one single per market" rule (`hasSingleInMarket`) hides a card's odds once you hold a single in
that market, so you can't add that match's 1X2 to a parlay either. That contradicts the confirmed rule that a match
may be in a single and a parlay. Product/design to decide: hide only the single path, or keep.

## What to check once matches finish

For each ticket record the UI value, the API value and (if you can) the vault event. They must agree.

| # | Scenario | Expect |
|---|---|---|
| 1 | **P3 loses on Lask Linz** (very likely, Oct 14 ~23:45–01:45) | Ticket moves to *Finished* as **Lost** within minutes, **before** the Oct 15 Europa legs play; the two unplayed legs stay `pending`; Active Bets total drops by $10 and the locked payout is released (`/vault/health`, Active TVL) |
| 2 | Any single that loses | `lost`, `paidOut` 0, stake gone from Active Bets |
| 3 | Any single that wins | `won`, `paidOut` = stake × odds (±rounding), wallet balance up by that amount **without any claim step** (claim UI was removed; winnings are automatic) |
| 4 | **P2**: any leg loses | Lost immediately, remaining legs untouched. If all three win: Won at the signed $85.98 |
| 5 | **P1 / P4** all legs win | Won at signed payout ($76.63 / $70.01); `legsWon` = leg count; per-leg badges green |
| 6 | A parlay with one lost leg and others pending | Never shows as won; Profile card shows the legs-won counter honestly |
| 7 | History navigation | "View Details" on a finished ticket opens read-only Bet Placed/settled screen with correct Ticket ID, odds, stake, payout; leg rows link to the match |
| 8 | Amount parity | UI payout = API `paidOut` = vault payment. Profile NAV/P&L moves by the same figure |
| 9 | Displayed odds | Note: API `odds` is rounded to 2dp (P2 → 8.60) while the ticket screen floors (8.59x). Payout uses the exact 3dp value ($85.98). Confirm the team accepts this, or align the display |

## Scenarios that cannot be forced from the app — ask the backend

Repricing and refunds need a cancelled/postponed match. Ask JP/Sergei to cancel (or mark void) one
fixture on testnet through the owner/admin route, then check:

| # | Setup | Expect |
|---|---|---|
| 10 | Cancel **Aston Villa–Fenerbahçe** before kickoff (it is a leg of both P1 and P2) | Leg shows `void`; ticket stays alive; `repricedPayout` = stake × product of remaining odds (P2 without Villa: 3.55×1.40 = 4.970 → $49.70); if the rest win, `paidOut` = `repricedPayout` < `potentialPayout`; UI shows the repriced value and the "leg dropped" state |
| 11 | Cancel one leg of **P4**, others win | Settles Won at 4 re-multiplied legs |
| 12 | Cancel **every** leg of one ticket | Full stake refund, **automatic** (V3.2); history shows *Refunded*. Today the backend path is manual review for all-void, so expect a gap here |
| 13 | Postpone one leg | Stays `pending` for 24h after original kickoff, then drops (spec §3.4) |
| 14 | Lost + cancelled on one ticket | Lost; released immediately |

Do not run 10–14 on a ticket whose other legs are about to decide it, or you lose the repricing
evidence. P2 and P4 are the best candidates; P3 is reserved for the early-loss case.

## Pricing and quote checks (can be done any time, no match needed)

1. Odds drift: leave the stake sheet open >15s; prices refresh. If odds fall by more than 1% the app
   asks for confirmation (`ODDS_CHANGED`). Needs `PARLAY_SERVER_PRICING=true` on the backend, currently off, so
   today this is client-side only. Do not mark as passed until the backend flag is on.
2. Cap: a stake whose payout exceeds `currentMaxPayout` should be refused or shown capped
   (`PAYOUT_CAPPED` / `capped: true`). The frontend already blocks stakes at or above the cap.
3. Min/max: stake 0.01 accepted, above the cap refused; 2-leg parlay cannot be staked (3 or 5 only).
4. Same-match picks: cart keeps one selection per match (a second pick on the same match is ignored
   silently, no message; see open issues).

## Open issues found while testing (frontend)

Fixed 2026-10-17 (`a974984`):
- Parlay tab empty state now says how to add legs and has a "Browse matches" button (verified live).
- Stake sheets no longer flash "Available $0.00 / Insufficient balance" (nor the placeholder 2450)
  before the on-chain balance answers; the store tracks `usdcBalanceLoaded` (unit-tested, **not yet
  seen live** because no fixture has odds to open a stake sheet).
- Profile parlay cards derive the combined odds from the legs' exact prices, so Profile and the placed
  screen agree (8.59x, not 8.60). Unit-tested; not yet seen live for the same reason.

Not a bug, left as is:
- Picking a second selection on a match already in the cart: the code shows an "Already picked this
  match" warning and the pick buttons grey out (parlay spec §8). I saw no message on the older build;
  re-check when odds return.
- Profile shows 3 rows per section (singles first); parlays sit behind "View all". By design.

## Still missing for launch (from LAUNCH_PLAN_2026-10-02.md plus today)

Frontend (Gio): ticket → match navigation and positions (GOA-487/488); finish parlay UI integration
(deselect states, V3.2 ticket states Partially complete / Leg dropped / Refunded, receipt/NFT/Resale);
Copy Bet links if in scope; `ODDS_CHANGED` / `PAYOUT_CAPPED` handling before the backend turns server
pricing on.

Backend/ops: parlay risk engine §8.6 rollover and §8.7 cancellation re-slice (Sergei's two reports,
awaiting Kami/Jakub) and the checklist cases that change with them; `PARLAY_RISK_MODE` is `log`, must
be `enforce` for 4.5/4.6; TWAP acceptance and the **mainnet price/rate source** (potential blocker);
booking repair and ledger cleanup #111 (reconciliation solvency still ≈ −21k); indexer backfill RE-14;
Safe 2-of-3 + 48h signer timelock (signer addresses still needed); owner-route/KMS operations and
monitoring; mainnet risk config (enforce odds checks, remove faucet/minting); legacy and all-void
tickets; release rehearsal 26–29 Oct.

New from today: **production paymaster policy**. Mainnet sponsorship is capped at $10k/month with a gas
+7% fee; set a contract allowlist, per-user and global limits that match expected volume, and alert on
budget use. The testnet outage was just a $1 global limit.
