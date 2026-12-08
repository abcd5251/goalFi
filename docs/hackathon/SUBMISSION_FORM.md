# Submission form: Project Info (step 1 of 5)

Paste each block into the matching field. Character counts were checked against the form limits.

---

## Project Name

```
GoalFi: The Sportsbook With Nothing to Hide
```

---

## Short Description (max 280)

```
Every sportsbook hides its risk desk. GoalFi puts it on Solana. Bet on any football match, see exactly how much the house can lose, get paid for bets that balance the book, and verify it's solvent yourself. Live on devnet.
```

---

## Full Description (Markdown, max 5000)

```markdown
> **Every sportsbook has a risk desk you can't see. GoalFi puts it on-chain.**

🔗 **Try it:** https://goalfi.fulinlabs.com (devnet, one click, no wallet or SOL needed)
📦 **Program:** `3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae` · **Repo:** https://github.com/abcd5251/goalFi

## ✅ Proof it works on-chain (Solana devnet)

- **Program:** [3YGNQXeg…Fae](https://explorer.solana.com/address/3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae?cluster=devnet)
- **Vault:** [8Yg7TLNh…zpY](https://explorer.solana.com/address/8Yg7TLNhp1gYW3JzWqBVPrsF4EVSzNJUUvJhWcurpzpY?cluster=devnet)
- **A placed bet:** [tx 2gRWYHki…](https://explorer.solana.com/tx/2gRWYHkiP6oLJyrWmHL5paAsfyN64TEFbrugobbV45aVnwQFWYscSioap2HFDvB2o57qfDPrgaVfeFmbqFmv6gGN?cluster=devnet)
- **Keeper pushing live odds:** [oracle 36wcpebT…](https://explorer.solana.com/address/36wcpebT2ZBheWbgeaF9dgRWW8Q21vqq2T3dxks3xAjr?cluster=devnet)
- 🎥 **Demo video:** https://youtu.be/VXUSlwCg2vQ

## The problem

- **Bettors:** want to bet on a Tuesday-night match? Prediction markets often have nobody on the other side.
- **Bookmakers** will take the bet, but their risk rules are a black box, and they ban you when you win.
- **LPs** who fund a betting pool can't see how much one match could cost them.

## The idea

A football match ends in one score. So we track **how much the house wins or loses at every possible score** (0-0 to 5-5, plus 3 tail buckets): 39 numbers in one Solana account per match.

That tiny grid unlocks everything:

### 🛡️ The house can't over-bet itself
Every bet updates the grid **in the same transaction that moves the money**. If a bet would push the worst-case loss past a **red line** (scaled by pool size and time to kick-off), the program refuses it. No off-chain risk desk and no admin override.

### 🤝 Bets that balance the book get paid
If your bet **reduces** the house's risk, the program gives you up to **+1.5% extra on your profit**, automatically and on-chain. The book literally pays you to take risk off it. Opposite bets also net out, so the same pool can take far more volume than a pool that reserves every payout in full.

### 🔍 Don't trust us, verify
**Proof of Solvency** rebuilds every grid from every bet, straight from raw accounts, and checks that the vault can pay everyone. Run it in the app or with one command:
`bun scripts/verify.ts` → **✓ 68/68 invariants hold** on the live devnet book.

### 🏦 A real LP pool, not a toy
LPs earn the house edge through gUSDC shares. Losses hit a layered waterfall: a 3% LP first-loss band, then a Platform Reserve, then the remaining LPs pro rata. 40% of profits refill the reserve. Exit fees rise as more capital is at risk, and they go to the LPs who stay. Parlays spread their risk across every leg's match.

## Real odds, real matches

This is not a mock fixture list. Everything comes from the production **GoalFi data platform**:
- ⚽ **API-Football**: 14 leagues, live events, stats, lineups, injuries, H2H
- 📈 **Pinnacle** sharp odds, de-vigged into fair prices
- 🧱 **Betfair Exchange** lay prices cap every quote, so we're never worse than the exchange
- 🌦️ Weather, 10 news feeds, highlights and AI match briefings

The keeper pushes prices to each match's **on-chain price board**. Bets read only from that board, and stale prices are refused.

## Try it in 60 seconds

1. Open the demo → **Demo Wallet**. Gas is sponsored and the faucet gives you test USDC.
2. Open the **Risk Room** and watch the house's risk grid move live as bets arrive.
3. Place a bet. **Before you sign**, see exactly how it changes the house's risk.
   - Bet the balancing side → see your **rebate**.
   - Bet too big → the program **refuses** and suggests the largest stake it will accept.
4. Open **Proof of Solvency** and watch the book verify itself.

## Why only on Solana

- ⚡ **One instruction does it all:** risk check, rebate and USDC transfer, with no off-chain signer. Our EVM version needed a server to sign every quote.
- 🧩 **One account per match:** bets on different matches never block each other.
- 💸 **Pennies to run:** updating 39 numbers per bet and re-pricing every match costs fractions of a cent, which is what makes a live, public risk book possible.

## Built with

Anchor 1.1 (SBPF v3, live on devnet) · integer-only Rust risk engine (22 tests) · @solana/kit 8 + Codama · React/Vite · Bun keeper (oracle, settlement, payout crank, gas station) · labelled flow bots that keep the book alive.

## Honest limits

One trusted oracle key posts prices and results today. It is bounded by staleness checks, slippage floors and the red line, but it is not trustless. Next: multiple oracle signers, a settlement dispute window and multi-source results. Test USDC only, with no real users yet.
```
