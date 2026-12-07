# E2E on the live localnet (judge journey)

Run on 2026-12-07 against a local validator (RPC :8899, ws :8900), the program deployed, 21 keeper-created markets and
the keeper gas station on :8790. Playwright + chrome-headless-shell, fresh context, 1440x900 and 390x844. Dev server on :8083.
Screenshots: `docs/hackathon/screenshots/after/e2e-*.png`. Other agents (keeper flow bot, nav work) placed bets and edited files
concurrently, so "before" numbers are the on-chain value read by the preview at that moment, not a value we left behind.

## Steps and results

| # | Step | Result |
|---|------|--------|
| 1 | Open `/` on desktop | Redirects to `/risk`. Vault KPIs real (TVL $24,895, NAV 0.9958), 21 markets listed with team names, badge "live · slot N" (e2e-01). Mobile `/` lands on `/feed`. |
| 2 | Demo Wallet + faucet | Connect is reachable from Profile (and from the bet drawers), **not from the Risk Room** (no connect button there). Gas station answers (`POST /fund`, keeper.log "gas station: 0.05 SOL"), faucet mints 1,000 test USDC (e2e-02). |
| 3 | Venezia v Sassuolo, Home Win, stake 50 | Preview: within red line, worst case 11.10 -> 80.10 USDC (e2e-03). Signed; receipt shows tx link and "See it in the Risk Room". tx `9ApQpC...DggPny` (first bet). Risk Room afterwards: Venezia -$80.10. |
| 3b | Websocket | `programNotifications` on :8900 subscribes (sub id returned), badge "live". A second browser's bet appeared in the first browser's Risk Room within about 0.5 s without reload (136.10 -> 361.10). |
| 4 | Opposite side | Book was Away-heavy (361.10), so Home 100 was the risk reducer: preview "Reduces house risk, always accepted", 361.10 -> 261.10 (e2e-06). On-chain `maxLoss` read back after signing: 261.10 USDC exactly (e2e-07). Earlier Away 100 on a Home-heavy book: 149.10 -> 136.10, "Reduces house risk", matches chain 136.10. |
| 5 | Red-line breach | Sevilla v Malaga Away (7.37), 168 USDC per bet. Preview by bet: 0 -> 1,070.16 -> 2,140.32 -> 3,210.48 -> 4,280.64 (94% used), 5th: "Will be refused on-chain (RedLineExceeded 6014)", 4,280.64 -> 5,350.80 vs red line 4,569.74, sign disabled, "Largest stake accepted now: 45.38" (e2e-08). Clicking "Use 45.38" and signing was accepted on-chain, worst case landed on 4,569.74 = exactly the red line (tx `5jVVrqts...XcUcx`). Preview math equals program math. |
| 6 | 3-leg parlay (Venezia H, Fiorentina H, Sevilla H, 10 USDC, 6.19x) | Preview per leg (current/limit/% used), verdict "Reduces house risk", signed, receipt "Parlay Placed Successfully", tx `5XxY19...EXmCDc` (e2e-09, e2e-10). |
| 7 | Console / network | See below. |
| 8 | Explorer links | `explorerTx`/`explorerAddress` (sdk.ts:306-313) already emit `?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899` on localnet. Verified in the rendered `<a href>`. No change needed. |

Transaction signatures (localnet):
- Home 50 Venezia: `9ApQpC...DggPny` (11.10 -> 80.10)
- Away 100 Venezia: `5v5ryiHHsaZg5em1poRbcSnWjop28vLKeWV2HFJGbg43fgwzJeiizpoc6FYSr7eLLU6XdM6qvpajuYmNENN4LUF3` (149.10 -> 136.10, reduces)
- Away 100 Venezia: `2Vw5mSA297tBn8vEDsSa61icxzDm2HueRv92iqc2ZA8AWWtGk4nW4H1WzHHRzSkA3MzNsGYu35mnwrnEb4ah1peh` (136.10 -> 361.10, live-update test)
- Home 100 Venezia: `54MsjYqFfjPsRyba1yGeHCZCM4hMgYPNQQAoeSVdGzAZEk6UNewfKUXkcKyC5zkxctLea1V1nBKse44dbgBUJWjU` (361.10 -> 261.10, reduces)
- Sevilla Away "Use 45.38": `5jVVrqts2GBUaUCFYRihUcwbkJmgj784W6igAy3qbF9f3z6PmETeoGpyzCE7h67378bnbfLGzapMq97XR7BocUcx` (4,280.64 -> 4,569.74 = red line)
- 3-leg parlay: `5XxY19xRXbFcTyUFrERsXB8htLGDUhJd4ThqkNt2e9e15Cugvg3KJRbTnoA1Z6c6CxMe8E8v5kpZALeM6EEXmCDc`

## Console and network
Remaining after fixes, all not ours to remove: `404 /matches/api/v1/trade/outrights` and `/buzz/topics` (backend routes that do not
exist, handled gracefully by Trade.tsx), one dev warning `[fallback:risk-engine-base] VITE_RISK_ENGINE_BASE unset` (legacy EVM service
module, intentional dev-time notice), `429 localhost:8790/fund` on page load once the demo wallet has spent its 0.05 SOL (see issues).
Gone: 400s from `/matches/api/v1/matches/<sandboxId>` on every Risk Room and Match page load, and the
"No smart account detected" warning on every bet.

## Bugs found and fixed
1. **Deep link ignored** `goalfi-frontend/src/pages/RiskRoom.tsx:72-78`: `/risk?market=<matchId>` (the "See it in the Risk Room" link) was never read; the room always opened on the worst-case market. It only looked right when the new bet happened to be the worst one. Now selects the linked match until the user picks another.
2. **Sandbox bets leaked into the tape** `src/hooks/useRiskBook.ts:97-99,122,134`: markets with sandbox match ids were filtered but their bets were not, so the tape, capital-efficiency panel and "N bets on-chain" counted old e2e bets, and each triggered a fixture lookup that returned HTTP 400 (console noise). Bets whose legs touch a sandbox market are now dropped too.
3. **Legacy console warning on every bet** `src/components/BetConfirmationFlow.tsx` (was ~1069): removed the EVM "No smart account detected" `console.warn` (dead code on Solana).
4. **Wrong copy** `src/components/BetConfirmationFlow.tsx:1774`: "Signing with your AA Wallet..." (EVM account abstraction) replaced by "Your wallet signs locally; GoalFi never sees your private key".

Verified correct without change: preview math equals program math (4 predictions matched `maxLoss` read back from chain, including a bet landing exactly on the red line), refusal verdict plus largest-stake suggestion, websocket live updates (about 0.5 s), explorer URLs.

## Remaining issues
- **Gas allowance too small**: the station gives 0.05 SOL once per 10 minutes per address; a demo wallet that places about 8-10 bets (rent for each bet account) drops under 0.02 SOL, then the page-load top-up gets 429 and later bets would fail. Suggest the keeper (not edited here) send 0.2 SOL and re-fund when low.
- **No Connect on the Risk Room** (desktop top bar and mobile): a judge must go Profile/Match to connect. (A DesktopNav component is being added by another agent; worth putting a wallet pill there.)
- Mobile Risk Room: the market rail does not scroll the selected market into view, so the highlighted row can differ from the one opened below on deep links.
- Lint: `bun run lint` fails with 4 `no-explicit-any` errors in `src/hooks/useVaultReads.ts:17` (not our change; another agent's uncommitted edit). tsc and vitest (122 files, 1140 tests) pass.
- A per-bet payout cap in the stake drawer ("Max payout reached", e.g. Max stake 168.89 at 7.37) means a single bet on an empty market cannot hit the red line; breaching needs several bets.
