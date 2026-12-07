# GoalFi API Specification V2.0 (Hybrid Oracle Strategy)

Base path: `/api/v1`

---

## How to Read This Document

Each endpoint includes:
- **Called from** — which page/component triggers this request and when
- **Displayed as** — how each field is rendered in the UI
- A JSON schema for the response

---

## Odds Representation — read before consuming any odds field

**Every odds value in this API is an integer scaled x1000.** `2.78` is sent as `2780`.
It is never a decimal. This is the same representation `placeBet.odds` takes on-chain
(`uint256`, decimal odds x1000), and it applies to every endpoint below — matches,
markets, feed picks, smart parlays, bet quotes and bet history alike.

| Step | Rule |
|---|---|
| Display | `odds / 1000`, formatted to 2dp. Quoted values are always multiples of 10. |
| Payout | BigInt only: `(stakeBaseUnits * BigInt(odds)) / 1000n`. Mirrors the contract expression. |
| Parlay | **The server computes it** (`POST /parlay/quote`, Parlay spec V3.2 §2.4): the quoted legs multiplied and truncated once, times `parlayOddsFactor`, at 3 dp (`2780 × 2140 × 1970 → 11710`). The frontend shows the quote's `combinedOddsScaled`, `displayOdds` and `estimatedPayout` and does **not** multiply or cap anything itself. The product of the legs survives only as a fallback when the engine has no quote endpoint (404). |
| Signing | Pass the integer to `/sign-bet` **unmodified**. Never rescale it. |

**Why:** the price is quantized once, at the end of the pricing chain, and that integer
is the binding quote — what the user sees is what settles. Previously the UI rendered
`toFixed(2)` of a full-precision float while the payout used the unrounded value, so
"$100 at 2.78" showed a Potential of $278.10 and no user could reconcile it.

**Truncate, never round to nearest** — the platform must never quote or pay above the
computed price. This is a deliberate pricing decision (~0.25% extra hold on singles,
~0.8% on 3-leg parlays), not an implementation accident.

**Money follows the same rule.** Stakes and payouts are USDC base units (6 decimals) in
integer form throughout the frontend; a stake is parsed from the user's raw input string,
never via `parseFloat`. Displayed payouts are **truncated** to 2dp, so the figure on
screen is never more than the vault pays.

Frontend implementation: `src/lib/odds.ts`. Backend counterpart:
`matches-api/src/pricing-engine/math/odds-quantize.ts`.

---

## Data Architecture & Oracle Strategy

**Core Principle:** *Off-chain Compute, On-chain Verify. No Oracles for pre-match data display.*

1. **Frontend Display & Pre-Match Data (Web2):** Frontend match data, stats, and odds are fetched via standard Web2 architecture directly listening to API-Football and The-Odds-API for maximum speed and zero gas costs.
2. **Oracle Usage (Web3):** Oracles are strictly limited to on-chain financial logic in 3 scenarios:
   - **Match Settlement:** Chainlink Functions + Dual-Source Verification (API-Football & The-Odds-API).
   - **Topic Prediction (Buzz):** UMA (Optimistic Oracle).
   - **System Assets (Vault):** Chainlink Price Feeds.
3. **Pre-Match Only:** Betting is restricted to pre-match predictions. No in-play betting.

---

## App Navigation Overview

The app has 5 main tabs reachable from the bottom nav. Routing is real URLs (TanStack Router,
`src/App.tsx`), so every one is deep-linkable; `/` redirects to `/feed`.

| Tab | Page | Route |
|-----|------|-------|
| Feed | Social/news feed | `/feed` |
| Match | Match list + detail drill-down | `/match` |
| Trade | Betting hall (Singles / Parlay / Outrights) | `/trade` |
| Buzz | Social prediction markets | `/buzz` |
| Profile | User wallet, bets, quests | `/profile` |

Plus `/playground` (dev-only raw endpoint dashboard) and a catch-all 404 rendered by
`src/pages/NotFound.tsx`.

Additionally there is a **global Bet Drawer** (slides up from the bottom) that appears on any page when the user taps an odds button — it calls `POST /bet/quote` on confirm.

---

## Endpoint Inventory (generated from source)

Enumerated from every exported request function in `src/lib/api.ts`, `src/lib/auth.ts` and
`src/services/riskEngine.ts`. **This table is the authoritative list** — if a path is not here,
the app does not call it. Two separate backends are involved and they have overlapping path
names (`/profile/bets` exists on both, with different shapes), so always check the base.

### Backend A — matches / profile / bet API

Base: `${VITE_API_ORIGIN}/api/v1`, default `/matches/api/v1` (Nginx proxies it to
`dev.goalfi.io`). Bearer access token attached automatically; a 401 triggers one
`/auth/refresh` retry. `GET` retries 502/503/504 up to 3 times with backoff.

| Method | Path | Function |
|---|---|---|
| POST | `/auth/web3/nonce` | `requestNonce` (`auth.ts`) |
| POST | `/auth/web3/login` | `loginWeb3` (`auth.ts`) |
| POST | `/auth/refresh` | `refreshAccessToken` (`auth.ts`) |
| POST | `/auth/logout` | `logoutServer` (`auth.ts`) |
| GET | `/auth/me` | `getMe` (`auth.ts`) |
| GET | `/feed` | `getFeedData` |
| GET | `/feed/news` | `getFeedNews` |
| GET | `/feed/highlights` | `getFeedHighlights` |
| GET | `/feed/transfers` | `getFeedTransfers` |
| GET | `/competitions` | `getCompetitions` |
| GET | `/matches?date=&timezone=[&isLive=true][&isFavorited=true][&isHot=true][&leagues=a,b]` | `getMatchesData` |
| GET | `/matches/marquee?timezone=&limit=` | `getMatchesMarquee` |
| GET | `/matches/:matchId?timezone=` | `getMatchData` |
| GET | `/matches/:matchId/timeline` | `getMatchTimeline` |
| GET | `/matches/:matchId/ai-recommend` | `getMatchAIRecommend` |
| GET | `/matches/:matchId/poll` | `getMatchPoll` |
| POST | `/matches/:matchId/poll/vote` | `postMatchPollVote` |
| DELETE | `/matches/:matchId/poll/vote` | `deleteMatchPollVote` |
| POST | `/matches/:matchId/predict` | `postMatchPrediction` — **Playground dev page only** |
| GET | `/matches/:matchId/lineup` | `getMatchLineup` |
| GET | `/matches/:matchId/five-d-preview[?patchStatus=]` | `getMatchFiveDPreview` |
| GET | `/matches/:matchId/form` | `getMatchForm` |
| GET | `/matches/:matchId/h2h` | `getMatchH2h` |
| GET | `/matches/:matchId/standings` | `getMatchStandings` |
| GET | `/matches/:matchId/info` | `getMatchInfo` |
| GET | `/matches/:matchId/stats` | `getMatchStats` |
| GET | `/matches/:matchId/next-match` | `getMatchNextMatch` |
| GET | `/matches/:matchId/briefing` | `getMatchBriefing` |
| GET | `/matches/:matchId/ratings` | `getMatchRatings` |
| GET | `/matches/:matchId/momentum` | `getMatchMomentum` |
| GET | `/matches/:matchId/highlight` | `getMatchHighlight` |
| GET | `/matches/:matchId/rate/comments` | `getMatchRateComments` |
| GET | `/buzz/topics` | `getBuzzTopics` |
| GET | `/picks/smart?limit=` | `getSmartPicks` |
| GET | `/picks/handicap?limit=` | *withdrawn — always empty; no client function* |
| GET | `/picks/ou?limit=` | `getSmartOverUnderPicks` |
| GET | `/parlay/smart?legs=` | `getSmartParlay` |
| GET | `/trade/smart-parlays` | `getSmartParlays` |
| GET | `/trade/outrights` | `getOutrightMarkets` |
| GET | `/trade/parlay/default-legs` | `getDefaultParlayLegs` |
| GET | `/profile/overview` | `getProfileOverview` |
| GET | `/profile/bets` | `getProfileBets` — legacy shape, decimal odds + float USDC, converted on read |
| GET | `/profile/quests` | `getProfileQuests` |
| GET | `/profile/follows` | `getProfileFollows` |
| PATCH | `/profile` | `patchProfile` |
| GET | `/profile/favorites` | `getFavorites` |
| PUT / DELETE | `/profile/favorites/teams/:teamId` | `putFavoriteTeam` / `deleteFavoriteTeam` |
| PUT / DELETE | `/profile/favorites/matches/:matchId` | `putFavoriteMatch` / `deleteFavoriteMatch` |
| PUT / DELETE | `/profile/favorites/leagues/:leagueId` | `putFavoriteLeague` / `deleteFavoriteLeague` |
| POST | `/bet/quote` | `postBetQuote` |
| GET | `/vault/instant-exit-quote?shares=&slippageToleranceBps=[&walletAddress=]` | `getInstantExitQuote` |
| POST | `/oracle/settle` | `postOracleSettle` — server-to-server, never called by the app |

There is **no** `GET /matches/:matchId/overview` and **no** `POST /profile/follow`. The Overview
tab composes the granular `/matches/:matchId/*` resources above; follows are the
`/profile/favorites/*` pairs (KOL and topic follows are client-only, with no endpoint).

### Backend B — risk engine

Base: `${VITE_RISK_ENGINE_BASE}`, default `https://dev.goalfi.io/vault/v6/risk-engine`. No
bearer token; failures raise `RiskEngineHttpError` carrying the HTTP status so callers can treat
404 as "empty" rather than an error.

| Method | Path | Function |
|---|---|---|
| POST | `/sign-bet` | `signBet` (re-exported from `api.ts` as `postRiskEngineSign`). Parlays: 409 `ODDS_CHANGED` / `PAYOUT_CAPPED` with `latest` (the server quote) — the player confirms and the order is resent, with `acceptCappedPayout: true` for the cap. Not signed on a 409 |
| POST | `/relayed-bet` | `postRelayedBet` |
| GET | `/profile/overview?wallet=` | `getProfileWallet` — renamed from `/profile/wallet/:wallet` (deprecated) |
| GET | `/profile/bets?wallet=` | `getProfileBets` |
| GET | `/parlay/config` | `getParlayConfig` — leg counts, allowed markets, slippage, quote and signature TTL, kickoff lock, stake range, current payout cap. Applied app-wide by `useParlayConfig` |
| POST | `/parlay/quote` | `postParlayQuote` — the authoritative price: odds, payout, cap, max effective stake. 400 carries a V3.2 §2.6 `code`; 409 `ODDS_CHANGED` carries `latest` |
| GET | `/profile/transactions?wallet=[&limit=&before=&types=]` | `getProfileTransactions` |
| POST | `/faucet/goal` | `claimGoalFaucet` — testnet $GOAL, 1000 per wallet, 24h cooldown |
| POST | `/vault/instant-withdraw-lp` | `instantWithdrawLP` |
| POST | `/vault/delayed-withdraw-lp` | `delayedWithdrawLP` |
| POST | `/vault/cancel-delayed-withdraw` | `cancelDelayedWithdrawLP` |
| POST | `/vault/claim-delayed-withdraw` | `claimDelayedWithdraw` |
| GET | `/esgoal/allocation?epoch=&wallet=` | `fetchEsGoalAllocation` — 404 means "no allocation"; the query route 400s on a non-integer epoch |
| GET | `/esgoal/position?wallet=` | `getEsGoalPosition` |
| GET | `/profile/bets/claimable-winnings?wallet=` | Not called by the frontend — winnings are paid out automatically, so there is no claim step or balance read (`getClaimableWinnings` removed 2026-10-09) |

### Not HTTP

Portfolio value is **polled**, not streamed: `usePortfolioSocket` runs a 15-second
`setInterval` over the endpoints above. There is no `wss://` connection anywhere in `src/`.

---


## Feed

### GET /feed

**Called from:** `Feed` page (`src/pages/Feed.tsx`) — on page mount.

**Displayed as:**

The response populates a vertical scroll list of cards. Two main areas:

**1. Whale Alert Bar (top of page)**
- `whaleAlerts[]` → scrolling marquee text at the top of the feed in red. Each string in the array is joined with " · " separators.
- Example render: `🐳  0xWhale bet 50K on Arsenal Correct Score 3:0 · 0xShark bet 20K on Real Madrid Win`

**2. Feed Cards (scrollable list)**

Each item in `items[]` renders as a different card component based on `type`:

| `type` value | Card component | Key fields rendered |
|---|---|---|
| `flash` | Breaking news card | `headline` (bold title), `timestamp` (top-right), `matchLabel` + `matchId` (link to match detail) |
| `highlight` | Video highlight card | `caption` (description text below thumbnail) |
| `transfer` | Transfer rumour card | `playerName` + `fee` (large bold text), `fromClub` → `toClub` (arrow), `credibility` (progress bar 0–100) |
| `ai-confidence` | AI · 1x2 smart pick | `aiTeam` (team name), `selectionLabel` (market), `aiOdds` (price), `conviction` + `strengthScore` + `ratingGap` (the rating read), `note` (server-formatted line, printed verbatim) |
| `ai-ou` | Over/Under card | `matchLabel`, the Over/Under line, `aiConfidence`, `aiOdds`, `insight` |
| `ai-combo` | Smart parlay card | `parlayLegs[]` (list of `{ match, pick }`), `parlayMultiplier` (shown as "x12.4") |

**Filtered out before paint** — `Feed.tsx` checks `ALLOWED_FEED_TYPES` and its render `switch`
falls through to `null`, so these are parsed and then discarded. They remain in the
`FeedItem["type"]` union but no card ships for them:

| `type` value | Why it is dropped |
|---|---|
| `ai-heatmap` | Superseded by `ai-ou` |
| `ai-sniper` | Correct Score is a roadmap fake door, not a live market |
| `ai-buzz` | Buzz moved to its own page, fed by `GET /buzz/topics` |
| `ai-glory` | No leaderboard card ships |

`ai-kickoff` (AI · Handicap) is gone from the union entirely: `/picks/handicap` is
withdrawn and always serves an empty list, so the card had no data source. The
*market* is untouched — `HANDICAP` prices still arrive on `/matches` and the Trade
page's Handicap tab still renders them.

> **Ordering:** the client does not honour wire order. It caps each type at 5 and interleaves
> 3 content cards (`flash`/`highlight`/`transfer`, round-robin) to 1 AI pick
> (`ai-confidence`/`ai-ou`/`ai-combo`, round-robin). Return the most relevant items
> *per type*; see "Feed Ordering" in `FEED_API_SPEC.md`. The old "top 3 slots must be `ai-buzz`"
> rule is obsolete.

**Response**
```json
{
  "items": [
    {
      "id": "string",
      "type": "flash | highlight | transfer | ai-confidence | ai-kickoff | ai-ou | ai-combo | ai-heatmap | ai-sniper | ai-buzz | ai-glory",
      "headline?": "string",
      "timestamp?": "string",
      "caption?": "string",
      "playerName?": "string",
      "fromClub?": "string",
      "toClub?": "string",
      "fee?": "string",
      "credibility?": "number (0-100)",
      "matchId?": "string",
      "matchLabel?": "string",
      "aiConfidence?": "number (0-100)",
      "aiTeam?": "string",
      "aiOdds?": "number",
      "aiMarketLabel?": "string",
      "aiWarning?": "string",
      "handicapDisplay?": "string",
      "heatValue?": "number",
      "targetScore?": "string",
      "parlayLegs?": "[{ match: string, pick: string }]",
      "parlayMultiplier?": "number",
      "buzzQuestion?": "string",
      "gloryTitle?": "string"
    }
  ],
  "matchAlerts": ["string"],
  "recommendations": [
    {
      "matchId": "string",
      "homeTeam": "string",
      "awayTeam": "string",
      "homeLogo": "string",
      "awayLogo": "string",
      "league": "string",
      "leagueBadge": "string",
      "kickoff": "string",
      "kickoffUtc": "number (Unix seconds UTC)",
      "homeScores": { "corePower": "number", "defensive": "number", "environmental": "number", "mental": "number", "marketOdds": "number", "total": "number" },
      "awayScores": { "corePower": "number", "defensive": "number", "environmental": "number", "mental": "number", "marketOdds": "number", "total": "number" },
      "scoreDiff": "number",
      "drawProbability": "number",
      "aiHomeWinRate": "number",
      "aiAwayWinRate": "number",
      "aiDrawWinRate": "number",
      "selection": "home | away | draw",
      "selectionLabel": "string",
      "marketLabel": "string",
      "valueCoefficient": "number",
      "tier": "SS | S",
      "marketHeat": "number",
      "rankScore": "number",
      "aiConfidence": "number",
      "aiBriefing": "string",
      "anomalyFactors": ["string"],
      "homeOdds": "number",
      "drawOdds": "number",
      "awayOdds": "number",
      "odds": "number"
    }
  ]
}
```

---

## Matches

### GET /matches

**Called from:** `Match` page (`src/pages/Match.tsx`) — on page mount and when the user changes the date in the date scroller. Also loaded into global store (`useAppStore`) so `Trade` page can reference match data without refetching.

**Tab filters are server-side** (`src/hooks/useHydrateStore.ts`): LIVE sends
`isLive=true`, FAVORITES sends `isFavorited=true` (skipped entirely when logged
out — the flag needs a Bearer token), HOT ODDS sends `isHot=true`. The heat
signal — 24h odds movement, vote counts, league weighting — exists only on the
backend, so the tab never filters a full fetch client-side.

**Displayed as:**

Each match in `matches[]` renders as a `MatchListItem` row in the scrollable list:

| Field | Where displayed |
|---|---|
| `homeTeam` / `awayTeam` | Team names in the match row |
| `homelogo` / `awayLogo` | Emoji/icon left of each team name |
| `league` / `leagueBadge` | Small badge + text below team names |
| `kickoff` | Left column — shown as time (e.g. "20:45") when match is not live |
| `isLive` | If true: replaces kickoff with a pulsing red "LIVE 67'" indicator |
| `minute` | Shown next to LIVE indicator |
| `homeScore` / `awayScore` | Score in center, only shown when `isLive: true`, flashes green on update |
| `odds.home` | Clickable blue odds pill on the right — tapping opens the Bet Drawer |
| `isFavorited` | Gold star icon shown above kickoff if user follows either team. Only ever true when the request carried a Bearer token, so the followed-teams section is empty when logged out |
| `isHot` | 🔥 HOT badge in the card header — market movement and/or votes, weighted by league |
| `isValue` | 💎 VALUE badge — the model rates the best 1X2 outcome materially above the price. **Expect false essentially always:** house prices are Pinnacle devigged plus our margin, so clearing that line needs the 5D model to beat Pinnacle by more than the margin. Kept a boolean for contract stability; 🔥 HOT carries the live signal. When both are true the card shows HOT. Both are false once betting is closed |
| `value` | Per-selection model metrics keyed like `markets` — fills the Confirm Bet tiles (see below) |
| `yellowCards.home` / `yellowCards.away` | Yellow card count pill shown when match is live (aggregated total of both sides) |
| `redCards.home` / `redCards.away` | Red card count pill shown when match is live (aggregated total of both sides) |

**When user taps a match row**, they navigate to the **Match Detail** view (same page, drill-down), which uses `matchId` to load sub-tab data.

**Match Detail Sub-tabs** (tabs: Analysis / Market / Overview / Lineup / Rate):

**Analysis tab** — uses match data already in store (no new API call):
| Field | Where displayed |
|---|---|
| `possession.home` / `possession.away` | Horizontal bar — e.g. "58% vs 42%". `possession` is `null` when the provider publishes no statistics for the fixture: render "—" and no bar, never 0% |
| `shots.home` / `shots.away` | Shot stats row (`null` = unknown, same as above) |
| `radarHome[]` / `radarAway[]` | 5-axis radar chart (Attack, Defense, Form, H2H, Value) |
| `specSheet[]` | Comparison table rows: `label`, `home`, `away`, `homeAdv` (green highlight on winning side) |

**Market tab** — uses match data already in store:
| Field | Where displayed |
|---|---|
| `markets.MATCH_ODDS_1X2` | 3-button 1X2 row, each tappable → opens Bet Drawer |
| `markets.HANDICAP[]` | Handicap block with selectable line buttons |
| `markets.OVER_UNDER[]` | Over/Under block with selectable line buttons |
| `correctScoreOdds[]` | Grid of score buttons (`score` as label, `odds` as value) |

Odds are keyed by the on-chain `MarketType` label under `markets`, so the key can be
passed straight through to `/sign-bet`. Every key is always present; a closed or
unpriced market is `null` (1X2) or `[]` (lined markets). The flat `odds` /
`handicapOdds` / `overUnderOdds` fields are **deprecated** — the frontend reads them
only where `markets` leaves a market empty, and they can be dropped without a coupled
frontend deploy. Raw enum indices (`"0"`, `"1"`, `"2"`) are accepted as keys too.

**Response**
```json
{
  "matches": [
    {
      "id": "string",
      "homeTeam": "string",
      "awayTeam": "string",
      "homelogo": "string",
      "awayLogo": "string",
      "league": "string",
      "leagueBadge": "string",
      "kickoff": "string (HH:mm)",
      "isLive": "boolean",
      "minute?": "number",
      "homeScore": "number",
      "awayScore": "number",
      "markets": {
        "MATCH_ODDS_1X2": { "home": "int x1000", "draw": "int x1000", "away": "int x1000" },
        "OVER_UNDER": [{ "line": "string", "over": "int x1000", "under": "int x1000" }],
        "HANDICAP": [{ "line": "string", "home": "int x1000", "away": "int x1000" }]
      },
      "odds": "deprecated — use markets.MATCH_ODDS_1X2",
      "handicapOdds": "deprecated — use markets.HANDICAP",
      "overUnderOdds": "deprecated — use markets.OVER_UNDER",
      "correctScoreOdds": [{ "score": "string", "odds": "int x1000" }],
      "isFavorited": "boolean",
      "isHot": "boolean",
      "isValue": "boolean",
      "value": {
        "MATCH_ODDS_1X2": { "home": "RatingOutcomeValue", "draw": "RatingOutcomeValue", "away": "RatingOutcomeValue" },
        "HANDICAP": { "line": "string (main line only)", "home": "OutcomeValue", "away": "OutcomeValue" },
        "OVER_UNDER": { "line": "string (2.5 only)", "over": "OutcomeValue", "under": "OutcomeValue" }
      },
      "yellowCards": { "home": "number", "away": "number" },
      "redCards": { "home": "number", "away": "number" },
      "possession": "{ home: number, away: number } | null",
      "shots": "{ home: number, away: number } | null",
      "shotsOnTarget": "{ home: number, away: number } | null",
      "radarHome": "number[] (5 values 0-100)",
      "radarAway": "number[] (5 values 0-100)",
      "specSheet": [
        { "label": "string", "home": "string", "away": "string", "homeAdv": "boolean" }
      ]
    }
  ]
}
```

---

#### `value` — legacy model metrics

**Product decision (2026-10-16):** Single and parlay order confirmation pages
omit Market Edge, Risk Level, and AI Confidence. These figures are not validated
calculations; AI Confidence has been assigned within ranges based on risk level.
Do not restore these tiles or derive substitute confidence figures from risk bands.
Confirmation shows the selection, odds, stake, potential payout, and settlement rule.
The field descriptions below document the legacy API shape, not a requirement to
display these metrics on confirmation.

`value` is keyed exactly like `markets`, so the same key reads the price and the
metrics: `value.MATCH_ODDS_1X2.away` for the selection the user picked.

Two derivations sit behind it. **1X2** is built from the 5D rating gap, because the
model's probability magnitude is not calibrated — it returns roughly the same number
on any selection, so "AI Confidence 35%" was a constant and "Market Edge" was a
function of the price alone:

| Field | Tile | Example |
|---|---|---|
| `edgePct` | Market Edge | signed, `±1..12`; `-6` → "-6%" |
| `riskLevel` | Risk Level | `'low' \| 'moderate' \| 'high'` |
| `confidencePct` | AI Confidence | `78` → "78%" |

Also present: `modelAgrees` (bool) and `conviction` (`'level' \| 'narrow' \| 'ahead' \|
'clear'`) — the same bands `/picks/smart` and `/ai-recommend` publish.

> The **signs are real** — positive when the model's rating backs the selection the
> user picked. The **magnitudes are indicative**, not measured. Do not display them on order confirmation or
> compute with them. There is no `pai` on 1X2, which is what stops a parlay from
> multiplying them into a precise-looking number.

**Handicap and over/under** still come off the probability ladder and keep the older
shape: `pai` (0–1), `winChancePct`, `valueCoefficient`, `tier` and `edgePct`.
`normalizeProbabilityOutcomeValue` flattens `winChancePct` into `confidencePct` so the
tile row reads one field either way, and only these carry `pai`.

Removed from 1X2: `pai`, `winChancePct`, `valueCoefficient`, `tier`.

Read via `resolveOutcomeValue` in `src/lib/matchValue.ts`, which decodes the
selection with the same `encodeBetMarket` that builds the `/sign-bet` payload —
the tiles and the signed ticket therefore always describe the same selection.

Values are **per selection**: backing an outcome the model dislikes correctly
shows a negative edge and high risk.

A market is `null` when betting is closed, the market is unpriced, or the fixture
has no 5D analysis. **Hide the tiles — never fall back to a default.** `HANDICAP`
and `OVER_UNDER` carry only the main line and the 2.5 line respectively, so a bet
on any other line has no metrics rather than the neighbouring line's.

Parlays have no `value` block. The Confirm Bet parlay tiles multiply the legs'
`pai` values (the same formula `/parlay/smart` publishes as
`estimatedHitProbability`) and are hidden unless every leg resolves.

### GET /matches/:matchId/timeline

**Called from:** Match detail **Overview tab** — fetched once on match detail open.

**Displayed as:** A vertical event timeline. Each event is a row with:
- `min` — minute label on the left (e.g. "67'")
- `icon` — emoji icon (⚽ goal, 🟨 yellow card, etc.)
- `text` — event description text
- `card` — card colour on `type: "card"` rows, `null` elsewhere. This is the only
  source of truth for the colour; `text` carries the team name, so inferring from
  it turned every booking in a "Lincoln Red Imps FC" match into a sending-off.

**Response**
```json
{
  "events": [
    {
      "id": "string",
      "min": "string",
      "icon": "string",
      "text": "string",
      "side": "home | away",
      "type": "goal | card | subst | var | other",
      "card": "yellow | red | second-yellow | null (null on non-card rows)"
    }
  ],
  "lastSyncedAt": "string | null (ISO)",
  "lastChangedAt": "string | null (ISO)"
}
```

---

### GET /matches/:matchId/ai-recommend

**Called from:** Match detail **Overview tab** — fetched once on match detail open. Provides the AI-powered recommendation for this specific match.

**Displayed as:** A gradient "AI recommends" button card below the prediction voting section:
| Field | Where displayed |
|---|---|
| `selectionLabel` | Bold text on the panel (e.g. "Chelsea Win"). Null → no panel at all |
| `conviction` | Badge beside "AI recommends": `level` / `narrow` / `ahead` / `clear` |
| `rationale` | One-line justification under the selection, clamped to two lines |
| `odds` | Green price on the right, scaled x1000 |
| `bettingClosed` | Whether the price is bookable |

The panel uses a gradient style (cyan → yellow) with a ✦ icon and "AI recommends" label.

`conviction` replaced `mode`, which could only ever read `predicted` once the value read
was withdrawn. Unlike `/picks/smart`, this surface publishes on level fixtures too, so
`level` really does occur — it says the model sees no separation between the sides.

**Three states, and they must look different** (`AIRecommendPanel`):

| `bettingClosed` | `odds` | Render |
|---|---|---|
| `false` | present | Bookable — the whole panel is the CTA, "Bet →" |
| `false` | `null` | Betting is open but this market has no live quote. Selection and rationale still render; **hide the price and the Bet button.** Never borrow a price from another surface — it is not the price this pick was made against |
| `true` | present | Indicative 5D snapshot, not bookable: greyed, labelled "Closed" |

**Response**
```json
{
  "matchId": "string",
  "selectionLabel": "string | null",
  "rationale": "string | null",
  "conviction": "level | narrow | ahead | clear | null",
  "odds": "number | null (scaled x1000)",
  "bettingClosed": "boolean"
}
```

---

### Match detail Overview tab — granular endpoints (there is no `/overview`)

**There is no `GET /matches/:matchId/overview`.** The Overview tab
(`src/components/match/MatchOverview.tsx`) issues one independent React Query per section, so a
fixture can have form data without weather, or live stats without a briefing. A missing or 404
resource hides only its own section — it is **never** treated as failure of the whole tab.

| Endpoint | Overview section | `src/lib/api.ts` |
|---|---|---|
| `GET /matches/:matchId/poll` | "Who will win?" vote / results | `getMatchPoll` |
| `POST /matches/:matchId/poll/vote` | cast vote (`{ option: "home"｜"draw"｜"away" }`) | `postMatchPollVote` |
| `DELETE /matches/:matchId/poll/vote` | retract vote | `deleteMatchPollVote` |
| `GET /matches/:matchId/ai-recommend` | AI recommends (one-tap bet) | `getMatchAIRecommend` |
| `GET /matches/:matchId/briefing` | AI GoalFi Official post | `getMatchBriefing` |
| `GET /matches/:matchId/info` | Stadium & Match Info (venue, referee, weather) | `getMatchInfo` |
| `GET /matches/:matchId/form` | Form — last 5, both teams | `getMatchForm` |
| `GET /matches/:matchId/h2h` | Head to Head | `getMatchH2h` |
| `GET /matches/:matchId/standings` | Standings | `getMatchStandings` |
| `GET /matches/:matchId/stats` | Top Stats comparison (live / postmatch) | `getMatchStats` |
| `GET /matches/:matchId/momentum` | Momentum chart (live / postmatch) | `getMatchMomentum` |
| `GET /matches/:matchId/timeline` | Events list | `getMatchTimeline` |
| `GET /matches/:matchId/ratings` | Player Ratings (postmatch) | `getMatchRatings` |
| `GET /matches/:matchId/next-match` | Next Match | `getMatchNextMatch` |
| `GET /matches/:matchId/highlight` | Highlights (postmatch) | `getMatchHighlight` |

Section order by phase:

- **Prematch:** Who will win? (poll + AI recommends) · AI GoalFi Official · Stadium & Match Info · Form · Head to Head · Standings
- **Live:** Match Data (Momentum + Top Stats) · Events · Stadium · Form · Head to Head · Standings · Who will win? (results)
- **Postmatch:** Highlights · Player Ratings · Match Data · Events · Stadium · Next Match · Form · Head to Head · Standings · Who will win? (results)

Every response echoes `matchId` at the top level. Most then wrap their payload in one named key
that is `null` until the data exists — `{ h2h }`, `{ stats, lastSyncedAt }`, `{ momentum }`,
`{ ratings }`, `{ highlight }`. `null` means "not produced yet", not "no data", and the section
stays hidden. Three are split per side instead: `form` and `standings` and `next-match` return
`{ home, away }`. `info` returns `{ stadium, referee, weather }` (referee and weather nullable),
and `briefing` is flat with its own `status: "ready" | "pending" | "unavailable"`. The exact
field lists are the `Match*Response` interfaces in `src/lib/api.ts` (search
`── Match Overview ──`).

---


### POST /matches/:matchId/predict

**Called from:** Match detail **Analysis tab** — when user taps one of the 3 vote buttons (Home / Draw / Away).

**Request body:**
```json
{ "selection": "home | draw | away" }
```

**Displayed as:** After voting, the 3 vote buttons are replaced by a percentage bar showing community split:
- `homePct` / `drawPct` / `awayPct` — widths of 3 colored segments in a bar
- `totalVotes` — shown as small text below (e.g. "1,243 votes")

Voting also immediately opens the Bet Drawer for the selected outcome.

**Response**
```json
{
  "homePct": "number (0-100)",
  "drawPct": "number (0-100)",
  "awayPct": "number (0-100)",
  "totalVotes": "number"
}
```

---

### GET /matches/:matchId/lineup

**Called from:** Match detail **Lineup tab** — fetched on tab open and re-polled every 10 seconds.

**Displayed as:** Two columns (home vs away), each listing player rows:
- `status` — shown as a badge at top: "✅ Confirmed" or "🔄 Probable"
- `homeLineup[]` / `awayLineup[]` — each player row shows `number` (jersey number), `name`, `position`

**Response**
```json
{
  "status": "confirmed | probable",
  "homeLineup": [
    { "id": "string", "name": "string", "number": "number", "position": "string" }
  ],
  "awayLineup": [
    { "id": "string", "name": "string", "number": "number", "position": "string" }
  ]
}
```

---

### GET /matches/:matchId/rate/comments

**Called from:** Match detail **Rate tab** — fetched once on match detail open.

**Displayed as:** A scrollable list of comment cards. Each card shows:
- `user` — username (bold)
- `text` — comment body
- `likes` — like count with a 👍 icon

**Response**
```json
{
  "comments": [
    { "user": "string", "text": "string", "likes": "number" }
  ]
}
```

---

## Buzz

### GET /buzz/topics

**Called from:** Two places:
1. `Trade` page (`src/pages/Trade.tsx`) — **Buzz segment** tab, fetched on page mount.
2. `Buzz` page (`src/pages/Buzz.tsx`) — standalone buzz page, fetched on mount.

**Displayed as:** A list of prediction market topic cards. Each card shows:

| Field | Where displayed |
|---|---|
| `kolAvatar` | Avatar image/icon top-left of card |
| `kolName` | KOL username next to avatar |
| `question` | Large bold question text (the main market statement) |
| `yesPrice` / `noPrice` | Two tappable buttons: "YES x.xx" and "NO x.xx" (prices shown as odds) |
| `participants` | "👥 1,240" participant count |
| `endsIn` | Countdown text e.g. "Ends in 2d 14h" |
| `pool` | Total pool value e.g. "Pool: $12,400" |
| `commentCount` | Comment icon with count |
| `comments[]` | Preview of 1-2 comments shown below the main card |

**Response**
```json
{
  "topics": [
    {
      "id": "string",
      "kolName": "string",
      "kolAvatar": "string",
      "question": "string",
      "yesPrice": "number (0-1)",
      "noPrice": "number (0-1)",
      "comments": [{ "user": "string", "text": "string" }],
      "commentCount": "number",
      "participants": "number",
      "endsIn": "string",
      "pool": "number"
    }
  ]
}
```

---

## Trade

### GET /trade/smart-parlays

**Called from:** `Trade` page — **Parlay segment** tab, fetched on page mount.

**Displayed as:** A list of AI-suggested parlay cards in the Parlay tab. Each card shows:
- `title` — card headline (e.g. "AI Combo #3 — High Value")
- `legs[]` — each leg rendered as a row: `match` (match label) + `pick` (selection, e.g. "Home Win")
- `multiplier` — shown as a large badge "x12.4" on the right, tapping the card pre-loads all legs into the user's parlay cart

**Response**
```json
{
  "picks": [
    {
      "id": "string",
      "title": "string",
      "legs": [{ "match": "string", "pick": "string" }],
      "multiplier": "number"
    }
  ]
}
```

---

### GET /trade/outrights

**Called from:** `Trade` page — **Outrights segment** tab, fetched on page mount.

**Displayed as:** A list of outright/futures market cards. Each card shows:
- `title` — market title (e.g. "EPL Winner 2024/25")
- `pool` — pool size shown as a badge (e.g. "$240K pool")
- Tapping the card opens the Bet Drawer

**Response**
```json
{
  "markets": [
    { "id": "string", "title": "string", "pool": "string" }
  ]
}
```

---

### GET /trade/parlay/default-legs

**Called from:** `Trade` page — when the user's parlay cart is empty (new user), fetched to pre-populate suggested legs.

**Displayed as:** Pre-populated rows in the Parlay cart builder at the bottom of the Parlay tab. Each leg row shows:
- `matchLabel` — match name
- `selection` — chosen market + pick (e.g. "Home Win")
- `odds` — odds value shown on the right

The combined multiplier is computed client-side from the **quoted** leg integers and
truncated once — `combineScaledOdds` in `src/lib/odds.ts`, mirroring the backend's
`combineScaledOdds`. Both sides must produce the same number for a given cart.

**Response**
```json
{
  "legs": [
    {
      "id": "string",
      "matchId": "string",
      "matchLabel": "string",
      "selection": "string",
      "odds": "number"
    }
  ]
}
```

---

## Profile

### GET /profile/overview

**Called from:** `Profile` page (`src/pages/Profile.tsx`) — on page mount.

**Displayed as:**

**Career Header section (top of page):**
| Field | Where displayed |
|---|---|
| `profile.displayName` | Large name heading |
| `profile.walletAddress` | Truncated address in a copyable pill below name |
| `profile.badge` | Gold badge label (e.g. "🥉 Bronze Analyst") |
| `profile.progressToNextTierPct` | Thin progress bar + "X% to Silver" text below badge |

**Asset Dashboard section:**
| Field | Where displayed |
|---|---|
| `wallet.usdcAvailable` | Shown in the donut ring center as "Available" balance |
| `wallet.roiPct` | ROI percentage shown below the ring |

> Note: `usdcBalance` and `openBetsValue` are also streamed via WebSocket (see `usePortfolioSocket`) and displayed in the same ring. The REST response is the initial snapshot; the socket keeps it live.

**Social section:**
| Field | Where displayed |
|---|---|
| `social.followers` | "Followers" count |
| `social.following` | "Following" count |

**Response**
```json
{
  "profile": {
    "displayName": "string",
    "walletAddress": "string",
    "badge": "string",
    "rankLabel": "string",
    "progressToNextTierPct": "number"
  },
  "wallet": {
    "usdcAvailable": "number",
    "roiPct": "number"
  },
  "social": {
    "followers": "number",
    "following": "number"
  }
}
```

---

### GET /profile/bets

**Called from:** `Profile` page — on page mount.

**Displayed as:** A tabbed section with "Pending" and "Settled" tabs.

**Pending tab:**
| Field | Where displayed |
|---|---|
| `match` | Match label in each bet row |
| `selection` | Selected market + pick (e.g. "Home Win") |
| `stake` | Stake amount |
| `potentialPayout` | Payout if wins, shown in green |
| `statusLabel` | Status badge (e.g. "Pre-match", "Live", "Pending Settlement") |

**Settled tab:**
| Field | Where displayed |
|---|---|
| `match` | Match label |
| `pnlLabel` | P&L string (e.g. "+$24.50" or "-$10.00") |
| `outcome` | `"won"` → green row styling / `"lost"` → red row styling |

**Response**
```json
{
  "pending": [
    {
      "id": "string",
      "match": "string",
      "selection": "string",
      "stake": "string",
      "potentialPayout": "string",
      "statusLabel": "string"
    }
  ],
  "settled": [
    {
      "id": "string",
      "match": "string",
      "pnlLabel": "string",
      "outcome": "won | lost"
    }
  ]
}
```

---

### GET /profile/quests

**Called from:** `Profile` page — on page mount.

**Displayed as:** A horizontal scroll row of quest cards below the asset dashboard. Each card shows:
- `title` — quest name (e.g. "Place 3 bets this week")
- `progress` — progress label (e.g. "2/3")
- `fill` — progress bar fill percentage string (e.g. "66%"), drives the width of the green progress bar

**Response**
```json
{
  "quests": [
    { "id": "string", "title": "string", "progress": "string", "fill": "string" }
  ]
}
```

---

### GET /profile/follows

**Called from:** `Profile` page — used to initialize the user's followed teams and KOLs in the global store (`useAppStore`), which also controls Feed personalization.

**Displayed as:**
- `teams[]` — list of followed team names shown in a "Following" section. Also controls the gold ⭐ star shown on match rows in the Match list.
- `kols[]` — list of followed KOL usernames shown in the same section.

**Response**
```json
{
  "teams": ["string"],
  "kols": ["string"]
}
```

---

### PUT /profile/favorites/teams/{teamId}

**Called from:** `Match` page — when user taps the ⭐ star icon next to a team in match detail or match list to **add** that team to their favorites.

**Displayed as:** The star icon fills yellow (active state). The match also appears when the "Favorites" filter is selected on the match list.

**Response**
```json
{ "status": "ok" }
```

---

### DELETE /profile/favorites/teams/{teamId}

**Called from:** `Match` page — when user taps the filled ⭐ star icon to **remove** a team from their favorites.

**Displayed as:** The star icon returns to its unfilled (inactive) state.

**Response**
```json
{ "status": "ok" }
```

---

### PUT /profile/favorites/matches/{matchId}

**Called from:** `Match` page — when user taps the ⭐ star icon on a match card or match detail header to **add** the match to their favorites.

**Displayed as:** The `isFavorited` flag on the match becomes `true`. The match appears when the "Favorites" filter is selected.

**Response**
```json
{ "status": "ok" }
```

---

### DELETE /profile/favorites/matches/{matchId}

**Called from:** `Match` page — when user taps the filled ⭐ star icon to **remove** a match from their favorites.

**Displayed as:** The `isFavorited` flag on the match becomes `false`.

**Response**
```json
{ "status": "ok" }
```

---

## Betting Engine

### POST /bet/quote

**Called from:** **Global Bet Drawer** (slides up from bottom, available on any page) — when user taps "Confirm Bet" after entering a stake amount.

**Flow in UI:**
1. User taps any odds button anywhere in the app → Bet Drawer slides up, showing the match, selection, and odds.
2. User types a stake amount using the digital keyboard.
3. Potential payout = `stakeBaseUnits × odds / 1000` in BigInt, displayed truncated to
   2dp — the same integer expression the vault uses, so the drawer figure and the
   settled amount cannot diverge.
4. User taps "Confirm" → `POST /bet/quote` fires.
5. On success: frontend receives `eip712` payload → prompts user's wallet to sign → wallet calls `placeBet` on-chain.
6. `expiresAt` is shown as a countdown timer in the drawer while the user decides.

> **The Lock:** Quotes are only generated pre-match. If the kickoff time is reached (via API-Football timestamp), the request is rejected with an error and the drawer shows "Betting is now closed for this match."
> Odds are dynamically calculated using the Smart Anchoring engine (The-Odds-API benchmark + internal inventory K-value).

**Request**
```json
{
  "walletAddress": "0x...",
  "matchId": "string",
  "market": "string (e.g. 1X2, Handicap, Over/Under, Correct Score)",
  "selection": "string (e.g. Home, Draw, Away, Over 2.5)",
  "odds": "number",
  "stake": "number (USDT amount)",
  "chainId": "number (e.g. 84532)"
}
```

**Response**
```json
{
  "quoteId": "string",
  "matchId": "string",
  "market": "string",
  "selection": "string",
  "odds": "number",
  "stake": "number",
  "potentialPayout": "number",
  "expiresAt": "ISO 8601 datetime",
  "eip712": {
    "domain": {
      "name": "string",
      "version": "string",
      "chainId": "number",
      "verifyingContract": "0x..."
    },
    "types": {
      "BetQuote": [
        { "name": "string", "type": "string" }
      ]
    },
    "primaryType": "string",
    "message": {}
  },
  "engineSignature": "0x..."
}
```

---

## Vault

### GET /vault/instant-exit-quote

**Called from:** `Profile` page → Wallet / Withdraw section — when an LP taps "Instant Withdraw" and enters a share amount. Also available in the `Playground` dev page for testing.

**Displayed as:** A confirmation sheet before the user signs the withdrawal:
| Field | Where displayed |
|---|---|
| `navPerShare` | Current NAV price per share |
| `grossAssets` | Gross USDC value before penalty |
| `penaltyBps` | Penalty in basis points (e.g. "150 bps = 1.5%") |
| `penaltyAssets` | Penalty amount in USDC (shown in red) |
| `netAssets` | Net USDC the user receives (shown in green, large) |
| `expiresAt` | Quote expiry countdown |

On confirm → frontend calls `instantWithdraw` on-chain with `engineSignature`.

**Query params**
- `shares` (number) — amount of vault shares to exit
- `slippageToleranceBps` (number) — max acceptable slippage in basis points
- `walletAddress` (string, optional) — LP address

**Response**
```json
{
  "quoteId": "string",
  "shares": "number",
  "navPerShare": "number",
  "grossAssets": "number",
  "penaltyBps": "number",
  "penaltyAssets": "number",
  "netAssets": "number",
  "minAssetsOut": "number",
  "slippageToleranceBps": "number",
  "engineSignature": "0x...",
  "expiresAt": "ISO 8601 datetime"
}
```

---

## Oracle (Chainlink Functions + Dual-Source)

### POST /oracle/settle

**Called from:** **Backend only** — this is a server-to-server call, not triggered by the frontend. The backend polling service detects match status = "Finished" via API-Football and calls this endpoint to push the result on-chain.

**Effect on UI:** After this call succeeds and `resolveMatch` is executed on-chain:
- Pending bets in `Profile → Bets → Pending` tab move to `Settled` with `outcome: "won"` or `"lost"`
- `wallet.usdcAvailable` updates (winning payout credited)
- WebSocket portfolio stream sends updated balances

**Request**
```json
{
  "matchId": "string",
  "winningOutcome": "number (0 = draw, 1 = home, 2 = away)",
  "scoreline?": "string (e.g. 2-1)"
}
```

**Response**
```json
{
  "status": "submitted",
  "matchId": "string",
  "winningOutcome": "number",
  "scoreline?": "string",
  "txHash": "0x...",
  "oracleSignature": "0x...",
  "settledAt": "ISO 8601 datetime"
}
```

---

## On-Chain Smart Contract Functions (Reference)

These are called directly on the vault contract — **not** REST endpoints. Listed here so the backend understands what the frontend expects from the EIP-712 payloads above.

**deposit** — Standard ERC-4626 entry. Mints $gUSDT based on real-time NAV.
```
function deposit(uint256 assets, address receiver) external returns (uint256 shares)
```

**requestWithdrawal** — Places LP in the withdrawal queue pending match settlements.
```
function requestWithdrawal(uint256 shares) external
```

**instantWithdraw** — Bypasses queue, burns slippage penalty. Requires EIP-712 `engineSignature` from `/vault/instant-exit-quote`.
```
function instantWithdraw(uint256 shares, uint256 slippageTolerance, bytes calldata engineSignature) external
```

**resolveMatch** — Unlocks capital for winning tickets and processes queued withdrawals. Called by oracle backend after `/oracle/settle`.
```
function resolveMatch(uint256 matchId, uint8 winningOutcome, bytes calldata oracleSignature) external
```
