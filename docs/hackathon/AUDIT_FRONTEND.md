# Frontend audit (goalfi-frontend) - 2026-12-07

Audit only, no source changes. Screenshots: `docs/hackathon/screenshots/before/`. Scripts: `/private/tmp/claude-501/goalfi-audit/` (shoot.mjs, shoot2.mjs, report.json).
Chain (127.0.0.1:8899) was DOWN during the audit: every on-chain read failed with ERR_CONNECTION_REFUSED, so Vault tiles show "—" and the 39-state matrix was never rendered. Re-shoot after the validator is up.

## Routes (TanStack Router, src/App.tsx:114-153)
| Route | Component | Notes |
|---|---|---|
| `/` | redirect to `/feed` | |
| `/feed` | pages/Feed.tsx (876 loc) | News / highlights / transfers, live from dev.goalfi.io |
| `/match` | pages/Match.tsx (2830 loc) | Date strip + fixtures; match detail is an in-page overlay (tabs Overview/Lineup/Analysis/Market/Rate). NO URL change, no deep link |
| `/trade` | pages/Trade.tsx (896) | Singles / Parlay / Outrights |
| `/vault` | pages/Vault.tsx (245) | "House Pool": the hackathon surface |
| `/profile` | pages/Profile.tsx (294) | Connect-wallet gate when signed out |
| `*` | NotFound | logs `console.error` "User attempted to access non-existent route" |

Screenshots: `{feed,match,trade,vault,profile,notfound}-{mobile,desktop}.png` (viewport only, because `.app-shell` scrolls internally so Playwright fullPage = viewport; see index.css:139), `{vault,feed,trade}-tall-{mobile,desktop}.png` (full inner scroll), `match-detail-{mobile,desktop}.png`, `match-detail-tall-*.png`.

## Build / lint / test
- `bun install`: OK (slow, ~5 min cold).
- `tsc -p tsconfig.app.json --noEmit`: 0 errors.
- `bun run lint`: 26 problems = 5 errors, 21 warnings. Errors: BetConfirmationFlow.tsx:984 prefer-const; `{}` type in generated src/solana/client/instructions/{claim,faucet,settleParlay,voidMarket}.ts:23 (Codama output, should be eslint-ignored).
- `vitest run`: 120 files pass, 1100 tests pass, 1 skipped, 0 failures (17s).
- Dev server: Vite 5.4.19 on 127.0.0.1:8080, up in 2s. Not run: `bun run build`.
- Console per page: only error is ERR_CONNECTION_REFUSED to :8899 (6 requests on most pages, 18 on /vault because of 15s polling); /trade also 404s `/matches/api/v1/buzz/topics` and `/trade/outrights` (proxy to dev.goalfi.io). No uncaught page errors.

## Per-page findings
**Feed** (feed-mobile.png, feed-tall-mobile.png). Strongest page: real news, highlight, transfer cards, consistent card style, readable. But it is not the product: nothing says "House Pool / risk engine". First-5-seconds a judge sees a football news app. Desktop is the same 430px column centred on black (feed-desktop.png).
**Match** (match-mobile.png). Clean fixtures with live odds (Serie A etc.), countdowns, 1/X/2 buttons. Odds appear to come from the GoalFi API, not obviously from the on-chain price board. Bar clipping: date strip cut at left ("u" of Thu/Sat). Detail (match-detail-mobile.png): good hero, 5D radar, "Expected Strength Score" 68.2 vs 52.2; the "PRE-MATCH" score shows `— — —`. No link to the on-chain matrix/red line from the bet flow (Match.tsx has no RiskMatrixHeatmap use).
**Trade** (trade-mobile.png). Duplicates Match odds in a second layout; two bet entry points with different chrome. Outrights 404 on backend (console) - likely empty/error state, not captured. Desktop = stretched mobile.
**Vault** (vault-mobile.png, vault-tall-mobile.png, vault-desktop.png). Pure text-and-tiles. 8 tiles all "—" with chain down: no skeleton, no error banner, no "chain offline" state; indistinguishable from "zero". Even with data, the page has zero charts: the 39-state matrix is hidden behind a "show matrix" text link inside an exposed-market row, and the section reads "0 open markets on-chain / No open exposure yet" until a bet exists. The flagship feature is invisible on first load. "Data sources" panel is a 600px wall of provider names (marketing copy) pushing "On-chain" addresses to the bottom. Tiles are dense (11px labels, 10px sublabels; Vault.tsx:221-223); "Σ match MaxLoss" jargon wraps awkwardly. Header says "SOLANA LOCALNET" (fine for dev, wrong for a demo recording). "Re-probe" button and 4/4 endpoints live is a nice credibility signal.
**Profile** (profile-mobile.png). Signed-out: single card + huge empty gradient below (no activity, no faucet teaser). Copy "Connect Phantom or Solflare, or start instantly with a Demo Wallet" is good. Signed-in view not audited (needs chain + gas station at :8790).
**NotFound**: console.error on 404 is noise only.
**Mobile vs desktop**: desktop is literally the mobile app in a 430px column (`mx-auto max-w-[430px]`, App.tsx:128) with ~1000px of black either side (vault-desktop.png). No responsive layout, no side-by-side matrix + stake panel, no table views. For a judged hackathon on a laptop projector this wastes the screen.

## Mocked vs real
- REAL on-chain (Solana kit, Codama client in src/solana/client): vault state (sdk.ts:226 fetchVaultState), all markets (sdk.ts:284 fetchAllMarkets, getProgramAccounts with discriminator memcmp, polled every 15s in Vault.tsx:34), LP deposit/withdraw (LpPanel.tsx), place_bet/parlay ixs (sdk.ts:141,162), claim, faucet. Parlay quotes/config read the chain (solana/quotes.ts); the config has hard-coded values (legs [3,5], slippage 0.02, min stake 0.01, quotes.ts:55-67).
- REAL off-chain: fixtures, odds, news, AI briefing, 5D radar via dev.goalfi.io proxy (vite.config.ts:97-105). Needs internet.
- Demo wallet: devnet/localnet burner key in localStorage, funded by a gas-station at `http://localhost:8790` (wallet.ts:28,116) - another local dependency to start. RPC from `VITE_SOLANA_RPC_URL` or deployment.json (localnet 127.0.0.1:8899); WS port hard-replaced :8899 to :8900 (wallet.ts:26).
- Hard-coded copy presented as fact: DataSourcesPanel.tsx PROVIDERS list (8 providers, "~20 endpoints", "10 newsroom RSS"); Loss-waterfall 3% LP first-loss constant in Vault.tsx:98; "1% -> 4% -> 15%" fee text (Vault.tsx:80).
- Risk math mirror src/solana/risk.ts (stateIndex, winMask, applyToMatrix, redLine, exitFeeBps) duplicates the Rust program; `applyToMatrix`/`winMask` are exported "to preview a bet before signing" but are used NOWHERE in the UI (grep: only risk.ts). The what-if `preview` prop of RiskMatrixHeatmap is never passed.

## 39-state matrix today
`fetchAllMarkets` -> Market.matrix (bigint[39], house P&L per score state, USDC base units). Only rendered in Vault.tsx:212 inside `MarketRiskRow`, only after click, only for open markets with betCount>0 (Vault.tsx:44) and last 5 settled. Component: RiskMatrixHeatmap.tsx - plain divs, 6x6 grid + 3 tail cells, tiny text (9px label/10px value, :59-60), green/red alpha by |value|/max, outline for worst cell and final score. Quirks: axis hint "↓ Home goals · → Away goals" is a text line, not real axes; no legend, no colour-blind-safe encoding; cells ~50px wide on mobile; title tooltips only (no touch). Cells use `fmt()` k-abbreviation losing precision. No animation when a bet lands. Sandbox markets are filtered out (isSandboxMarket).

## Top 10 issues by demo impact
1. Matrix is hidden: the headline feature requires expanding a row that only exists after a bet; a fresh vault shows "No open exposure yet" (Vault.tsx:128). Need a hero matrix visible by default (seed demo market or show any open market).
2. No bet-time preview: applyToMatrix/winMask built but unused; the stake sheet never shows how the 39 cells, red line, or worst case change before signing. This is the demo's wow moment.
3. Desktop is a stretched 430px phone column (App.tsx:128; vault-desktop.png). Needs a two-pane layout (matrix left, stake/LP right) at >=1024px.
4. Chain-down / loading states absent: all tiles "—" with no skeleton, error or "connect localnet" message (vault-mobile.png); 18 failing requests spam console. Add offline banner + retry.
5. Vault page hierarchy: dense 11px/10px text, wall of provider marketing copy (DataSourcesPanel) before addresses; no chart (utilisation gauge, red-line meter, NAV history). Move Data sources to a collapsible/secondary tab.
6. Match detail has no URL / deep link (url stays /match); cannot link judges to a specific market or recording-friendly state.
7. Two competing betting UIs (Match and Trade) with different layouts, plus Outrights 404 (`/trade/outrights`, `/buzz/topics`). Pick one path for the demo.
8. Local-only dependencies: localnet RPC :8899/:8900, gas station :8790, dev.goalfi.io proxy; no preflight check or friendly failure; "SOLANA LOCALNET" badge on a demo recording.
9. Design-system drift: 943 inline `text-[#...]/bg-[#...]` hex classes vs CSS variables; Vault.tsx re-declares card style and tier colours (Vault.tsx:24-31). Matrix cell colours (#FF4444 vs #FF6B6B vs rgba red) inconsistent; red/green only.
10. Lint errors (5) and generated Codama files not ignored; 21 warnings; Profile signed-out screen mostly empty gradient; date strip clipped at left in Match.

## Design system / stack
- Vite 5.4 + React 18.3.1 + TypeScript, bun, TanStack Router + React Query 5, zustand store (useAppStore), Sentry, vitest + Testing Library, Playwright (@playwright/test 1.58; installed browsers are 1.58-era builds 1248/1255 only, chromium-1208 missing, so `playwright test` needs `npx playwright install`; I used chrome-headless-shell-1255 by executablePath).
- Solana: @solana/kit 8.6 + kit-plugin-{rpc,signer,wallet}, @solana-program/{system,token}, Codama client in src/solana/client; Wallet Standard + Demo Wallet.
- UI: Tailwind 3 (tailwind.config.ts, shadcn/ui Radix components in src/components/ui, ~45 primitives, `cva`, tailwind-merge, tailwindcss-animate, vaul drawers). Many screens bypass shadcn with hand-rolled divs.
- Icons: @phosphor-icons/react (primary; PageHeader, Vault) plus lucide-react 0.462 (shadcn).
- Charts: NO chart library (no recharts/d3); NavStepChart and the 5D radar and matrix are custom SVG/divs.
- Fonts (Google Fonts link in index.html:41): Oxanium (numerals/headings in new Solana UI, `font-oxanium`) and Space Grotesk (default sans). Tokens: HSL CSS vars in index.css (dark-only, color-scheme dark) + `goalfi.*` palette in tailwind config; DESIGN.md documents it.
- Palette: bg #060A14, card #0A121D/#12 1B28, primary neon green #00E676, cyan #00CFFF, lime #D4FF00, danger #FF4444, warning #FFB020/#DDAA33, text #F1F9FF, muted #9FBAD4, Solana purple #9945FF badge. Radius 8px base, 14px cards.
- Layout: `.app-shell` 100dvh inner scroller, max-w 430px, fixed BottomNav with raised centre "Trade" tab.
