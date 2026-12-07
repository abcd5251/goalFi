# Feed API — Field Reference

**Endpoint:** `GET /api/v1/feed`

---

## Response Shape

```json
{
  "items": [ ... ],
  "matchAlerts": [ "string", ... ],
  "recommendations": [ ... ]
}
```

---

## Top-Level Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `items` | `FeedItem[]` | yes | Ordered array of content cards |
| `matchAlerts` | `string[]` | yes | Scrolling marquee — joined with `" · "` separator |
| `recommendations` | `AIRecommendation[]` | yes | AI match picks with scores & odds |

---

## FeedItem — All Fields

```
All fields are shared across types. Fields are ignored if not relevant to the card's `type`.
```

| # | Field | Type | Required | Card Types | Description |
|---|---|---|---|---|---|
| 1 | `id` | `string` | **yes** | all | Unique card identifier |
| 2 | `type` | `enum` | **yes** | all | Discriminator — see valid values below |
| 3 | `headline` | `string?` | no | flash, highlight | Breaking news title / fallback caption |
| 4 | `timestamp` | `string?` | no | flash, highlight, transfer | Display timestamp (relative or absolute) |
| 5 | `thumbnail` | `string?` | no | flash, highlight | Image/video thumbnail URL |
| 6 | `caption` | `string?` | no | highlight | Video description text |
| 7 | `videoDuration` | `string?` | no | highlight | Duration badge e.g. `"9:42"` |
| 8 | `trendingNow` | `boolean?` | no | ai-buzz | Hero flag — top 3 slots |
| 9 | `subLabel` | `string?` | no | ai-buzz | Context label e.g. `"UCL Special · AI Predictor"` |
| 10 | `playerName` | `string?` | no | transfer | Player being transferred |
| 11 | `fromClub` | `string?` | no | transfer | Source club |
| 12 | `toClub` | `string?` | no | transfer | Destination club |
| 13 | `fee` | `string?` | no | transfer | Fee string e.g. `"€210M"` |
| 14 | `credibility` | `number (0-100)?` | no | transfer | Source credibility (progress bar) |
| 15 | `matchId` | `string?` | no | ai-confidence, ai-heatmap, ai-sniper | Links to match detail |
| 16 | `matchLabel` | `string?` | no | flash, ai-confidence, ai-heatmap, ai-sniper, ai-combo | Human-readable match name |
| 17 | `aiConfidence` | `number (0-100)?` | no | ai-ou | Over/under gauge value. **Not** on `ai-confidence`: 1x2 publishes no probability |
| 18 | `aiTeam` | `string?` | no | ai-confidence | Team name |
| 19 | `aiOdds` | `number?` | no | ai-confidence, ai-ou, ai-sniper, ai-combo, ai-buzz | Scaled odds (x1000) |
| 20 | `aiMarketLabel` | `string?` | no | ai-confidence, ai-ou, ai-sniper, ai-combo, ai-buzz | Market name |
| 21 | `aiWarning` | `string?` | no | ai-confidence, ai-sniper | Red warning / disclaimer text |
| 22 | `note` / `conviction` / `strengthScore` / `ratingGap` | see `/picks/smart` | no | ai-confidence | The 5D rating read behind the pick |
| 23 | `heatValue` | `number (0-100)?` | no | ai-heatmap | Heat bar fill value |
| 24 | `targetScore` | `string?` | no | ai-sniper | Predicted score e.g. `"3:1"` |
| 25 | `parlayLegs` | `{ match: string, pick: string }[]?` | no | ai-combo | Array of parlay legs |
| 26 | `parlayMultiplier` | `number?` | no | ai-combo | Combined multiplier e.g. `12.4` |
| 27 | `buzzQuestion` | `string?` | no | ai-buzz | Prediction question text |
| 28 | `gloryTitle` | `string?` | no | ai-glory | Leaderboard headline text |

---

## `type` Enum — Valid Values

`Feed.tsx` filters `items[]` against `ALLOWED_FEED_TYPES` and then renders through a `switch`
with a `default: return null`. Anything not in the "Rendered" list below is **dropped before
paint** — sending it wastes a payload slot.

| Value | UI Name | Card Component | Rendered? |
|---|---|---|---|
| `"flash"` | Flash News | `FlashNewsCard` | ✅ |
| `"highlight"` | Highlights | `HighlightsCard` | ✅ |
| `"transfer"` | Transfer Market | `TransferMarketCard` | ✅ |
| `"ai-confidence"` | Win Rate Ring (1X2) | `AISmartPickCard` | ✅ |
| `"ai-kickoff"` | Virtual Kickoff (Handicap) | `AIHandicapCard` | ✅ |
| `"ai-ou"` | Over/Under | `AIOverUnderCard` | ✅ |
| `"ai-combo"` | Smart Combo (Parlay) | `AISmartParlayCard` | ✅ |
| `"ai-heatmap"` | Energy Bar (Over/Under) | — superseded by `ai-ou` | ❌ filtered out |
| `"ai-sniper"` | Score Sniper | — Correct Score is a roadmap fake door | ❌ filtered out |
| `"ai-buzz"` | Buzz | — moved to the Buzz page (`GET /buzz/topics`) | ❌ filtered out |
| `"ai-glory"` | Glory | — no leaderboard card ships | ❌ filtered out |

The four filtered values are still members of the `FeedItem["type"]` union in
`src/types/domain.ts`, so field rows below that name them describe a payload the app parses but
never draws. Fields marked `ai-buzz`, `ai-heatmap`, `ai-sniper` or `ai-glory` are therefore
**dead** until one of those card types is reinstated.

---

## By Card Type — What Gets Rendered

### `"flash"` — Breaking News

```
┌──────────────────────────────┐
│  2h ago                      │
│  🔴 Headline (bold)         │
│  Related match: Label →     │
│                    [img 78x78]│
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `headline` | Bold title (h3, 16px) |
| `timestamp` | Top-right corner (10px text) |
| `matchLabel` | Below headline — green "Related match: {value} — View Analysis" |
| `thumbnail` | 78×78px image, right-aligned |

---

### `"highlight"` — Video Highlights

```
┌──────────────────────────────┐
│  2h ago             9:42    │
│  ┌────────────────────────┐ │
│  │      ▶  (play icon)    │ │
│  │     thumbnail img       │ │
│  └────────────────────────┘ │
│  Caption text below         │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `thumbnail` | Full-width image (160px tall) |
| `videoDuration` | Bottom-left badge overlay on thumbnail |
| `caption` | Text below thumbnail |
| `headline` | Fallback if `caption` is missing |
| `timestamp` | Top-right corner |

---

### `"transfer"` — Transfer Market

```
┌──────────────────────────────┐
│  2h ago                      │
│  Player Name (bold)         │
│  Transfer Fee: €210M        │
│  ┌──────┐      ┌──────────┐ │
│  │From  │  →  │   To     │ │
│  │Club A│      │  Club B  │ │
│  └──────┘      └──────────┘ │
│  Source Credibility [████░] │
│  85%                         │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `playerName` | Bold title (h3, 16px) |
| `fee` | "Transfer Fee: {value}" in green |
| `fromClub` | "From" pill (lime border) |
| `toClub` | "To" pill (cyan border) |
| `credibility` | "Source Credibility" label + progress bar + percentage |
| `timestamp` | Top-right corner |

---

### `"ai-confidence"` — AI · 1x2 Smart Pick

```
┌────────────────────────────────────┐
│  AI · 1X2      Home vs Away        │
│  ┌──────────────────────────────┐  │
│  │ Team:    Bodo/Glimt          │  │
│  │ Market   Home Win  Clearly   │  │
│  │ Odds     1.54       ahead    │  │
│  │                 76.5 : 66.1  │  │
│  │              10.4 pt gap     │  │
│  └──────────────────────────────┘  │
│  Rated clearly ahead — 76.5 to 66.1│
│  [ ⚡ One-Click Bet   @ 1.54 ]     │
└────────────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `matchLabel` | Match name header |
| `aiTeam` | Team name ("Team:" row) |
| `selectionLabel` | Market row ("Home Win") |
| `aiOdds` | Odds row and the One-Click Bet price |
| `conviction` | Headline claim ("Clearly ahead") |
| `strengthScore` | The rating pair ("76.5 : 66.1") |
| `ratingGap` | "10.4 pt rating gap" |
| `note` | Server-formatted line under the body, printed verbatim |

There is no win-% gauge and no "Market undervalued by N%" line. Both were arithmetic on
an uncalibrated probability — the mapping returns roughly the same value for any fixture,
so they reported an artefact as a finding.

---

### `"ai-kickoff"` — Virtual Kickoff (Handicap) — **REMOVED**

`/picks/handicap` is withdrawn and always serves an empty list, so this card has no data
source and the type is gone from `FeedItem["type"]`. The handicap *market* is unaffected:
`HANDICAP` prices still arrive on `/matches` and the Trade page still renders them.

---

### `"ai-heatmap"` — Energy Bar (Over/Under)

```
┌──────────────────────────────┐
│  Match Label                 │
│  ┌──────────────────────────┐│
│  │████████████░░░░░░░░░░░░░ ││  ← heatValue determines fill
│  └──────────────────────────┘│
│  Over/Under indicator         │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `matchLabel` | Match name |
| `heatValue` | Bar fill width + color gradient (0-100) |

---

### `"ai-sniper"` — Score Sniper (Correct Score)

```
┌──────────────────────────────┐
│  Match Label                 │
│                              │
│      TARGET SCORE            │
│         3:1                  │
│       Odds 15.0              │
│                              │
│  ⚠ Deep simulation warning   │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `matchLabel` | Match name |
| `targetScore` | Large bold predicted score |
| `aiOdds` | Jackpot odds (large) |
| `aiMarketLabel` | Market label |
| `aiWarning` | Simulation probability text |

---

### `"ai-combo"` — Smart Combo (Parlay)

```
┌──────────────────────────────┐
│  Weekend Premier League      │
│                              │
│  LEG 1                       │
│  Real Madrid vs Man City     │
│  Real Madrid Win             │
│                              │
│  LEG 2                       │
│  Arsenal vs Chelsea          │
│  Over 2.5 Goals              │
│                              │
│  Total Odds:  x12.4          │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `matchLabel` | Parlay group title |
| `parlayLegs[].match` | Match name per leg |
| `parlayLegs[].pick` | Selection text per leg |
| `parlayMultiplier` | Large green combined odds; falls back to `aiOdds` |
| `aiMarketLabel` | Passed to bet drawer |

---

### `"ai-buzz"` — Buzz Prediction

```
┌──────────────────────────────┐
│  🔥 TRENDING (hero badge)   │
│                              │
│  Will Mbappé score a         │
│  hat-trick in UCL Final?     │
│                              │
│  UCL Special · AI Predictor  │
│                    [8.50]   │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `trendingNow` | Shows "🔥 TRENDING" hero badge |
| `buzzQuestion` | The prediction question (large text) |
| `subLabel` | Context label below question |
| `aiOdds` | YES side odds pill |
| `aiMarketLabel` | Defaults to "Yes" |

---

### `"ai-glory"` — Glory / Leaderboard

```
┌──────────────────────────────┐
│  Glory Title (headline)      │
│                              │
│  Leaderboard content...      │
└──────────────────────────────┘
```

| Field | Rendered As |
|---|---|
| `gloryTitle` | Headline/leaderboard text |

---

## `matchAlerts[]` — Marquee Bar

```
Shown at the very top of the feed as a scrolling marquee in red text.

Example: "🐳  0xWhale bet 50K on Arsenal Correct Score 3:0 · 0xShark bet 20K on Real Madrid Win"
```

| Field | Type | Description |
|---|---|---|
| `matchAlerts` | `string[]` | Each string is joined with `" · "` separator |

---

## `recommendations[]` — AI Match Picks

Each recommendation has the following shape:

| Field | Type | Description |
|---|---|---|
| `matchId` | `string` | Match identifier |
| `homeTeam` | `string` | Home team name |
| `awayTeam` | `string` | Away team name |
| `homeLogo` | `string` | Home team logo URL |
| `awayLogo` | `string` | Away team logo URL |
| `league` | `string` | League name |
| `leagueBadge` | `string` | League badge URL |
| `kickoff` | `string` | Kickoff time (display) |
| `kickoffUtc` | `number` | Kickoff Unix seconds UTC |
| `homeScores` | `AIScoreDimension` | AI home team score breakdown |
| `awayScores` | `AIScoreDimension` | AI away team score breakdown |
| `scoreDiff` | `number` | Score difference |
| `drawProbability` | `number` | Probability of draw |
| `aiHomeWinRate` | `number` | AI home win rate |
| `aiAwayWinRate` | `number` | AI away win rate |
| `aiDrawWinRate` | `number` | AI draw win rate |
| `selection` | `"home" \| "away" \| "draw"` | Recommended selection |
| `selectionLabel` | `string` | Human-readable selection text |
| `marketLabel` | `string` | Market label |
| `valueCoefficient` | `number` | Value coefficient |
| `tier` | `"SS" \| "S"` | Recommendation tier |
| `marketHeat` | `number` | Market heat indicator |
| `rankScore` | `number` | Rank score |
| `aiConfidence` | `number` | AI confidence |
| `aiBriefing` | `string` | AI briefing text |
| `anomalyFactors` | `string[]` | Anomaly factor descriptions |
| `homeOdds` | `number` | Home decimal odds |
| `drawOdds` | `number` | Draw decimal odds |
| `awayOdds` | `number` | Away decimal odds |
| `odds` | `number` | Selected outcome odds |

### `AIScoreDimension`

| Field | Type | Description |
|---|---|---|
| `corePower` | `number` | Core power score |
| `defensive` | `number` | Defensive score |
| `environmental` | `number` | Environmental/context score |
| `mental` | `number` | Mental/psychological score |
| `marketOdds` | `number` | Market odds score |
| `total` | `number` | Aggregate total |

---

## Feed Ordering

The client does **not** consume `items[]` in wire order. `Feed.tsx` filters out the unrendered
types, caps each type at `MAX_PER_TYPE = 5`, then interleaves at a fixed **3:1 ratio** — three
content cards round-robin across `CONTENT_FEED_ORDER` (`flash` → `highlight` → `transfer`),
then one AI Tactical Pick round-robin across `AI_FEED_ORDER` (`ai-confidence` → `ai-kickoff` →
`ai-ou` → `ai-combo`), repeating.

So the server's job is **relevance within each type**, not global ordering: return the freshest
/ highest-value items per type and the client handles the mix. Returning six `ai-combo` cards
and nothing else yields one AI card every fourth slot until the content types run dry.

The previous "top 3 slots must be `ai-buzz`" rule no longer applies — Buzz moved to its own page
and `ai-buzz` is filtered out of the feed.

---

## Source Files

| File | What It Defines |
|---|---|
| `src/types/domain.ts` | `FeedItem` interface and the `type` union |
| `src/lib/api.ts` | `FeedResponse` interface, `getFeedData` / `getFeedNews` / `getFeedHighlights` / `getFeedTransfers` |
| `src/pages/Feed.tsx` | `ALLOWED_FEED_TYPES`, the interleave logic, and every card component |
| `API_SPEC.md` | Full API specification, incl. the generated endpoint inventory |
