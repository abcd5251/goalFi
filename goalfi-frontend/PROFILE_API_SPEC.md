# Profile Page — Backend API Specification

> **Goal:** Define the GoalFi backend endpoints that power the Profile page. Two new unified endpoints (`/profile/wallet` and `/profile/bets`) replace the previous scattered data sources.
>
> **Scope:** GoalFi backend API (`/api/v1`). The backend should aggregate data from the Risk Engine internally — the frontend should not call the Risk Engine directly for profile data.

---

## 1. Data Sources at a Glance

| Data Point | Source | Status |
|---|---|---|
| Wallet address, connection state | wagmi (`useAccount`) | ✅ Client-side |
| Auth (SIWE nonce, login, refresh, logout, me) | **GoalFi API** `/auth/web3/*` | ✅ Done |
| Profile display name, wallet, badge | **GoalFi API** `GET /profile/overview` | ✅ Done |
| Edit display name | **GoalFi API** `PATCH /profile` | ✅ Done |
| Favorites read | **GoalFi API** `GET /profile/favorites` | ✅ Done |
| **Wallet tab (all data)** | **GoalFi API** `GET /profile/wallet` | ⚠️ Needed |
| **Bets tab (all data)** | **GoalFi API** `GET /profile/bets` | ⚠️ Needed |
| Favorites mutations | **GoalFi API** `PUT/DELETE /profile/favorites/*` | ⚠️ Needed |
| Career quests | **GoalFi API** `GET /profile/quests` | ⚠️ Needed |
| Social follows (KOLs, topics) | **GoalFi API** `GET /profile/follows` | ⚠️ Needed |

---

## 2. Confirmed Backend Endpoints (Already Working)

All routes are prefixed with `{API_ORIGIN}/api/v1`. Authenticated requests carry `Authorization: Bearer <accessToken>`. The client handles 401 → refresh-token → retry automatically.

---

### 2.1 Auth Endpoints ✅

| Method | Path | Request Body | Response |
|---|---|---|---|
| `POST` | `/auth/web3/nonce` | `{ address, chainId }` | `{ message, expiresAt }` |
| `POST` | `/auth/web3/login` | `{ message, signature }` | `{ accessToken, refreshToken, user: { _id, walletAddress, displayName } }` |
| `POST` | `/auth/refresh` | `{ refreshToken }` | `{ accessToken, refreshToken }` |
| `POST` | `/auth/logout` | — | `204 No Content` |
| `GET` | `/auth/me` | — | `{ _id, walletAddress, displayName }` |

---

### 2.2 `GET /profile/overview` ✅

```ts
{
  profile: {
    displayName: string;
    walletAddress: string;
    badge: string;
    rankLabel: string;
    progressToNextTierPct: number;
  };
  wallet: { usdcAvailable: number; roiPct: number };
  social: { followers: number; following: number };
}
```

---

### 2.3 `PATCH /profile` ✅

Request: `{ displayName?: string }` → Response: same as `GET /profile/overview`.

---

### 2.4 `GET /profile/favorites` ✅

```ts
{
  walletAddress: string;
  leagues: { id: number; name: string }[];
  teams: { id: number; name: string }[];
  matches: { id: number; name: string }[];
  updatedAt: string;
}
```

---

## 3. New Endpoints Needed

### 3.1 `GET /profile/wallet` ⚠️ — Wallet Tab (single endpoint)

**Provides ALL data for the Profile → Wallet tab.** The backend should aggregate on-chain data and Risk Engine data internally so the frontend makes one call.

**Response shape:**

```ts
{
  // ─── Portfolio Summary ─────────────────────────────────
  portfolio: {
    totalValue: number;       // total portfolio in USDC (cash + active bets + LP value)
    totalWon: number;         // lifetime accumulated winnings in USDC
    pnl: number;              // net P&L (totalWon - totalLost)
  };

  // ─── Available Cash ────────────────────────────────────
  cash: {
    usdcBalance: number;      // available USDC (human-readable, e.g. 90.00)
  };

  // ─── Active Bets ───────────────────────────────────────
  activeBets: {
    totalValue: number;       // total USDC staked in unsettled positions
    count: number;            // number of active bets
  };

  // ─── House Pool (LP) ───────────────────────────────────
  vault: {
    currentValue: number;     // user's LP position value in USDC
    totalShares: number;      // user's gUSDC share count
    // estApy: REMOVED 2026-09-01. APR spec §1 retired the generic figure; Platform APR comes
    // from /vault/platform-apr and the per-wallet figure from /vault/your-apr. Do not re-add.
    sharePrice: number;       // NAV per gUSDC in USDC (e.g. 1.25)
  };

  // ─── Vault Health Dashboard ────────────────────────────
  vaultHealth: {
    globalTvl: number;        // total value locked across all users in USDC
    smoothingBuffer: number;  // platform reserves / queued profits in USDC
    safetyMeter: number;      // 0–100 threshold percentage
  };
}
```

**Where each value comes from (backend internals):**

| Response field | Source | Notes |
|---|---|---|
| `cash.usdcBalance` | On-chain ERC-20 read for user's wallet | Or pass through from Risk Engine if it tracks this |
| `activeBets.totalValue` | Aggregate `amount` from Risk Engine `GET /my-bets/:wallet` where status is `pending`/`active` | Divide raw amount by 1e6 before returning |
| `activeBets.count` | Count of active/pending tickets | — |
| `portfolio.totalValue` | `cash + activeBets.totalValue + vault.currentValue` | Backend computes this |
| `portfolio.totalWon` | Aggregate payouts from won/finished tickets | `sum(amount × odds / 1000) / 1e6` |
| `portfolio.pnl` | `totalWon - totalLost` from settled tickets | — |
| `vault.currentValue` | Risk Engine `/vault-snapshot` → `activeTVL` or `totalAssets` | Divide by 1e6 |
| `vault.totalShares` | Risk Engine `/vault-snapshot` → `lpShareValue` | Divide by 1e6 |
| ~~`vault.estApy`~~ | — | Removed 2026-09-01. `/vault/platform-apr` is authoritative for pool APR, `/vault/your-apr` for the per-wallet figure |
| `vault.sharePrice` | Risk Engine `/vault-snapshot` → `lpShareValue / 1000` | — |
| `vaultHealth.globalTvl` | Risk Engine `/vault-snapshot` → `totalAssets` | Divide by 1e6 |
| `vaultHealth.smoothingBuffer` | Risk Engine `/vault-snapshot` → `platformReserves` | Divide by 1e6 |
| `vaultHealth.safetyMeter` | Risk Engine `/vault-snapshot` → `thresholdPercentage` | Clamp 0–100 |

**All numeric values should be human-readable** (e.g. `90.00` not `90000000`). The backend handles de-scaling from raw contract integers.

---

### 3.2 `GET /profile/bets` ⚠️ — Bets Tab (single endpoint)

**Provides ALL bet data for the Profile → Bets tab.** This includes both single bets and parlay bets, both active and finished. The backend should aggregate Risk Engine parlay tickets with its own single-bet records.

The frontend renders all 4 variants (single active, single finished, parlay active, parlay finished) using one reusable `BetCard` component. The status badge, layout, and colors are driven by `status`.

**Response shape:**

```ts
{
  active: {
    singles: {
      id: string;
      match: string;           // e.g. "Barcelona vs Atletico"
      selection: string;       // e.g. "Draw", "Arsenal Win"
      odds: number;            // decimal odds, e.g. 1.82
      stake: number;           // USDC amount, e.g. 50.00
      potentialPayout: number; // USDC amount, e.g. 91.00
      status: "pending" | "active";
    }[];
    parlays: {
      ticketId: string;
      match: string;           // display label, e.g. "Barcelona vs Atletico"
      legs: number;            // total number of legs, e.g. 3
      legsWon?: number;        // legs resolved as won (for settling progress), e.g. 2
      odds: number;            // combined decimal odds, e.g. 5.22
      stake: number;           // USDC amount, e.g. 50.00
      potentialPayout: number; // USDC amount, e.g. 891.00
      status: "pending" | "active" | "settling";
      matchIds: string[];
    }[];
  };
  finished: {
    singles: {
      id: string;
      match: string;
      selection: string;
      odds: number;
      stake: number;
      potentialPayout: number;
      outcome: "won" | "lost" | "refunded";
    }[];
    parlays: {
      ticketId: string;
      match: string;
      legs: number;
      odds: number;
      stake: number;
      potentialPayout: number;
      outcome: "won" | "lost" | "refunded";
      matchIds: string[];
    }[];
  };
}
```

**Status → UI badge mapping (frontend handles this):**

| Status | Badge text | Badge style |
|---|---|---|
| `pending` | PENDING | orange bg, orange border, orange text |
| `active` | ACTIVE | orange bg, orange border, orange text |
| `settling` | SETTLING | green/10 bg, white/20 border, lime text |
| `won` | WON | green/10 bg, green/30 border, green text |
| `lost` | LOST | red/10 bg, red/10 border, red text |
| `refunded` | REFUNDED | dark bg, white/20 border, secondary text |

**Where each value comes from (backend internals):**

| Response field | Source | Notes |
|---|---|---|
| `active.singles` / `finished.singles` | GoalFi backend's own bet records | Single match bets placed through the platform |
| `active.parlays` / `finished.parlays` | Risk Engine `GET /my-bets/:wallet` | Filter by status; `amount ÷ 1e6` for stake, `odds ÷ 1000` for decimal odds |
| `parlays[].match` | Resolve from matchIds → match names | Display label for the parlay card header |
| `parlays[].legsWon` | Count of legs with won status | Only needed when `status === "settling"` |

**All numeric values should be human-readable.** Odds should be decimal (e.g. `1.82`), stakes/payouts in USDC (e.g. `50.00`). The backend handles de-scaling.

---

### 3.3 Favorites Mutations ⚠️

| Method | Path | Response | Purpose |
|---|---|---|---|
| `PUT` | `/profile/favorites/teams/:teamId` | `{ ok: boolean }` | Follow a team |
| `DELETE` | `/profile/favorites/teams/:teamId` | `{ ok: boolean }` | Unfollow a team |
| `PUT` | `/profile/favorites/matches/:matchId` | `{ ok: boolean }` | Follow a match |
| `DELETE` | `/profile/favorites/matches/:matchId` | `{ ok: boolean }` | Unfollow a match |
| `PUT` | `/profile/favorites/leagues/:leagueId` | `{ ok: boolean }` | Follow a league |
| `DELETE` | `/profile/favorites/leagues/:leagueId` | `{ ok: boolean }` | Unfollow a league |

`GET /profile/favorites` is already working — only the mutations are missing.

---

### 3.4 `GET /profile/quests` ⚠️

```ts
{
  quests: {
    id: string;
    title: string;
    progress: string; // e.g. "0/1"
    xp?: string;      // e.g. "+50 XP" (optional, frontend falls back to "+100 XP")
  }[];
}
```

---

### 3.5 `GET /profile/follows` ⚠️

```ts
{
  kols: string[];
  topics?: string[];
}
```

---

## 4. Risk Engine Reference

Base URL: `https://dev.goalfi.io/vault/v6/risk-engine` (see `src/services/riskEngine.ts` for current version)

The backend should call these internally to aggregate data for `/profile/wallet` and `/profile/bets`. The frontend should **not** call these directly for profile data.

| Endpoint | Returns | Used by |
|---|---|---|
| `GET /vault-snapshot` | `{ totalAssets, activeTVL, lpShareValue, platformReserves, thresholdPercentage }` (raw integers) | `/profile/wallet` → vault + vaultHealth sections |
| `GET /my-bets/:wallet` | `BetTicket[]` with `{ ticketId, matchIds, amount, odds, status, isParlay, createdAt }` (raw integers) | `/profile/wallet` → activeBets + portfolio; `/profile/bets` → parlays |

**Scaling reference:**
- `amount` values are raw USDC with 6 decimals → divide by `1e6` for human-readable
- `odds` values are scaled ×1000 → divide by `1000` for decimal odds
- `totalAssets`, `activeTVL`, `lpShareValue`, `platformReserves` are raw integers → divide by `1e6`
- `thresholdPercentage` is already 0–100

---

## 5. Priority Matrix

"Status" below tracks **backend delivery**. Every row is already wired on the frontend — the
request functions exist in `src/lib/api.ts` / `src/services/riskEngine.ts` and are called on
page mount, with zod validation on the response. Nothing on this page is mocked.

| Priority | Endpoint | Why | Backend status |
|---|---|---|---|
| ~~P0~~ | Auth endpoints | Session management | ✅ Done |
| ~~P0~~ | `GET /profile/overview` | Display name / badge | ✅ Done |
| ~~P0~~ | `GET /profile/favorites` | Follows data | ✅ Done |
| ~~P0~~ | `PATCH /profile` | Edit display name | ✅ Done |
| **P0** | `GET /profile/wallet/:wallet` (risk engine) | Entire Wallet tab is empty without it | ⚠️ Needed |
| **P0** | `GET /profile/bets` | Entire Bets tab is empty without it | ⚠️ Needed |
| **P0** | Favorites mutations (§3.3) | Frontend calls all six `PUT`/`DELETE` paths for teams, matches **and** leagues | ⚠️ Needed |
| **P1** | `GET /profile/quests` | Career Growth Center renders whatever this returns; empty until the backend serves it | ⚠️ Needed |
| **P1** | `GET /profile/follows` | Hydrates followed teams/KOLs into the store. Note: KOL and topic follows have **no** mutation endpoint — toggling them is client-only state today | ⚠️ Needed |

---

## 6. Open Questions for Backend

1. **USDC balance in `/profile/wallet`:** Should the backend read the on-chain USDC balance for `cash.usdcBalance`, or should the frontend keep reading it via wagmi and the backend only provides everything else?
2. **Vault data per-user vs global:** The Risk Engine `/vault-snapshot` returns global vault data. Does the backend have access to per-user LP share balances, or should `vault.currentValue` and `vault.totalShares` be read from the user's on-chain gUSDC token balance?
3. **Favorites mutations:** Can you add the `PUT/DELETE` endpoints listed in §3.3? The frontend already calls them.
4. **Quest progress:** Are quests computed server-side from user activity, or stored as explicit records?
