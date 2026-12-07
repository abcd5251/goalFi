# GoalFi User Interactions Spec

This document outlines all major API calls and state changes triggered by direct user interactions (buttons, forms, betting actions) across the GoalFi platform.

## 1. Global Interactions

### Open Betting Drawer
- **Trigger:** Tapping on any odds pill across the app (Feed cards, Match lists, Market tabs).
- **Action:** Calls `openDrawer(matchLabel, selection, odds)` in `useAppStore` global state. `odds` is the quoted integer scaled x1000 (2780 = 2.78) — the binding price, carried unmodified from the API through the drawer to `/sign-bet`. See "Odds Representation" in `API_SPEC.md`.
- **UI Effect:** Opens the bottom-sheet sliding betting drawer containing the stake input and potential payout calculator. The payout is `stakeBaseUnits × odds / 1000` in BigInt, displayed truncated to 2dp.

### Place a Single Bet
- **Trigger:** Tapping "Place Bet" inside the betting drawer.
- **Action:**
  1. Calls `POST /api/v1/bet/quote` to fetch the EIP-712 quote signature.
  2. Submits signature to smart contract (Vault Router).
  3. Updates `portfolioOpenBetsValue` and `usdcBalance` in state via `usePortfolioSocket` tick logic.
- **UI Effect:** Plays a success animation, closes the drawer, and adds the bet to the profile's pending list.

### Follow a Team / KOL
- **Trigger:** Clicking the star icon on a match card or the "Follow" button on a KOL's feed/profile.
- **Action:** Team follows are backend-backed: `PUT`/`DELETE /api/v1/profile/favorites/teams/{teamId}` (mirrored into `favoritedTeamIds` **and** the legacy `followedTeams` array in `useAppStore`). Matches and leagues have the same pair under `/profile/favorites/matches/{matchId}` and `/profile/favorites/leagues/{leagueId}`. KOL and topic follows (`toggleFollowKol` / `toggleFollowTopic`) are **client-only** — there is no follow endpoint for them yet.
- **UI Effect:** Toggles the visual state of the follow icon (e.g., filled gold star) and actively re-sorts the Feed and Matches list to prioritize followed entities (User Personalization priority).

## 2. Match Detail Interactions

### Public Prediction Voting
- **Trigger:** Clicking "Home", "Draw", or "Away" in the Match Detail -> Overview tab.
- **Action:**
  1. Calls `POST /api/v1/matches/:id/poll/vote` with `{ option: "home" | "draw" | "away" }`; re-tapping the same option calls `DELETE /api/v1/matches/:id/poll/vote` to retract it.
  2. Writes the returned poll totals straight into the `["matchPoll", matchId]` React Query cache (`MatchOverview.tsx`), so the bars reflect the server's counts, not a local guess.
- **UI Effect:** Replaces the voting buttons with animated progress bars showing live community sentiment from the poll response. Voting does **not** auto-open the bet drawer — the separate "AI recommends" button below the poll is what calls `openDrawer()`.

> `POST /api/v1/matches/:id/predict` still exists in `src/lib/api.ts` but is only wired into the dev `Playground` dashboard; the shipped Overview tab uses the poll endpoints above.

### Switch Market Sub-Tabs
- **Trigger:** Tapping "1X2", "Handicap", "Over/Under", or "Correct Score" pills within the Market view.
- **Action:** Updates local component state (`setSubTab`).
- **UI Effect:** Dynamically swaps the rendered betting market component (e.g., asymmetric grids for Correct Score, horizontal pill toggles for Handicap/Totals).

### Add Leg to Parlay
- **Trigger:** Clicking "+ Add to Parlay" under a betting market or smart combo card.
- **Action:** Calls `addToParlayCart(leg)` in `useAppStore`.
- **UI Effect:** Animates a toast/badge on the Parlay cart navigation icon, allowing users to build multi-leg bets.

## 3. Feed Interactions

### Engage with Social Buzz
- **Trigger:** Clicking "Yes" or "No" on a Buzz topic card — on the **Buzz page** (`src/pages/Buzz.tsx`), not in the Feed. The Feed only renders `flash`, `highlight`, `transfer`, `ai-confidence`, `ai-kickoff`, `ai-ou` and `ai-combo` cards (`ALLOWED_FEED_TYPES` in `src/pages/Feed.tsx`); the old `ai-buzz` feed card type is no longer accepted.
- **Action:** Calls `openDrawer("Buzz Market", "YES: <question>" | "NO: <question>", yesPrice | noPrice, topic.id)` directly — no separate request; the topic list itself comes from `GET /api/v1/buzz/topics`.

### View Match Spec Sheet
- **Trigger:** Clicking the Deep Link on a Flash News card or similar feed items.
- **Action:** Navigates the user directly to `MatchDetailView` with the `Analysis` sub-tab pre-selected.

## 4. Profile & Portfolio Interactions

### Instant Exit / Cash Out
- **Trigger:** Clicking "Cash Out" on a pending bet in the Profile tab.
- **Action:**
  1. Calls `GET /api/v1/vault/instant-exit-quote` to calculate the penalty and NAV.
  2. Prompts the user to sign the transaction.
- **UI Effect:** Displays the slip with the updated min-assets-out value and updates the total portfolio value upon success.
