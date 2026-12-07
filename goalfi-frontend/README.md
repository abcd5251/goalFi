# GoalFi Frontend

## Overview
GoalFi is a hybrid Web2/Web3 sports prediction and betting platform. 
The core product philosophy is: **Off-chain Compute, On-chain Verify.**
- **Web2 Architecture:** Used for maximum speed and zero gas costs. Handles all frontend display data, pre-match stats, radar charts, and system-driven video highlights.
- **Web3 Architecture (Oracles):** Strictly limited to triggering on-chain financial logic in three scenarios:
  1. **Match Settlement:** Chainlink Functions + Dual-Source Verification (API-Football & The-Odds-API).
  2. **Topic Prediction (Buzz):** UMA (Optimistic Oracle).
  3. **System Assets (Vault):** Chainlink Price Feeds.
- **Restrictions:** Betting is restricted to **pre-match predictions only** (enforced by "The Lock" mechanism). In-play betting and User-Generated Content (UGC) video highlights are strictly avoided to minimize technical, legal, and moderation risks.

## Project Structure
This is a standard React application built using Vite, TypeScript, Tailwind CSS, shadcn-ui, and Zustand for state management.
- `/API_SPEC.md`: The source of truth for frontend-to-backend data flows and Oracle integration rules.
- `/src/App.tsx`: TanStack Router route tree plus the providers. Routes are real, deep-linkable URLs — `/` redirects to `/feed`, then `/feed`, `/match`, `/trade`, `/buzz`, `/profile`, and the dev-only `/playground`; anything else renders `src/pages/NotFound.tsx`. Pages and global overlays are `lazy()`-loaded so a cold visit only downloads the shell plus the landing tab.
- `/src/pages/`: Core application views (`Feed`, `Match`, `Trade`, `Buzz`, `Profile`, `Playground`, `NotFound`).
- `/src/components/`: Reusable graphical components and layout wrappers; `ui/` is the shadcn primitive set.
- `/src/lib/`: `api.ts` holds every REST call against the matches/profile backend (`${VITE_API_ORIGIN}/api/v1`, default `/matches/api/v1` proxied to `dev.goalfi.io`) plus the TypeScript interfaces the responses are normalised into. Odds leave this module as integers scaled x1000.
- `/src/services/riskEngine.ts`: the second backend. Signs bets (`POST /sign-bet`), serves wallet/bet/transaction history and the vault LP withdrawal endpoints under `${VITE_RISK_ENGINE_BASE}` (default `dev.goalfi.io/vault/v6/risk-engine`).
- `/src/data/`: `VaultABI.ts` and `abis/` — smart contract ABIs.
- `/src/store/`: Zustand state management (`useAppStore.ts`).

There is **no mock backend**. Every screen talks to the live `dev.goalfi.io` deployment;
failures surface as error/retry states rather than falling back to fixtures. The only
canned data lives in `src/pages/__fixtures__/` and `src/test/`, used exclusively by Vitest.

## Guide for Future AI Coders
When the team/CEO provides new guidelines or product feedback, follow these precise steps to update the project:

1. **Verify Architectural Principles:** Does the request align with the Hybrid Oracle Strategy? Make sure no new Oracles are introduced for mere data display, and ensure we aren't introducing high-risk elements (like UGC or in-play betting).
2. **Compare Against Current Specs:**
   - Read `/API_SPEC.md` (matches/profile/bet REST surface), `/FEED_API_SPEC.md`, and `/PROFILE_API_SPEC.md` to see the current expected data flow.
   - Read `/src/lib/api.ts` and `/src/services/riskEngine.ts` — these are the only two places the app talks to a network, and the response normalisers there are the real contract.
   - Check `/src/types/domain.ts` for the shapes the UI consumes.
3. **Implement Methodically:**
   - Confirm the backend actually serves what you need (`INFO.md` has curl one-liners); the frontend has no mock layer to stand in for a missing endpoint.
   - Update `/API_SPEC.md` first so the data flow documentation stays accurate.
   - Add or adjust the request function in `/src/lib/api.ts` or `/src/services/riskEngine.ts`, then wire the React components in `/src/pages` or `/src/components`.

