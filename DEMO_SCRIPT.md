# Demo video script (about 3 minutes)

**Before recording:**
- Run the validator, `setup.ts` and the keeper. Leave the keeper running so its log can be
  shown in a split terminal.
- Open the app in a phone-sized browser window.
- Start with the Demo Wallet disconnected.

| # | Time | On screen | Say |
|---|---|---|---|
| 1 | 0:00 | **Match** tab, tomorrow's fixtures | "GoalFi is a football prediction market. Every fixture, price and stat here is live from our data platform: API-Football, Pinnacle, Betfair, OpenAI, weather, highlights and ten newsrooms." |
| 2 | 0:20 | Open a match → **Analysis** (5D radar + AI summary) → **Market** | "Prices are Pinnacle de-vigged, re-vigged with our edge and capped at the Betfair lay. A keeper pushes them to an on-chain price board for every match." |
| 3 | 0:40 | Keeper terminal: `update odds x3 …`, `21 price boards pushed` | "That's the oracle: 21 real matches priced on Solana right now." |
| 4 | 0:50 | *Connect* → **Demo Wallet** → *Get 1,000 test USDC* | "No install needed. A burner wallet, sponsored gas and a test-USDC faucet get you in within ten seconds." |
| 5 | 1:05 | Pick Home Win → stake 50 → *Sign & Place Bet* → **Bet Placed** | "One transaction prices the bet from the on-chain board, books it into this match's 39-state exposure matrix, checks the red line and moves the USDC. The ticket ID is the bet's account address." |
| 6 | 1:25 | **Vault** → risk engine row for that match → *show matrix* heatmap | "This is the house's P&L in all 39 score states for the match: the risk engine from our production book, now running as program code." |
| 7 | 1:45 | Place the opposite side (Away) → worst case drops | "Opposite flow nets out, so the worst case falls. That's why the same TVL can carry far more volume than a naive pool." |
| 8 | 2:00 | Terminal: `bun scripts/demo.ts` → *refused with program error 6014* | "A bet that would push the match past TVL × α × λ(time to kick-off) is refused on-chain. Risk-reducing bets are always accepted." |
| 9 | 2:15 | Build a 3-leg parlay → *Confirm Parlay* → Profile shows it | "Parlay liability is sliced across each leg's matrix, and every leg's red line is checked in the same instruction." |
| 10 | 2:30 | **Vault** health tiles, loss waterfall, LP panel (deposit, then withdraw showing the fee) | "LPs earn the edge. Losses hit a 3% first-loss band, then the Platform Reserve with its water-level tiers, then LPs pro rata. Instant exits pay a utilisation-priced fee to the LPs who stay." |
| 11 | 2:50 | `demo.ts` tail: settlement + auto payout, *ALL GOOD* | "Settlement uses regular-time results and pays out automatically. A real book, a real risk engine and real data, all on Solana." |
