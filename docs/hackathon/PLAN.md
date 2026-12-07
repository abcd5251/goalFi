# GoalFi — hackathon plan (living checklist)

Deadline: **Tue 8 Dec 2026, 16:00 ET / 22:00 Italy**. Branch: `hackathon/risk-engine-live`.
Inputs: [RESEARCH.md](RESEARCH.md), [AUDIT_FRONTEND.md](AUDIT_FRONTEND.md).

## Strategy in one line
GoalFi is the only sportsbook whose risk book is public program state. Make that visible:
**Risk Engine Live** — every bet shows, before you sign, exactly how it moves the house's
39-state exposure matrix and red line, and the on-chain program enforces the same math.

Why this over alternatives (pm-AMM bounty, AI picks, perps-on-matches): it builds on the one
thing competitors (Polymarket/Kalshi order books, Monaco/SX P2P, Web2 books) cannot show —
a publicly visible, bet-time-enforced risk limit (per-match red line plus a book-wide `locked <= tvl` cap) checked atomically with the money movement. It is not a hard bound on LP loss: parlay slices and the trusted oracle are caveats, see TEST_REPORT. It answers all four
judging questions (user: LPs + bettors; working e2e; why Solana: atomic risk check per bet,
one account per match; execution: visual).

## P0 — reliability & eligibility
- [x] Toolchain, build, `cargo test` (22 passed), localnet e2e `demo.ts` green incl. rebate and settle-before-kickoff refusal, `bun scripts/verify.ts` 104/104 (agent: chain)
- [ ] Devnet deploy with new program id + setup + keeper (needs ~devnet SOL)
- [ ] Public HTTPS demo: frontend + keeper/gas station on netcup VPS (fulin-host), devnet RPC
- [x] Chain-offline / loading states; no console spam; network badge shows DEVNET
- [x] Lint errors fixed (0 errors); `bun run build` passes; vitest 1158 passed

## P1 — flagship: Risk Engine Live
- [x] **Bet-time risk preview** in the bet slip (single + parlay legs): current vs projected
      matrix, worst case before→after, red-line gauge `TVL×α×λ`, verdict
      (reduces risk / within limit / will be refused on-chain 6014). Uses `risk.ts`
      (`winMask`, `applyToMatrix`, `maxLoss`, `redLine`) — must match program math exactly.
- [x] **Risk Room** (`/risk`, desktop-first, default landing on desktop): live markets via
      websocket account subscriptions (polling fallback); large score-grid heatmap
      (6×6 + 3 tails) that animates changed cells; on-chain bet tape with explorer links;
      red-line utilisation per match.
- [x] **Capital efficiency (real data)**: gross liability (Σ potential net payout of open bets)
      vs netted reserve requirement (Σ per-match max_loss). "Netting frees X% of capital".
- [x] **What-if settlement** (labelled simulation over real state): click a score → house P&L
      for that result + loss-waterfall split (LP first-loss / reserve / pro-rata).
- [x] **Flow bot** (keeper option, clearly labelled): bot wallets place small real devnet bets
      on both sides so the Risk Room is alive when judges arrive.

## P1b — on-chain novelty and verifiability (added after the technical judge review)
- [x] **Netting rebate** in `place_bet` (commit `289498c`): up to +1.5% on profit for risk-reducing singles, clamped by headroom so `max_loss` never rises; rebate shown in the bet-slip preview
- [x] **Exposure deltas in events** (`max_loss_before/after`, `red_line`, `rebate_bps`, `payout`) for `BetPlaced` and `ParlayPlaced`
- [x] **Program hardening**: settle only after kickoff (6020), `max_odds_age` 60..3600, `reserve_share_bps <= 10000`
- [x] **Proof of Solvency** (commit `19b956f`): `solvency.ts`, Risk Room panel, `bun scripts/verify.ts` (104/104 localnet), 11 vitest cases
- [x] UX fixes from the judge review (commit `baf4ca3`)
- [x] Docs aligned with code; SCORECARD.md written

## P2 — polish
- [x] Desktop layout (no 430px column on wide screens for Risk/Vault), design-token cleanup
- [x] Deep link to a match/market
- [ ] Solflare + Phantom manual test (Solflare is a judging partner)
- [x] Screenshots after/ ; judge-panel review loop

## P3 — submission
- [x] SUBMISSION.md, DEMO_SCRIPT.md (≤3 min), SCORECARD.md, TEST_REPORT.md, architecture diagram
- [x] README "built during the hackathon" section updated

## Still to do (owner, before the 8 Dec 16:00 ET deadline)
- [ ] Rebuild the `.so` from HEAD and deploy to devnet (`anchor deploy`, `CLUSTER=devnet bun scripts/setup.ts`); needs devnet SOL. Consider `update_config max_odds_age=300` (allowed range is 60..3600)
- [ ] Public HTTPS URL for frontend + keeper/gas station (fulin-host on the netcup VPS), keyed devnet RPC; supervised keeper and flow bot; fill in the URL in SUBMISSION.md and README
- [ ] Run `bun scripts/verify.ts --rpc <devnet>` on the deployed book and record the real count
- [ ] Record the demo video (script: `DEMO_SCRIPT.md`, 3:00 max) and add the link
- [ ] Owner confirms the base-vs-hackathon split in SUBMISSION.md
- [ ] Solflare and Phantom manual test; re-shoot screenshots on devnet if time allows
- [ ] Known, not planned this round: multi-signer oracle with dispute window, per-parlay lock tracking (TEST_REPORT finding 2), simulateTransaction-based preview, event-driven UI
