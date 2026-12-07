# GoalFi: Risk Engine Live (submission)

Solana Perps and Prediction Markets hackathon. Deadline 8 Dec 2026, 16:00 ET.
Branch `hackathon/risk-engine-live`. Program id `3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae`.

| | |
|---|---|
| Live demo URL | **TBD** (teammate deploys; likely Vercel + devnet) |
| Demo video | TBD |
| Repo | this repository |
| Cluster | localnet verified; devnet deploy pending |

## Tagline

The sportsbook whose risk book is public.

## One-sentence pitch

GoalFi is a football betting pool on Solana where the house's worst-case loss on every match lives in a public account, every bet is checked against it in the same transaction that moves the money, and anyone can watch it move live.

## Submission description (under 250 words)

GoalFi is a football prediction market where players bet singles and parlays against a USDC house pool funded by LPs. The hard part of any house-run book is risk: what is the most the house can lose on a match, and who decides when to stop taking bets? Today that answer is private.

GoalFi puts it on-chain. Each match keeps a 39-state exposure matrix (36 exact scores plus 3 tail buckets) in one Solana account. Every bet updates it and is refused if the match's worst case would pass a red line of TVL x alpha x lambda(time to kick-off). Opposite bets net out, so the pool locks less capital. Risk-increasing bets must also keep the book-wide total of per-match worst cases within TVL (`locked_after <= tvl`).

For the hackathon we built Risk Engine Live on top of the existing GoalFi on Solana program: (1) a Risk Room page that renders the live matrix, red line, a netting metric (vs. reserving every ticket's max payout separately; flow-bot bets included), a labelled what-if settlement through the loss waterfall, and a bet tape; (2) a bet-slip risk preview that shows, before signing, how your bet moves the house's worst case and whether the program will accept it, using a TypeScript mirror of the program's math (unit-tested; it skips the pause, status, kickoff-close and odds-age checks); (3) a labelled flow bot that places small real test-USDC bets so the book is alive; plus a deployable keeper with a rate-limited gas station.

A teammate wrote the base program, keeper and app; our additions are listed separately. All volume shown is test USDC and labelled simulated flow.

## Problem

Who has it: bettors and the LPs who would underwrite them.

- Bettors on small football matches get thin or no liquidity at order-book prediction markets, or get limited and banned by traditional books once they win.
- Anyone who provides liquidity to a house pool today cannot see or verify how much of their capital a single match can lose. Limits are set by an opaque risk desk.
- On-chain AMMs and pools usually treat each outcome in isolation, so they either over-reserve capital or leave correlated exposure unchecked.

## Why existing solutions fall short

Positioning only. We have not benchmarked these products and the landscape notes in `RESEARCH.md` are from general knowledge, not verified this session.

- Order-book markets (Polymarket-style, peer-to-peer exchanges): need a counterparty on the other side of every bet. On a mid-table league match that often means no fill or a wide spread.
- Traditional sportsbooks: the house takes the risk but the risk rules are private and discretionary.
- Simple pools: LPs pay winners with no per-match exposure model, so limits are either crude or absent.

## Unique insight

A football match has a small, finite outcome space that matters for risk: the exact score. Track the house's profit or loss for every score in a fixed array of 39 numbers and you get three things almost for free: the true worst case (min of the array), netting of opposite bets, and a bet-time preview that is just an array add. That array is small enough to live in an account and be updated inside every bet. The risk book stops being a back-office spreadsheet and becomes shared, checkable state.

## Built before the hackathon vs during

Please read this carefully; the owner must confirm the first column before submitting.

**Existing base (written by a teammate, git history).** The commit `8f5aa6a` "GoalFi on Solana" (author Allen Chu) and its parent `99aa85d` "add frontend structure" are the base this branch extends. Both are dated 7 Dec 2026 in git (15:43 and 13:28 +0800), which is inside the hackathon window dates we assumed, so the git date alone does not prove the base predates the hackathon. OWNER TO CONFIRM the exact start date and whether this base counts as pre-existing work. The base contains: the Anchor program (vault, LP shares, markets and price boards, singles, parlays, settlement, void, claim, 39-state matrix, red line, waterfall, exit fee), the Codama TypeScript client and SDK, the first keeper (oracle, settlement, gas station), `demo.ts`, the GoalFi frontend moved to Solana, and the Vault page with a hidden matrix heatmap. The GoalFi data API and pricing engine are a separate production system; their code is not used here.

**Added on this branch (key commits after the base, all dated 7 Dec 2026; run `git log --oneline origin/main..HEAD` for the full list, which also includes later UI, program-hardening and restore commits):**

| Commit | What |
|---|---|
| `ecfc839` | Risk Room page (`/risk`): live market rail, 6x6 + tails score grid with change animation, KPI row, red-line bar, capital efficiency, what-if settlement and waterfall, bet tape, offline and loading states; `useRiskBook` hook; TS math mirror additions (`risk.ts`); frontend audit, research and plan docs; before/after screenshots |
| `fca80a9` | Bet-slip risk preview (`RiskPreviewPanel`, `useRiskPreview`): now/after matrices, worst case before to after, red-line gauge, verdict chip, "largest stake accepted" helper; `risk.test.ts` (350 lines); fix: away-handicap line was sent incorrectly to the program |
| `2052835` | Temporary program-id change and localnet setup check (the id change was later reverted in `6b8416c`; the program id is the original `3YGNQXeg…`) |
| `5bb34c2` | Labelled flow bot (`flowbot.ts`, `flowbots.json`), deployable keeper (env config, `/health`, rate-limited gas station, CORS), keeper README |

Still to do at time of writing (from `PLAN.md`): devnet deploy, public demo URL, Solflare and Phantom manual test.

## Why Solana

- **Atomic risk and money.** The matrix update, red-line check, parlay slicing and USDC transfer are one instruction. There is no off-chain signer on the risk check. Prices are not trustless: the keeper key pushes them (`update_odds`) and the staleness bound is `max_odds_age` = 1800 s (30 min) as set in `setup.ts`.
- **One account per match.** Each match's matrix is its own account, so bets on different matches do not contend for write locks.
- **Cheap per-bet state.** Writing 39 numbers on every bet and re-pricing every match every minute costs a fraction of a cent. That is what makes a live public risk book practical.
- **Real-time reads.** The Risk Room reads program accounts directly with no custom indexer: a websocket `programNotifications` subscription triggers a debounced full re-read (`getProgramAccounts` for Markets and Bets), and it falls back to polling every 3 s when the socket is down. Events are emitted but not consumed. Re-read cost grows with the number of accounts.
- **Onboarding.** Wallet Standard (Phantom, Solflare) or a browser Demo Wallet with sponsored gas and a test-USDC faucet.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Frontend (goalfi-frontend)"]
    RR["Risk Room /risk"]
    BS["Bet slip + risk preview"]
    VT["Vault (LP)"]
  end
  subgraph Program["goalfi_vault program"]
    V["Vault account<br/>TVL, reserve, LP shares"]
    M["Market account (per match)<br/>39-state matrix + price board"]
    B["Bet account (per ticket)"]
  end
  K["Keeper / oracle<br/>prices, settle, void, crank claims"]
  GS["Gas station (rate limited)"]
  FB["Flow bot (labelled)<br/>small real test-USDC bets"]
  API["GoalFi data API<br/>fixtures, de-vigged prices, results"]

  RR -- "read accounts (ws-triggered re-read, poll fallback)" --> M
  RR -- "read" --> V
  RR -- "read tape" --> B
  BS -- "preview: same math as program" --> M
  BS -- "place_bet / place_parlay (signed)" --> M
  M --> B
  M <--> V
  VT -- "deposit / withdraw" --> V
  API --> K
  K -- "update_odds, settle, void, claim" --> M
  GS -- "SOL for Demo Wallets" --> BS
  FB -- "place_bet / parlay" --> M
```

## Technical explanation for non-engineers

Think of each football match as a grid of every plausible final score: 0-0, 1-0, 2-1 and so on, up to 5-5, plus three "more than five goals" buckets. For each box, the grid holds one number: how much money the house ends up up or down if the match finishes with that exact score.

When you bet on Home Win with 50 USDC, every box where the home team wins gets a "house pays" amount, and every other box gets "house keeps 50". The worst box on the grid is the most the house can lose on that match. The program has a limit for that worst box, which depends on how big the pool is and how close kick-off is. If your bet would push the worst box past the limit, the program says no. If your bet pulls the worst box back up (because you bet the other side of what others bet), it always says yes.

Because the grid sits on-chain, the app can show you the same grid, before you sign, with your bet added. That is the risk preview. The Risk Room simply draws the real grid and refreshes it. The what-if panel picks one box and shows who would absorb the loss: first a slice of the LPs' money, then the platform's reserve, then the rest of the LPs. That panel is a simulation; nothing is settled until the match is over.

## 30-second pitch

"Every sportsbook has a risk desk you cannot see. GoalFi puts the risk desk on Solana. For each match, one account holds the house's profit or loss for every possible score. Every bet updates it in the same transaction that moves the money, and the program refuses any bet that would break the limit. So LPs can see exactly what they are exposed to, and you can see, before you sign, how your bet changes the house's worst case. Open the Risk Room and watch it move live. That is not a dashboard on top of a book. The book is the dashboard."

## 90-second pitch

"If you want to bet on a Tuesday night football match, prediction markets often have nobody to take the other side. A traditional bookmaker will, but you cannot see how they manage risk, and they limit you if you win. If you want to be the bookmaker, as an LP, you cannot see how much of your money one match can lose.

GoalFi fixes the visibility problem. For every match we keep a 39-state exposure matrix on-chain: the house's profit or loss for each exact score, plus three tail buckets. Every bet updates the matrix and is checked against a red line, pool size times a risk factor times time to kick-off, in the same instruction that moves the USDC. Opposite bets net out, so the pool locks less capital than if each bet were reserved separately. The Risk Room shows a netting metric from real on-chain state, live, measured against reserving every ticket's max payout separately (a deliberately generous baseline, flow-bot bets included).

For this hackathon we built what makes that visible. The Risk Room draws the live matrix, the red line, the netting metric, and a bet tape. Click any score for a labelled what-if through the loss waterfall: LP first loss, then reserve, then everyone pro rata. In the bet slip, before you sign, you see how your bet moves the house's worst case, and whether the program will accept it. If not, it tells you the largest stake that would pass. A labelled flow bot places small real test-USDC bets so the book is alive.

This works on Solana because the risk check and the transfer are one cheap atomic instruction, and each match is its own account so books run in parallel. GoalFi is the sportsbook whose risk book you can watch, check and trust."

## Judge FAQ

**1. Is this a real product or a demo?** Honest answer: a working end-to-end prototype on test USDC. The program, keeper, app and risk engine work end to end on localnet; the devnet deployment and public URL are pending (TBD). We have no users and no volume, and the flow bot's bets are labelled as simulated. The "real user and problem" is the LP who cannot see per-match exposure and the bettor who lacks liquidity on small matches; we have not validated demand with real users.

**2. The oracle is centralised. Why trust it?** Today, the keeper's key sets prices and results, so the oracle is a trusted party. What is bounded: the program refuses a stale price (`OddsStale`), prices come with an odds floor the bettor sets (`OddsMoved`), and the red line limits what a bad price can cost in a single match. The staleness window is `max_odds_age` = 1800 s (`setup.ts`). What is not solved: the same key also posts final scores and can move `kickoff`, so a malicious or compromised oracle can settle any market with any score and drain up to about TVL across matches (TEST_REPORT finding 3). The red line does not bound that. The path forward is multiple oracle signers, a dispute window on settlement, and result data from more than one provider. We do not claim that today.

**3. Why not an order book?** Order books need a counterparty for every bet. On small football matches liquidity is thin, so many bets would not fill. A pool gives instant fill at a quoted price; the cost is that someone (LPs) holds the risk. Our answer to that cost is the exposure matrix and red line: bounded, visible risk. We are not claiming a pool is better in every case, only for long-tail matches.

**4. What stops LPs from losing everything?** The program refuses any risk-increasing bet that would push one match's worst case past its red line (TVL x alpha x lambda) or the book-wide total of worst cases past TVL (`locked_after <= tvl`, where `tvl` = LP equity + reserve), and a parlay payout is capped at min(5% TVL, 50k USDC). Caveats: parlay liability is booked as slices in each leg's match and released when that match settles while the parlay is still open, so outstanding parlay liability can exceed TVL (TEST_REPORT finding 2); and a wrong oracle score can settle against the pool (finding 3). So this is a bounded-at-bet-time check, not a guarantee. Losses go through a waterfall: first-loss band (3% of equity), then the platform reserve, then LPs pro rata. The waterfall runs per settlement event, so the first-loss band and reserve cap restart on each event; it protects against single large losses, not cumulative drawdown. LPs can still lose money. The Risk Room shows the sum of worst cases (Open liability) against TVL. We have not run a full portfolio stress simulation.

**5. Is it legal? Regulatory?** Not solved. Real-money sports betting is licensed and restricted in most jurisdictions. This prototype uses test USDC on a test network and is not offered to the public as a betting service. Any production launch would need licensing and geo-restrictions or a partnership with a licensed operator. We have not taken legal advice.

**6. What if the keeper dies?** Prices go stale and the program stops accepting bets on those markets (`OddsStale`). Existing bets are safe, and `claim` is permissionless. Settlement and voiding would wait for the keeper (or a replacement oracle key). The keeper exposes `/health`, which reports 503 if no cycle finished in about three intervals. There is no automatic failover yet.

**7. How is the matrix size bounded?** It is a fixed array of 39 signed integers per `Market` account, so the account size is constant regardless of the number of bets. Update cost is constant per bet. The tail buckets (any score above 5 goals, split by home, away, draw) are treated as winning for the bettor whenever any score inside them could win, which is the house-worst case, so the approximation errs conservative. One side effect: a bet on a very high-scoring outcome looks worse than it is.

**8. How are parlays handled? What about correlation?** Parlay legs must be on different matches (the program returns `SameMatch` otherwise), so we avoid correlation within a single match by construction. The liability of a parlay is spread across its legs' matrices with fixed weights, and every leg's red line is checked in the same transaction. This is an allocation rule, not a correlation model: correlation across different matches (for example two league games affected by the same event) is not modelled.

**9. Is the preview exactly what the program does?** The preview uses a TypeScript mirror of the program's integer math. It is covered by unit tests (`risk.test.ts`, `solanaRiskSettlement.test.ts`). `demo.ts` only checks that the TS max-loss of the stored matrix equals the program's stored `max_loss`; the preview-versus-program prediction was verified by four manual spot-checks (E2E_LOCALNET). The preview does not model `paused`, market status, the 60 s pre-kickoff close or the odds-age check, so it can show green and the program can still refuse (for example `OddsStale` or `MarketClosed`). The state can still change between preview and signing (someone else's bet lands), so the preview is a prediction about the current state. The slip also sets a minimum-odds guard.

**10. Is the Risk Room data real or mocked?** The matrices, TVL, red lines, reserve and bets come from on-chain accounts. The match names come from the GoalFi data API. Two things are labelled: the what-if settlement is a simulation over real state; bets from the flow bot are labelled "Simulated flow" and use test USDC. Screenshots in `docs/hackathon/screenshots/after/` are from localnet.

**11. Why is the bot there? Isn't that faking volume?** The bot exists so a judge opening the app sees a live book instead of an empty one. It is labelled in the UI and in `flowbots.json`, places small bets with test USDC, is capped per bot per day, and we do not quote its bets as users or volume anywhere. Disclosure: the bot is configured (`FLOW_NET_PCT`, default 50) to pick risk-reducing bets about half the time (`flowbot.ts`), so the netting metric shown live partly reflects the bot's behaviour.

**12. What would you build next?** Multi-signer oracle with dispute window, portfolio-level exposure cap, a historical risk and NAV chart, mainnet-grade audit, and real-money readiness only with a licensed partner.

## Known limitations

- Devnet deploy and public URL not done at time of writing. Screenshots are localnet.
- Test USDC only. No real-money path and no legal clearance.
- Single trusted oracle key (prices, kickoff, results; `max_odds_age` = 1800 s). No dispute mechanism.
- Per-match red lines and a book-wide `locked <= tvl` cap are enforced at bet time. Caveats: parlay liability is sliced per leg and released as each leg's match settles, and `tvl` includes the reserve. The oracle can post any score, so the cap does not bound oracle abuse.
- Parlays: different matches only; no cross-match correlation model.
- Tail buckets are conservative approximations.
- The what-if panel is a simulation, and previews can go stale between preview and signing.
- Risk Room updates are a websocket trigger plus a full account re-read (3 s polling fallback), not event streaming and not an indexer; events are not consumed.
- No external audit of the program. Not tested at scale; no benchmarks claimed.
- Wallet support: Demo Wallet tested; Phantom and Solflare via Wallet Standard but manually unverified on this branch.
- Frontend audit findings (two betting entry points, no deep link for match detail, lint warnings) are not all closed; see `AUDIT_FRONTEND.md`.
