# GoalFi Dev Reference

> **Note:** This file contains quick dev reference commands. The current Risk Engine version
> in use is defined in `src/services/riskEngine.ts`. Always check that file for the latest
> base URL before using these commands.

## Risk Engine Health Check

```bash
# Get profile wallet data
curl -s 'https://dev.goalfi.io/vault/v6/risk-engine/profile/overview?wallet=0xYOUR_WALLET_ADDRESS'

# Get profile bets
curl -s 'https://dev.goalfi.io/vault/v6/risk-engine/profile/bets?wallet=0xYOUR_WALLET_ADDRESS'
```

## Key Source Files

| File | Purpose |
|---|---|
| `src/services/riskEngine.ts` | Risk Engine API client (defines base URL) |
| `src/lib/auth.ts` | SIWE auth (`/auth/web3/nonce`, `/auth/web3/login`, `/auth/refresh`) |
| `src/lib/api.ts` | API querying functions & TypeScript interfaces |
| `src/store/useAppStore.ts` | Zustand global state |
| `src/App.tsx` | Route tree — `/` → `/feed`, `/match`, `/trade`, `/buzz`, `/profile`, `/playground`, 404 |
| `PROFILE_API_SPEC.md` | Profile page backend API spec |
| `API_SPEC.md` | Full REST API specification (carries the generated endpoint inventory) |
| `DEPLOYMENT.md` | EC2 deploy — **includes the REQUIRED manual Nginx compression step** |