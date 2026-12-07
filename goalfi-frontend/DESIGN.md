## 1. Color Palette

The application utilizes a dark, modern betting aesthetic with high-contrast neon accents for interactivity and hierarchy.

### Backgrounds & Surfaces

* **Main App Background:** `rgba(6, 10, 20, 1)` / `#060A14` (Deep slate/black)
* **Tab Container Background:** `rgba(255, 255, 255, 0.07)`
* **Active Tab Badge Background:** `rgba(26, 43, 60, 1)` / `#1A2B3C`
* **Card Background (AI Picks):** `rgba(0, 207, 254, 0.10)` (10% Cyan tint)
* **Progress Bar Track:** `rgba(255, 255, 255, 0.06)`

### Accents & Brand Colors

* **Primary Accent (Neon Green):** `rgba(0, 230, 118, 1)` / `#00E676`
  * *Usage:* Active tabs, primary CTAs, "Combined Odds" text, Stake input text, active bottom nav indicator.
* **Secondary Accent (Cyan):** `rgba(0, 207, 255, 1)` / `#00CFFF`
  * *Usage:* "AI PICK" badge borders, AI Confidence progress bar start color.
* **Highlight/Multiplier (Neon Lime/Yellow):** `rgba(212, 255, 0, 1)` / `#D4FF00`
  * *Usage:* Multiplier text (e.g., `6.2x`), progress bar end color, "HIGH VALUE" text.
* **Gradients:**
  * *Progress Bar / Borders:* `linear-gradient(90deg, rgba(0, 207, 255, 1) 0%, rgba(212, 255, 0, 1) 100%)`
  * *Button Fill (Faint):* `linear-gradient(90deg, rgba(0, 207, 255, 0.10) 0%, rgba(143, 255, 74, 0.10) 100%)`
* **Danger/Destructive (Red):** `#FF4444` (Visual approximation for the delete icon)
* **Warning/Max Button (Gold):** `#DDAA33` (Visual approximation)

### Text Colors

* **Primary Text:** `rgba(241, 249, 255, 1)` / `#F1F9FF` (Off-white) - Headers, main titles.
* **Secondary Text:** `rgba(159, 186, 212, 1)` / `#9FBAD4` (Cool grayish-blue) - Subtitles, labels, inactive tabs.

### Borders

* **Subtle/Glass Border:** `rgba(255, 255, 255, 0.10)` to `rgba(255, 255, 255, 0.20)`
* **Card Border (AI Picks):** `rgba(0, 207, 255, 0.20)` (Cyan 20%)
* **Button/Card Active Border:** `rgba(212, 255, 0, 1)` (Solid Lime)

---

## 2. Typography

Two faces ship, both fetched by a **single** `<link>` in `index.html`
(`fonts.googleapis.com/css2?family=Oxanium:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap`).
There is deliberately no `@import` in `src/index.css` — a CSS `@import` is discovered only after
the stylesheet parses, which serialises the font fetch behind it.

* **Oxanium — the design default.** Applied through the `font-oxanium` Tailwind utility on
  essentially every text node in the app (~711 call sites). Reach for this one.
* **Space Grotesk — the body fallback.** `tailwind.config.ts` maps `sans` / `heading` /
  `secondary` to it and `src/index.css` sets it on `body`, so anything that does not carry an
  explicit family (8 stray `font-sans` call sites) renders in Space Grotesk.

### Font Details

* **Primary Font Family:** `Oxanium` — weights `400`, `500`, `600`, `700`
* **Fallback Font Family:** `Space Grotesk` — weights `400`, `500`, `600`, `700`
* **Font Stretch:** `normal`
* **Font Style:** `Regular`

### Text Styles

* **App Header:** Semi-Bold, `#F1F9FF`
* **Section Headers:** `12px`, Bold, `#9FBAD4`, Uppercase, Letter Spacing: `1px` (e.g., "AI SMART PARLAY PICKS")
* **Huge Multipliers (e.g., 6.2x):** `36px`, Bold, `#D4FF00`
* **Input/Stake Amounts (e.g., $ 500):** `28px`, Bold, `#00E676`
* **Secondary Body Text / Labels:** `9px` to `12px`, Regular, `#9FBAD4`
* **Small Badges/Labels:** `9px`, Bold, Uppercase

---

## 3. Spacing & Layout Structure

* **Global Padding:** `16px` on the left and right edges.
* **Border Radii:**
  * **Tab Container:** `14px`
  * **Inner Tab Buttons:** `10px`
  * **AI Picks Cards:** `14px`
  * **Progress Bar Track:** `2px`
  * **One-Click Buttons:** `10px`
  * **Inner Badges:** `6px`

---

## 4. UI Components Specification

### 4.1 Segmented Control (Tabs)

* **Container:** * `Background: rgba(255, 255, 255, 0.07)`
  * `Border: 0.5px solid rgba(255, 255, 255, 0.2)`
  * `Border-radius: 14px`
  * `Padding: ~3px`
* **Active Tab ("Parlay 1"):** * `Background: rgba(0, 230, 118, 1)`
  * `Border-radius: 10px`
  * Badge inside tab: `Background: rgba(26, 43, 60, 1)`, `Border-radius: 10px`, `Width/Height: 16px`.

### 4.2 AI Smart Parlay Pick Cards

* **Card Container:**
  * `Background: rgba(0, 207, 254, 0.10)`
  * `Border: 1px solid rgba(0, 207, 255, 0.20)`
  * `Border-radius: 14px`
  * `Box-shadow: 0px 0px 20px 0px rgba(255, 214, 10, 0.04)`
* **Top Badge ("AI PICK"):**
  * `Background: linear-gradient(90deg, rgba(0,207,255,0.1) 0%, rgba(212,255,0,0.1) 100%)`
  * `Border: 0.5px solid ...`
  * `Border-radius: 6px`
* **Progress Bar (AI Confidence):**
  * Track: `Height: 3px`, `Background: rgba(255, 255, 255, 0.06)`, `Border-radius: 2px`
  * Fill: `Background: linear-gradient(90deg, rgba(0, 207, 255, 1) 0%, rgba(212, 255, 0, 1) 100%)`
  * Shadow: `Box-shadow: 0px 0px 6px 0px rgba(0, 207, 255, 0.5)`
* **Action Button ("One-Click Bundle"):**
  * `Background: linear-gradient(90deg, rgba(0, 207, 255, 0.10) 0%, rgba(143, 255, 74, 0.10) 100%)`
  * `Border: 0.5px solid rgba(212, 255, 0, 1)`
  * `Border-radius: 10px`

### 4.3 My Parlay (Bet Slip Item)

* **Container:** * `Background: rgba(255, 255, 255, 0.04)` (Approx. based on visual)
  * `Border: 1px solid rgba(255, 255, 255, 0.1)`
  * `Border-radius: 12px`
* **Delete Button:** `Width/Height: 28px`, `Background: rgba(255, 68, 68, 0.1)`, Icon color: `#FF4444`.

### 4.4 Stake & Payout Container

* **Outer Container:** `Border: 1px solid rgba(255, 255, 255, 0.15)`, `Border-radius: 16px`.
* **Stake Input Box:**
  * `Background: rgba(255, 255, 255, 0.03)`
  * `Border: 1px solid rgba(0, 230, 118, 1)` (Active)
  * "Max" Button: Dark background, Gold border/text (`#DDAA33`).
* **Primary CTA ("Confirm Parlay Bet"):**
  * `Background: rgba(0, 230, 118, 1)`
  * `Border-radius: 12px`
  * Text: Bold, `#060A14` (Dark).

### 4.5 Bottom Navigation Bar

* **Container:** `Background: rgba(6, 10, 20, 1)`.
* **Selected Item ("Trade"):**
  * Icon Color: `rgba(0, 230, 118, 1)`
  * Highlight Box: `Border: 1.5px solid rgba(0, 230, 118, 1)`, `Border-radius: 12px`.

---

## 5. Design-review pass — 2026-08-21

Twenty-one annotated notes from the *Design System — UX/UI — Prototype* Figma
file (`W3kRnfmpT6HyOJckHlOpFt`) were worked through in one pass. Recorded here so
the audit is not re-derived: each row is the node id, the note, and where it
landed.

**Already correct when audited — no code change:**

| Node | Note | Why it was already right |
| --- | --- | --- |
| 1386:1984 | Match List filters bleeding into Trade | Trade fetches its own list via `useTradeMatches`; it never reads `matchesFilter`. |
| 1398:1630 | Trade Singles sorting / no finished matches | `useTradeMatches` already filters to pre-match inside T-48h→T-60s and sorts by soonest kickoff. |
| 1411:1667 | Career Growth Center pop-up | Shipped as the Quest Rewards sheet, built from node 1410:1641. |
| 1435:1873 | Settlement rule — 90 minutes only | `SettlementRuleNotice` already supplies the Market tooltip and the Confirm Bet disclaimer. |
| 1437:2222 | Follow button redirecting to login | Every follow control already raises the `auth` toast instead of navigating. |
| 1437:2548 | My Follows — hide empty categories | `FollowGroup` returns `null` on an empty list. |
| 2194:3702 | Tag redesign | The shipped pill already matches the redesigned one (2194:4640). Only the "hide when filtered" half was outstanding, and 2254:6803 states it more directly. |

**Implemented in this pass** (see the four commits from `662ba78` to `769cef0`):

| Node | Note |
| --- | --- |
| 1387:2126 | Match List sorting — HOT/VALUE now bold the fixture name. 2026-09-25: Section 1 pins followed teams only (starred matches/leagues stay in the Favorites filter), and the card centre is the kickoff + timezone pill over a betting-close clock that turns orange with "Closing Soon!" (1411:1728 / 1411:1770). |
| 2191:2333 | Loss red `#DA352D` → brand red `#EA1955`, 114 call sites. |
| 2193:2567 | Five standardized toast types, one high-contrast shell. |
| 2193:2650 | One app background on the scroll container; scroll no longer moves it. |
| 2200:4932 | Signed-in users land on Profile → Wallet. |
| 2200:5053 | Stake numbers take Text Primary, not 50% alpha. |
| 2200:5087 | Custom Fire outline for Feed; 🔥 emoji stays on match cards. |
| 2221:6005 / 2221:6014 | Persistent header updated to the current revision. |
| 2221:6065 | Events order: newest-first while live, chronological once finished. |
| 2221:6389 | One 64px `PageHeader` across Feed/Match/Trade/Buzz/Profile; green glyphs; 32px search. |
| 2221:6593 | Buzz announcement sheet, sharing `ComingSoonSheet` with Quest Rewards. |
| 2221:6666 | Working search on Feed and Trade. |
| 2221:6697 | Swipe between subtabs on all six sections. |
| 2254:6803 | Feed's red kickoff ticker removed; category pill hidden inside a filtered tab. |

**Re-audit — 2026-09-25.** All twelve notes re-checked against the code, plus the icon
nodes 2220:5123 (🔥 emoji, match cards), 2221:5153 (custom Fire, `FireIcon`) and
2221:6686 (search button). Everything held except two gaps, now fixed:

| Node | Gap |
| --- | --- |
| 2191:2333 | The $Goal trade sheet's "severe" impact grade had brought `#DA352D` back. Its frame (3052:2826) still binds the retired `feedback/loss` variable, so it now takes `#EA1955`. |
| 2221:6686 | `PageHeader`'s search glyph was white; the design draws it Text Secondary `#9FBAD4` at rest. |

The persistent-header flip-flop (2221:6005) was **not** caching. The header's top half was
current, but live and finished matches still drew the old Shots on Target / Possession bars;
only pre-match showed the new betting-close strip, so it looked new or old depending on the
match. The bars are gone; those stats stay in the Overview tab.

The Events card (2221:6065) had the right order since August but not the frame's row: the
glyph sat on the far side, stoppage read `90+4`, and goals and subs showed raw feed prose. Rows
now follow the frame (running score on goals, on/off pair on subs, `+N` pill, "added" divider).
The divider only prints a figure when the feed's `status.extra` gives one; otherwise it reads
"Added time".

3134:4896 re-flagged the order on a penalty-shootout match (CSKA Sofia v Qarabag). The feed
stamps shootout kicks `120+N'`, so they were filed under "Extra time", drawn as 120' with a
stoppage pill and counted into the match score. On a P/PEN match they now sit in their own
"Penalties" block after extra time: the circle shows the kick number, goals carry the shootout
tally, and the closing divider reads `FT 0-0 (4-3 pens)`. Live still reverses the whole
sequence, so the latest kick is on top.
