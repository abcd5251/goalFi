# Judge review (UX): GoalFi Risk Engine Live

Method: fresh Playwright contexts at 1440x900 and 390x844 against the local dev server and live localnet. Flow walked: land, Risk Room, Demo Wallet, faucet, bet via risk preview, Risk Room again, Vault. Screenshots in `/private/tmp/claude-501/judge-shots/` (d-* desktop, m-* mobile). No source edited. Scores are blunt and ignore effort.

## Scores

| Criterion | Score | Evidence |
|---|---|---|
| Innovation | 8 | `d-01-land.png`, `d-15-risk-after.png`: a 39-cell public exposure matrix that visibly rewrites itself after my own bet (Dortmund v Inter: worst case -$32, "67% of capital freed by netting"). `d-12-confirm.png` shows a now/after matrix before signing. Genuinely different from every orderbook prediction market. |
| UI/UX | 6 | Dark, consistent, matrix is striking, but see flaws: "BETS CLOSED" banner next to a 1d 6h countdown (`d-09-match.png`), stacked pages bleeding through the confirm and receipt screens (`d-12`, `d-14`), duplicated screens, jargon (alpha, lambda, NAV, gUSDC, waterfall). Far from Linear/Stripe polish. |
| First-timer usability | 5 | Heading explains the idea in one line, which is good. But 2 of the 4 hero KPIs are red numbers with no context, the flow detours through a generic sportsbook screen, mobile lands on a news Feed (`m-01-land.png`), and Risk Room is hidden under Vault on mobile. |
| Demo quality | 6 | End-to-end works: demo wallet in ~3s, faucet ~6s, sign and place ~7s, matrix updated, tape shows my bet (`d-18-risk-scroll2.png`). Loses points: Risk Room is quiet (20 of 21 matches "Flat" and 0 bets), selection auto-jumps, and the post-bet screen is a generic ticket. |
| Adoption potential | 4 | Real problem (opaque house risk), but audience is LPs and quants, not bettors. Nothing shows why an LP would deposit: no APR, vault NAV is 0.9971 and "House realised P&L -$85.98", reserve health 0.0%, "Fully shared" in red (`d-05-vault.png`). Devnet/test USDC only. |

## What I saw, step by step

1. Land on `/`: desktop redirects to `/risk` (good, value prop in the H1 within 3s). Mobile `/` is a Feed of Man Utd news, Declan Rice rumours, highlights. A judge on a phone has no idea this is a risk-engine product (`m-01-land.png`).
2. Risk Room desktop: strong. But the four KPIs ("Open liability $23", "Worst case -$23", "Reserve health 0.0%") read as "this product is losing money". Reserve health 0.0% in green looks broken.
3. Connect modal: "No install. A devnet key stays in this browser" while the badge says LOCALNET; Phantom/Solflare show "Install" in a headless browser. Demo Wallet is the right default and clear.
4. Vault faucet: toast "+1,000 test USDC" overlaps the red-line card (`d-06-faucet-1s.png`). Faucet label says "devnet faucet" on localnet. On mobile the faucet is far below the fold.
5. "Place a bet on this match": opened a different match than the one displayed in both runs (Risk Room showed Barcelona, bet page was Dortmund v Inter; mobile showed Venezia, landed on Lens v Bodo/Glimt). The auto-selected market jumps as the flow bot trades.
6. Match page: header says "Betting Closes in: 1d 6h" and the banner right under says "BETS CLOSED 1d 6h 30m". Contradictory, on the money path (`d-09-match.png`, `m-07-match.png`). Bets still work.
7. Stake sheet: clean. Risk preview only appears on the second step (Confirm), below the fold on mobile; no hint on the stake step that a risk check exists.
8. Confirm: risk preview is the best moment in the app, but the text is jargon ("Reduces house risk, always accepted", "74.06 → 32.00 USDC" with no sign or $). Underlying page's "OVER / UNDER" strip bleeds through at the bottom (`d-12-confirm.png`).
9. Bet Placed: same bleed-through (Sevilla odds 1.48/4.63/7.38 from another page under the receipt). "See it in the Risk Room" CTA is present, good, but "Match status" is an empty "—" collapsed box. My two screenshots 1s and 7s apart were identical.
10. Risk Room after: matrix rewritten, Dortmund moved to top, tape shows "Borussia Dortmund win 31s ago" unlabeled vs "Simulated flow". Satisfying, but the tape is below the fold on desktop and you must scroll an inner container.
11. Mobile Risk Room: market list is a one-card carousel (21 markets hidden), matrix is below the fold, "Values off" toggle is unexplained, "1 bets" grammar, "Σ worst case of every ope..." truncated. Bottom nav has no Risk Room entry and highlights Vault (`m-12-risk-after.png`, `m-04-vault.png`).
12. Console: only 3x `[fallback:risk-engine-base] VITE_RISK_ENGINE_BASE unset` warnings (prod-pointing fallback URL) and two 404 resource errors on Profile. No uncaught errors.
13. Profile: shows my bet with "PENDING", USDC $950, SOL fees 0.195. Fine.
14. "How it works" strip sits at the very bottom of Risk Room (`d-18`), after the user has already had to infer it.

## Ranked fixes

1. **Fix the contradictory "BETS CLOSED" banner next to "Betting closes in".** `src/pages/Match.tsx` and `src/components/match/PrematchBettingClosesStrip.tsx` (copy comes from `src/lib/timeUtils.ts:159`). A judge reads this as "I can't bet" on the only conversion step. Effort S.
2. **Make "Place a bet on this match" and the highlighted market agree; stop the selection from jumping.** `src/pages/RiskRoom.tsx` (~line 180, `current`). Pin the selection once the user chooses or loads; do not re-sort under them. Effort S.
3. **Mobile: land on Risk Room (or a one-screen pitch) instead of Feed, and add Risk Room to nav.** `src/App.tsx` routing, `src/components/BottomNav.tsx`. On phones the pitch is invisible and Risk Room is buried under Vault's segmented control. Effort M.
4. **Kill the page bleed-through on Confirm and Bet Placed.** Overlays in `src/components/BetConfirmationFlow.tsx` / `BetPlacedScreens.tsx` are transparent over the underlying page. Opaque background or true route. Looks broken in the screenshot a judge will take. Effort S.
5. **Rewrite the KPI row in plain language with context.** `src/pages/RiskRoom.tsx`: "Open liability $23" becomes "Most the house can lose right now: $23 of $24.9k pool (0.1%)". Show Reserve health as "Reserve: empty (starts after first profit)" instead of 0.0% green. Effort S.
6. **Put the risk check in the stake step and translate the preview.** Add a one-line "Risk check: accepted, worst case $32 of $4,985 limit" under the stake input; in the confirm card prefix $ and state sign ("House worst case falls from $74 to $32"). `src/components/StakeSheetParts.tsx`, risk preview component. Effort M.
7. **Seed a visibly alive demo book.** Flow bot only produced 5 bets over ~3 min; 20 of 21 markets say "Flat, 0 bets". Raise cadence, cover top 5 matches, and sort the list by activity. `solana/keeper` flow bot. Effort S.
8. **Explain value, not mechanism, for LPs on Vault.** Show APR/earned fees, 7-day NAV chart, and a one-line "why deposit"; replace red "Fully shared" pill with neutral status. Currently NAV 0.9971 and realised P&L -$85.98 argue against depositing. `src/pages/Vault.tsx`. Effort M.
9. **Bet Placed: show the before/after matrix delta and a "your bet is cell X" highlight, and a one-tap "Watch it in Risk Room" primary button.** The receipt is a generic ticket and the emotional payoff is one click away. Remove empty "Match status". `BetPlacedScreens.tsx`. Effort M.
10. **Mobile Risk Room layout: vertical market chips, matrix above the fold, hide or label "Values off", fix "1 bets" and truncated subtitle.** `src/pages/RiskRoom.tsx`. Effort M.
11. **Move "How it works" (3 steps) above the matrix and add a first-visit 10-second guided tour, plus label real vs "Simulated flow" tape rows consistently.** `src/pages/RiskRoom.tsx`. Effort S.
12. **Housekeeping a judge notices: faucet toast overlap, "devnet" wording on localnet, 404s on Profile, `VITE_RISK_ENGINE_BASE` fallback pointing at dev.goalfi.io, truncated "Borussia Do..." axis label, move faucet button next to wallet balance and show it on mobile above the fold.** `src/pages/Vault.tsx`, connect modal, `.env`. Effort S.

## Judge verdict

Strong concept, one genuinely memorable screen (the matrix reacting to your bet), working end to end. It is held back by sloppy edges on the main path (contradictory banner, overlay bleed-through, jumping market), a mobile first impression that has nothing to do with the pitch, and no LP-side reason to care. Fixing 1 to 5 would move UI/UX and first-timer scores by 1 to 2 points each.
