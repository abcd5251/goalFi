# Demo video script (3:00 max)

Flagship: **Risk Engine Live**. Open on the Risk Room, within 10 seconds.

## Setup before recording

Localnet commands (from the README, "Run it locally"):

```bash
cd solana
solana-test-validator --reset --bpf-program 3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae target/deploy/goalfi_vault.so
# new terminal
solana airdrop 100 $(solana-keygen pubkey .keys/deployer.json) -u localhost
bun scripts/setup.ts
FLOW_BOT=1 bun keeper/keeper.ts      # oracle + gas station :8790 + labelled flow bot (see solana/keeper/README.md)
cd ../goalfi-frontend && bun run dev # http://127.0.0.1:8080/risk
```

Checklist:
- Let the flow bot run for 3 to 5 minutes first so the Risk Room already has several open matches and bets on the tape.
- Browser at desktop width (about 1440 px), `/risk` open. One tab, one second window sized like a phone for the bet slip (or the same window, `/match`).
- Demo Wallet already connected and funded (Vault, then *Get 1,000 test USDC*), so no wallet setup eats the clock.
- Pick the demo match in advance: one with an existing bet or two, so it has a visible worst-case cell. Know which side nets it (the "hedge" bet) and a stake large enough to be refused (the slip shows "Largest stake accepted now").
- If recording on devnet, the badge says DEVNET; on localnet it says SOLANA LOCALNET. Say which one it is.
- Keep the keeper terminal out of frame except when noted.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | **Risk Room** (`/risk`), full screen: KPI row, market rail, the 6x6 + tails score grid, red-line bar, "live" badge (websocket-triggered re-reads; the badge says "polling" if the socket is down). Cursor rests on the grid. | "This is a sportsbook's risk book, and it is public. Every cell is the house's profit or loss if the match ends with that score, read straight from a Solana account. Red is what the house pays, green is what it keeps. Live." |
| 0:10 | Point at the worst-case cell (outlined), then the red line bar: "Worst case -$X, red line $Y". | "The worst cell is the most the house can lose on this match. The orange line is the per-match limit the program enforces: pool size times a risk factor times time to kick-off. The program refuses any bet that crosses it, and also any bet that would push the book-wide total of worst cases past the pool." |
| 0:25 | Flow-bot bet lands: tape updates and cells flash. Point at the "Simulated flow" label on the tape. | "These small bets come from a labelled bot with test USDC, so the book is alive. They are real transactions, not an animation." |
| 0:35 | Click Match, pick Home Win, stake 50. Show the **Risk Preview** in the bet slip: NOW grid, AFTER YOUR BET grid, worst case before to after, verdict chip. | "Before I sign, the slip shows how my bet changes the house's book: the 39 states now, the 39 states after, the worst case, and whether the program will accept it. A TypeScript mirror of the program's math, so a few pre-checks such as odds age or the kickoff close are left to the program." |
| 0:55 | *Sign & Place Bet*. Receipt, then "view in Risk Room" link. | "One transaction: price from the on-chain board, risk check, book update and USDC transfer. Atomic." |
| 1:10 | Risk Room, same match: changed cells animate; worst case moves; tape shows the new bet with explorer link. | "There is my bet on the tape, and the matrix moved. No refresh, no admin panel. The book is the chain." |
| 1:25 | Back to the slip, pick the opposite side (Away). Chip: "Reduces house risk, always accepted". Worst case goes down. Place it. | "Now I bet the other side. The house's worst case goes down, so the program always accepts it. Opposite flow nets out inside the matrix." |
| 1:45 | Risk Room: capital efficiency panel ("capital freed by netting", gross liability vs locked after netting). | "This is computed from the on-chain bets, so it includes the labelled bot's flow: compared with reserving every ticket's max payout separately, the matrix locks only the sum of each match's worst case. That is a generous baseline, not a claim about other books." |
| 2:00 | New slip, big stake on the loaded side. Red chip: "Will be refused on-chain (RedLineExceeded 6014)", "Largest stake accepted now: X", tap *Use X*. | "A bet that would push the worst case past the red line is refused before I even sign. The slip tells me the largest stake the book accepts, and one tap fills it in." |
| 2:15 | Risk Room, click a score cell: **What if it ends...** panel: house P&L and loss waterfall (LP first loss, Platform Reserve, remaining LPs). Point at the "Simulation on live state" tag. | "Click any score to see what the house would make or lose, and how the loss would be absorbed: first the LPs' first-loss band, then the reserve, then LPs pro rata. This is a labelled simulation over live state." |
| 2:35 | **Vault** (LP view): TVL, NAV, utilisation, deposit then withdraw showing the utilisation-priced exit fee. | "LPs are the bank. They earn the margin, their per-match risk is capped at bet time by the red line and a book-wide cap, losses pass through the waterfall, and capital backing open bets cannot walk out. They can check all of it on-chain, per match, any time." |
| 2:50 | Return to Risk Room, wide shot. | "GoalFi: the sportsbook whose risk book you can watch, check and trust. Built on Solana because the risk check and the money move in the same instruction. Risk Engine Live." |

## Notes

- Total is 3:00. If a step runs long, cut the capital efficiency step (1:45) first, never the refused bet.
- Do not claim users, volume or partners. Everything shown is test USDC with a labelled bot.
- Backup if the chain is down: the Risk Room shows an offline state. Restart validator and keeper before recording; do not record on a stale state.
- Deployment URL: TBD (set when deployed; likely Vercel + devnet).
