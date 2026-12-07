# Demo video script (3:00 max)

Flagship: **Risk Engine Live**, four parts: Risk Room, bet-time risk preview, on-chain netting rebate ("the book prices its own risk"), Proof of Solvency. Open on the Risk Room, within 10 seconds.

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
- Rebuild the `.so` from HEAD first (`anchor build`) so the rebate and the settle-after-kickoff rule are in the program you demo.
- Let the flow bot run for 3 to 5 minutes first so the Risk Room already has several open matches and bets on the tape.
- Browser at desktop width (about 1440 px), `/risk` open. Demo Wallet already connected and funded (Vault, then *Get 1,000 test USDC*).
- A second terminal window ready in `solana/` with `bun scripts/verify.ts` typed but not run.
- Pick the demo match in advance: one with an existing bet or two, so it has a visible worst-case cell. Know which side hedges it (the "hedge" bet) and a stake large enough to be refused.
- The rebate is small (at most +1.5% on profit) and is shown as "Netting rebate +x.xx%" in the preview. Rehearse so the hedge you pick frees enough of the red line to show a visible percentage.
- If recording on devnet, the badge says DEVNET; on localnet it says SOLANA LOCALNET. Say which one it is.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | **Risk Room** (`/risk`): KPI row, market rail, 6x6 + tails score grid, red-line bar, live badge. Cursor on the grid. | "This is a sportsbook's risk book, and it is public. Every cell is the house's profit or loss if the match ends with that score, read straight from a Solana account. Red is what the house pays, green is what it keeps." |
| 0:12 | Worst-case cell (outlined), red-line bar. | "The worst cell is the most the house can lose on this match. The program refuses any bet that crosses the red line: pool size times a risk factor times time to kick-off." |
| 0:25 | Flow-bot bet lands, cells flash, "Simulated flow" label on the tape. | "These small bets come from a labelled bot with test USDC. Real transactions, so the book is alive." |
| 0:35 | Match, Home Win (the side the book is long on), stake 50. Risk Preview: now vs after matrix, worst case, verdict. Sign & Place. | "Before I sign, the slip shows how my bet changes the house's book and whether the program accepts it. One transaction: price, risk check, book update, USDC transfer." |
| 0:55 | Risk Room: cells animate, bet on the tape. Slip again, opposite side (Away, the hedge). Preview chip "Reduces house risk" and the green **Netting rebate +x.xx%** box, worst case going down. Place it. | "Now I bet the other side. This bet takes risk off the house, so the program pays me for it: a netting rebate, up to plus 1.5 percent on the profit, scaled by how much of the red line I free. It is clamped so the worst case can never go up. The book prices its own risk." |
| 1:25 | Receipt / Risk Room tape: the hedge bet with worst case before to after. | "The bet event records exposure before and after, the red line, the rebate and the final payout. All on-chain, none of it from our server." |
| 1:40 | New slip, big stake on the loaded side. Red chip "Will be refused on-chain (RedLineExceeded 6014)", "Largest stake accepted now: X", *Use X*. | "A bet that would push the worst case past the red line is refused before I sign, and the slip tells me the largest stake the book accepts." |
| 1:55 | Risk Room: click a score cell, **What if it ends...** waterfall. | "Click any score to see what the house would make or lose and how the loss is absorbed: LP first loss, then the reserve, then LPs pro rata. A labelled simulation on live state." |
| 2:10 | Scroll to the **Proof of solvency** panel: "N/N invariants hold, recomputed in your browser" (the count depends on the book: 9 book-wide checks plus 3-4 per market, including the parlay carry). Point at the book-wide checks (locked = sum of worst cases, vault covers obligations). | "You should not have to trust this screen. This panel recomputes the book's invariants in your browser from raw accounts: every matrix replayed from every bet, locked capital equals the sum of worst cases, the vault covers every obligation. 104 out of 104 hold." |
| 2:30 | **Terminal**: `bun scripts/verify.ts`, output ends with `N/N invariants hold`, exit 0. | "Same code, from a terminal, against any RPC. No UI, no keeper in the loop. Our tests tamper with a cell, hide a bet, shorten the vault, and each one turns a check red." |
| 2:45 | Return to Risk Room, wide shot. | "GoalFi: the sportsbook that prices its own risk on-chain, and proves it is solvent. One cheap atomic instruction on Solana. Risk Engine Live." |

## Notes

- Total is 3:00. If a step runs long, cut the what-if (1:55) first, never the hedge bet or the solvency proof.
- Do not claim users, volume or partners. Everything is test USDC with a labelled bot. The solvency proof checks consistency of on-chain accounts; say it does not make the oracle trustless.
- The count 104 depends on how many markets and bets exist on your localnet; say the number the screen shows.
- Backup if the chain is down: the Risk Room shows an offline state. Restart validator and keeper before recording; do not record on a stale state.
- Deployment URL: TBD (set when deployed).
