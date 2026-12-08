# Demo video script (3:00 max)

Flagship: **Risk Engine Live**, four parts: Risk Room, bet-time risk preview, on-chain netting rebate ("the book prices its own risk"), Proof of Solvency. Open on the Risk Room within 10 seconds.

Every step below was rehearsed end to end on localnet. The numbers quoted (e.g. 3,953 → 4,651, +2.08 USDC) are from that run; live odds and TVL change, so read out what your screen shows.

## Setup before recording (≈10 minutes)

```bash
cd solana
cargo-build-sbf --tools-version v1.58 --arch v3 --manifest-path programs/goalfi_vault/Cargo.toml --sbf-out-dir target/deploy   # SBPF v3, see README
solana-test-validator --reset --bpf-program 3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae target/deploy/goalfi_vault.so
# new terminal
solana airdrop 100 $(solana-keygen pubkey .keys/deployer.json) -u localhost
bun scripts/setup.ts
FLOW_BOT=1 bun keeper/keeper.ts                # oracle + gas station :8790 + labelled flow bot
# new terminal
cd goalfi-frontend && bun run dev              # http://127.0.0.1:8080
```

1. **Let the flow bot run 3 to 5 minutes** so the Risk Room already has several matches with bets on the tape.
2. **Stage the demo match:** `bun scripts/stage-demo.ts` (in `solana/`).
   - It loads one match (kick-off 3h to 3 days away) to about 85% of its red line, using the flow bot's labelled wallet.
   - It prints the match, the links, the side that hedges and the side that will be refused.
   - Run it **at most ~30 minutes before recording**: λ tightens as kick-off approaches, so the red line slowly falls. Re-running is safe; it only tops the match back up to 85%.
   - Without this step neither shot works. On a fresh match a single bet cannot reach the red line, because the app caps a single bet's payout at about 5% of TVL while the red line is about 20%. A small hedge also frees too little of the line to show a visible rebate.
3. **Browser:** about 1440 px wide.
   - Connect the **Demo Wallet** (the *Connect wallet* button in the top bar).
   - On **Vault**, click *Get 1,000 test USDC* once. The two bets in the script use about 870 USDC.
4. **Second terminal:** in `solana/`, with `bun scripts/verify.ts` typed but not run.
5. **Do not run `bun scripts/demo.ts` after staging.** It doesn't touch real fixtures, but it moves TVL and NAV and therefore every red line. Run it before staging or after recording.
6. The badge says SOLANA LOCALNET on localnet and DEVNET on devnet. Say which one you are on.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00 | **Risk Room** `/risk?market=<staged id>`: KPI row, market rail, 6×6 + tails score grid, red-line bar, *live* badge. | "This is a sportsbook's risk book, and it is public. Every cell is the house's profit or loss if the match ends with that score, read straight from a Solana account. Red is what the house pays, green is what it keeps." |
| 0:12 | Worst-case cell (outlined); red-line bar at ~85%. Hover the formula `TVL × α × λ(kickoff)`. | "The worst cell is the most the house can lose on this match. The red line is pool size times a risk factor times time to kick-off: the same curves as GoalFi's production risk engine, now enforced by the program." |
| 0:25 | A flow-bot bet lands: cells flash, and the tape labels it **Simulated flow**. | "These small bets come from a clearly labelled bot with test USDC. They are real transactions, so the book is alive." |
| 0:35 | *Bet on <match>* → **Match** → the loaded side from `stage-demo.ts` (e.g. **Away Win**). **Type** a stake just above the limit in the drawer chip *"✕ Over this match's limit — max $368"* (e.g. 400). Don't press *Max*: it hits the per-bet payout cap and disables Continue. Then *Continue*. | "Before I sign, the slip runs the same risk check the program will run. This bet would take the worst case past the red line…" |
| 0:50 | Confirm screen, **Risk preview**: *"Will be refused on-chain (RedLineExceeded 6014)"*, the now→after matrices, *"Largest stake accepted now: 367.67"*. Click ***Use 367.67*** → *Sign & Place Bet* → **Bet Placed**: *"House worst case on this match: $3,952 → $4,651"*. | "…so the program would refuse it, and the slip tells me the largest stake the book accepts. I take it and sign once, and the worst case lands exactly on the red line: price, risk check, book update and USDC transfer in one transaction." |
| 1:10 | Same match, the **other side** (e.g. **Home Win**), stake **500**. Drawer chip: *"↓ Reduces house risk · netting rebate"*. Confirm screen: *"Reduces house risk — always accepted"*, worst case falling (e.g. $3,953 → $3,453), and the green box *"Netting rebate +0.32% on your profit · +2.08 USDC"*. Sign. | "Now the other side. This bet takes risk off the house, so the program pays me for it: a netting rebate of up to +1.5% on the profit, scaled by how much of the red line I free and clamped so the worst case can never go up. That rule is new on Solana: the book prices its own risk." |
| 1:35 | Receipt → *Watch it in the Risk Room*: the grid re-colours, and the tape shows the bet with worst case before → after. | "The bet event records exposure before and after, the red line, the rebate and the final payout. All of it is on-chain; none of it comes from our server." |
| 1:50 | Click a red score cell → **What if it ends…** waterfall: LP first loss 3%, then Platform Reserve, then LPs pro rata. | "Click any score to see what the house would make or lose and how a loss is absorbed: LP first loss, then the reserve, then LPs pro rata. A labelled simulation on live state." |
| 2:05 | Scroll to **Proof of solvency**: *"N/N invariants hold, recomputed in your browser from M accounts"*. | "You shouldn't have to trust this screen. This panel recomputes the book's invariants in your browser from raw accounts: every matrix replayed from every bet, locked capital equals the sum of worst cases, and the vault covers every obligation." |
| 2:20 | (If the panel shows *"1 position sits above today's red line (flagged, not a failure)"*, point at it.) | "That flag is the match we just filled to its line. λ tightens towards kick-off, so the line moves down under it. It isn't a failure: from here, any bet that adds risk to that match is refused." |
| 2:30 | **Terminal:** run `bun scripts/verify.ts`. Output ends with `✓ N/N invariants hold`, exit 0. | "Same code from a terminal, against any RPC: no UI, no keeper in the loop. Our tests tamper with a cell, hide a bet or shorten the vault, and each one turns a check red." |
| 2:45 | Return to the Risk Room, wide shot. | "GoalFi: the sportsbook that prices its own risk on-chain, and proves it is solvent. Real GoalFi data and prices, one cheap atomic instruction on Solana. Risk Engine Live." |

## If something goes wrong

- **The confirm screen shows "Within red line" instead of "Will be refused".** The match moved, through flow-bot bets or λ decay. Type a larger stake (still below the per-bet max in the drawer), or re-run `bun scripts/stage-demo.ts <matchId>`.
- ***Use X* then fails with 6014.** The red line fell a little between the preview and the signature. Press *Use* again and sign right away.
- **The hedge shows "Increases house risk".** You picked the loaded side. The hedge is the side `stage-demo.ts` printed as `hedge:`.
- **The Risk Room shows offline.** Restart the validator and keeper, run setup and stage again. Never record on a stale state.
- **Settlement is not in the 3-minute cut.** `settle_market` only works after kick-off (error 6020), so real upcoming fixtures can't be settled on camera. For a settlement and payout shot, record the tail of `bun scripts/demo.ts` separately (sandbox markets: settle, auto payout, *ALL GOOD*).

## Notes

- Total is 3:00. If a step runs long, cut the what-if (1:50) first. Never cut the refusal, the hedge or the solvency proof.
- Don't claim users, volume or partners. Everything is test USDC with a labelled bot.
- The solvency proof checks that on-chain accounts are consistent. It does not make the oracle trustless: the oracle key sets prices, kick-off and scores.
- If asked what is ported and what is new:
  - **Same as GoalFi's production engine:** the 39-state matrix, α/λ red line, parlay slicing weights, parlay payout cap (truncated at min(5% TVL, 50k)), loss waterfall and reserve tiers, exit-fee curve, and regular-time settlement.
  - **New on Solana:** the netting rebate, accepting hedges even above the line, the book-wide `locked ≤ TVL` check, and Proof of Solvency.
- Devnet program: `3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae` (addresses and transactions in README, "Devnet (live)"). The app URL is set once the frontend and keeper are hosted publicly.
