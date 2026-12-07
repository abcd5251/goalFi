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
- [ ] Toolchain, build, `cargo test`, localnet e2e `demo.ts` green (agent: chain)
- [ ] Devnet deploy with new program id + setup + keeper (needs ~devnet SOL)
- [ ] Public HTTPS demo: frontend + keeper/gas station on netcup VPS (fulin-host), devnet RPC
- [ ] Chain-offline / loading states; no console spam; network badge shows DEVNET
- [ ] Lint errors fixed; `bun run build` passes; vitest green

## P1 — flagship: Risk Engine Live
- [ ] **Bet-time risk preview** in the bet slip (single + parlay legs): current vs projected
      matrix, worst case before→after, red-line gauge `TVL×α×λ`, verdict
      (reduces risk / within limit / will be refused on-chain 6014). Uses `risk.ts`
      (`winMask`, `applyToMatrix`, `maxLoss`, `redLine`) — must match program math exactly.
- [ ] **Risk Room** (`/risk`, desktop-first, default landing on desktop): live markets via
      websocket account subscriptions (polling fallback); large score-grid heatmap
      (6×6 + 3 tails) that animates changed cells; on-chain bet tape with explorer links;
      red-line utilisation per match.
- [ ] **Capital efficiency (real data)**: gross liability (Σ potential net payout of open bets)
      vs netted reserve requirement (Σ per-match max_loss). "Netting frees X% of capital".
- [ ] **What-if settlement** (labelled simulation over real state): click a score → house P&L
      for that result + loss-waterfall split (LP first-loss / reserve / pro-rata).
- [ ] **Flow bot** (keeper option, clearly labelled): bot wallets place small real devnet bets
      on both sides so the Risk Room is alive when judges arrive.

## P2 — polish
- [ ] Desktop layout (no 430px column on wide screens for Risk/Vault), design-token cleanup
- [ ] Deep link to a match/market; Solflare + Phantom tested (Solflare is a judging partner)
- [ ] Screenshots after/ ; judge-panel review loop

## P3 — submission
- [ ] SUBMISSION.md, DEMO_SCRIPT.md (≤3 min), SCORECARD.md, TEST_REPORT.md, architecture diagram
- [ ] README "built during the hackathon" section updated
