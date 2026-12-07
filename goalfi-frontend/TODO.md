# GoalFi Granular Project Completion Checklist

This document details every specific action required to move GoalFi from its current state — a
fully API-integrated React app running against the live `dev.goalfi.io` backend on Base Sepolia
— to a production-ready Web3 dApp (and, later, a Telegram Mini App).

> **Scope note.** Items ticked below were verified against the code, not assumed. Items left
> unticked are genuinely outstanding. See "Deliberately out of scope" at the bottom for work
> that is *intentionally* not being done yet — do not tick those, and do not delete the
> features they refer to.

---

## 🎨 Phase 1: UI/UX Final Polish & Layout Validation

- [ ] **Colors & Theming**: Audit codebase to ensure all colors (e.g., `#060A14` base, `#00E676` neon green) use CSS variables (`var(--...)`) or Tailwind config tokens, eliminating hardcoded hexes. Currently ~263 literal `#F1F9FF` and ~295 literal `#9FBAD4` call sites.
- [x] **Typography**: Font families validated against the shipped app and `DESIGN.md` corrected — it claimed Space Grotesk as the *primary* face. Reality: **Oxanium** is the design default (`font-oxanium`, ~711 call sites) with **Space Grotesk** as the `body`/`font-sans` fallback (~8 call sites); both load from one `<link>` in `index.html`. Tracking and line heights are still unaudited against Figma.
- [ ] **Component Geometry**: Ensure all outer cards use exactly `16px` (`rounded-2xl`) and inner pills use `8px`-`12px` (`rounded-lg` / `rounded-xl`).
- [ ] **Animations & Haptics**:
  - Add native Telegram Haptic Feedback (`window.Telegram.WebApp.HapticFeedback.impactOccurred('light')`) to all major button clicks.
  - Smooth out drawer slide-up transitions and `animate-breathe` bet confirmation glows.
- [x] **Responsive Scaling**: Mobile-browser layout hardened — no clipping down to a 320px viewport, `dvh` instead of `vh` so the iOS URL bar cannot crop fixed elements, `env(safe-area-inset-*)` honoured on bottom-flush surfaces, reference-counted scroll lock on every overlay, and 44px minimum touch targets via invisible hit-slop. Not yet verified inside the Telegram Mini App frame.

---

## ⛓️ Phase 2: Web3, Wallet & Gasless Implementation

- [x] **Wallet Connection**: Coinbase CDP embedded-wallet connector shipped (`src/config/wagmi.ts` + `src/config/cdp.ts`), on `@coinbase/cdp-*` 0.0.113.
- [ ] **Telegram Seamless Auth**: Integrate Telegram Mini App `window.Telegram.WebApp.initData` validation backend to automatically provision embedded wallets via Coinbase Smart Wallet.
- [ ] **Gasless Transactions (Account Abstraction)**:
  - Integrate a Paymaster.
  - Test sponsored transactions for placing bets.
- [x] **Token Management**: Testnet $GOAL faucet wired to `POST /faucet/goal` (`claimGoalFaucet`), and the USDC deposit sheet (`src/components/sheets/DepositUsdcSheet.tsx`) is now reachable from inside the betting funnel, not just Profile. A fiat on-ramp is still mainnet-only work.
- [x] **Signature Flows**: The bet drawer requests an EIP-712 signature from the risk engine (`POST /sign-bet` via `signBet`) and `BetConfirmationFlow.tsx` submits that, rather than a raw transaction.

---

## 🔌 Phase 3: Data Migration (Replacing Mock with Real API)

*Done. There is **no** mock backend and no `setTimeout` stubs — `src/lib/api.ts` and
`src/services/riskEngine.ts` are the only network layers and both talk to `dev.goalfi.io`. See
"Endpoint Inventory" in `API_SPEC.md` for the generated list of every path the app calls.*

- [x] **Feed (`GET /api/v1/feed`)**: Connected, plus the `/feed/news`, `/feed/highlights` and `/feed/transfers` filter tabs. Server-side sort ordering still needs a backend-side audit.
- [x] **Match Detail (`GET /api/v1/matches/:id`)**: Connected, with `/timeline`, `/info`, `/form`, `/h2h`, `/standings`, `/stats`, `/momentum`, `/ratings`, `/next-match`, `/briefing`, `/highlight` and `/five-d-preview` as independent per-section queries.
- [x] **Lineups (`GET /api/v1/matches/:id/lineup`)**: Connected to the pitch overlay, with an unannounced-lineup fallback state.
- [x] **Public Prediction Voting**: Shipped as `POST`/`DELETE /api/v1/matches/:id/poll/vote`, returning real community counts. `POST /matches/:id/predict` still exists but is only wired into the dev Playground.
- [x] **Betting Markets**: 1X2, Handicap (dynamic lines) and Over/Under (dynamic lines) are quoted live off the matches API, keyed by contract `MarketType`. Correct Score remains a deliberate fake door (see below).
- [x] **Buzz Social Market (`GET /api/v1/buzz/topics`)**: Connected — live pools, prices and participant counts.
- [ ] **Portfolio streaming (`wss://api.goalfi.io/ws/portfolio`)**: **Known deviation.** The shipped implementation is a **15-second poll**, not a WebSocket: `usePortfolioSocket.ts` runs `setInterval(fetchPortfolio, 15_000)` (`POLL_INTERVAL_MS`, commented "real-time not critical for MVP"). The `wss://` push stream above is still the intended end state; until the backend exposes it, the name `usePortfolioSocket` is a misnomer for a poller.

---

## 🧪 Phase 4: Smart Contract Interaction Testing

- [ ] **Vault Deposit**: Test injecting USDC into the vault smart contract. Verify balances update on the frontend.
- [ ] **Vault Withdrawal (Instant & Requested)**:
  - Test standard withdrawal queue logic.
  - Test `instantWithdraw` and verify the slippage/penalty math displayed in profile matches the smart contract payload.
- [ ] **Bet Placement (`placeBet`)**: Test end-to-end execution of a smart contract bet placement via the Vault Router.
- [ ] **Oracle Settlement (`resolveMatch`)**: Simulate an oracle pushing match results on-chain. Verify the frontend instantly marks the bet as "Settled" -> "Won/Lost" and updates the profile ROI tab.

---

## 🛠️ Phase 5: Interaction

- [ ] **Button Audit**: *Partially addressed.* Three genuinely dead buttons (no `onClick`, no navigation) were removed this pass. Still outstanding: a full manual tap test of every button across Feed, Match Detail, Trade and Profile. **Not** dead buttons — leave them alone: Outrights (`Trade.tsx`), Quest Rewards (`sheets/QuestRewardsSheet.tsx`), Correct Score (`config/markets.ts`) and Match→Rate (`Match.tsx`) are intentional "Coming Soon" fake doors for roadmap features.
- [ ] **Form & State Validation**:
  - Test Stake Input edge cases (inputting negatives, letters, or zero).
  - Test max balance constraints ("Insufficient Balance" UI handling).
- [x] **API Graceful Degradation**: Explicit error + retry states replace the previous silent blanks; `GET` requests retry 502/503/504 three times with backoff (`fetchWithTransientRetry`), a 401 triggers one `/auth/refresh` retry, and the risk engine's `RiskEngineHttpError` carries the status so a 404 renders "empty" rather than "broken". A 404 on one Overview section hides only that section. `ErrorBoundary` wraps every routed tab.
- [ ] **State Reactivity**: Verify that changing a "Followed Team" in the profile immediately updates the sorting hierarchy in the Feed tab without requiring a hard refresh (Zustand store tracking).

---

## 📱 Phase 6: Telegram Mini App (TMA) Specific Testing

- [x] **SafeArea Padding**: `index.html` now sets `viewport-fit=cover`, so `env(safe-area-inset-*)` resolves to real values; bottom-flush fixed elements add the inset on top of their existing padding, so nothing clips under a modern phone home bar. The Telegram-specific `window.Telegram.WebApp.safeAreaInset` path is untested.
- [x] **Keyboard Behavior**: Stake inputs use the correct `inputMode`/`type` so iOS shows a numeric pad without the 16px-font auto-zoom, and the drawer no longer jumps when the keyboard opens. Verified in mobile Safari/Chrome, not inside the Telegram frame.
- [ ] **Main Button Hook**: Ensure the native Telegram `MainButton` is utilized for critical CTA actions optionally instead of embedded React buttons block.
- [ ] **Closing Confirmation**: Ensure users aren't accidentally swiped out of the TMA during critical bet creation (use `window.Telegram.WebApp.enableClosingConfirmation()`).

---

## 🚀 Phase 7: Post-Launch & Scaling

- [x] **Client Performance Tracking**: React bundle splitting is active on both axes — route-level `lazy()` for all six pages and the five global overlays (`src/App.tsx`), plus vendor chunking in `vite.config.ts` (`vendor-react` / `vendor-cdp` / `vendor-web3` / `vendor-ui` / `vendor-tanstack`), so a cold visit downloads the shell plus the landing tab only. The build also emits precompressed `.gz` (level 9) and `.br` (quality 11) siblings for every text asset, `nginx.conf` serves them with `gzip_static`, React Query no longer refetches every active query on window focus, and the 7.8 MB match-detail background PNG became a 111 KB WebP (`public/match_details_bg.webp`). **The compression win does not reach production until an operator applies the directives to the hand-maintained live vhost — see the REQUIRED manual step in `DEPLOYMENT.md`.**
- [ ] **Analytics Implementation**: Integrate PostHog or Mixpanel to track critical funnels (`Open Drawer` -> `Input Stake` -> `Sign Bet`).
- [ ] **Error Monitoring**: Install Sentry to catch unhandled Promise rejections and React render boundary errors natively.

---

## 🧹 Phase 8: Engineering Hygiene

- [x] **Type safety**: `strictNullChecks: true` in `tsconfig.json` and `tsconfig.app.json`, with a real `bun run typecheck` script (`tsc --noEmit` over both the app and node projects).
- [x] **Routing**: Real URL routing via TanStack Router (`src/App.tsx`) — `/` redirects to `/feed`, then `/feed`, `/match`, `/trade`, `/buzz`, `/profile` and `/playground`, each deep-linkable, with `src/pages/NotFound.tsx` as the 404. Replaces the previous in-memory tab index (the store's `activeTab` is still kept in sync for `BottomNav`).
- [x] **Social preview & install metadata**: `og:*` / `twitter:*` meta with a 1200×630 `public/og-image.png`, and a filled-out `public/site.webmanifest` (`start_url` `/feed`, scope, maskable icon, portrait orientation).
- [x] **Dependency prune**: Removed 7 unreferenced shadcn scaffold files (`ui/chart`, `ui/carousel`, `ui/command`, `ui/calendar`, `ui/form`, `ui/resizable`, `ui/sonner`) and the 9 dependencies for which they were the sole importer, plus `@coinbase/onchainkit` (zero imports) and `@coinbase/cdp-sdk` (a server-side SDK that never belonged in a browser bundle).
- [x] **Dead config**: The mock-backend build flag is gone from `Dockerfile` and `.github/workflows/deploy.yml` — it was declared in both but referenced nowhere in `src/`. `.env.example` now matches the three variables the code actually reads. `.vercel/` is untracked and ignored now that the app ships to EC2.
- [x] **Docs accuracy**: `README.md`, `INFO.md`, `DESIGN.md`, `INTERACT_SPEC.md`, `API_SPEC.md`, `DEPLOYMENT.md` and this file corrected against the code — no more mock-backend references, phantom `/matches/:id/overview` and `POST /profile/follow` endpoints, wrong text hexes, or Space-Grotesk-as-primary. `API_SPEC.md` now carries an endpoint inventory generated from `src/lib/api.ts`, `src/lib/auth.ts` and `src/services/riskEngine.ts`.
- [x] **Copy fix**: "GoldFi" → "GoalFi" in `ComingSoonModal.tsx`.
- [x] **State subscriptions**: `useAppStore` consumers converted from whole-store subscriptions to per-field selectors (`useShallow` where several fields are needed), and the app's several independent 1 Hz timers collapsed onto one shared tick (`useNowTick` / `useNowDerived`).
- [ ] **Version-control the live vhost**: `nginx.conf` in this repo is only used by the Docker image; the file that actually serves `app.goalfi.io` is hand-edited on the EC2 box. Until that is fixed, every Nginx change needs a manual mirror step.

---

## Deliberately out of scope

Not bugs. Do not "fix", delete, or tick these without an explicit product decision:

- **Mainnet migration** — the app is Base Sepolia only, on purpose.
- **Playground / TestDashboard removal** — still the fastest way to exercise a raw endpoint, and now deep-linkable at `/playground`.
- **Legal / consent surface** (T&Cs, geo-gating, responsible-gambling copy).
- **Sentry / analytics** — tracked in Phase 7 above, not started.
- **End-to-end tests** — 265 Vitest unit tests pass; no Playwright/Cypress layer.
- **List virtualization** — the feed and match lists render eagerly.
- **Fake doors that are still on the roadmap**: Outrights, Quest Rewards, Correct Score, Match→Rate. These render "Coming Soon" by design; the features are planned.
- **Cash Out / Instant Exit UI** — `GET /vault/instant-exit-quote` exists but the surface is not finished.
- **Telegram Mini App integration** — Phases 2 and 6 above carry the remaining TMA items.
