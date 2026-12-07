# Scorecard (self-assessed)

Scale 0-10 per criterion, weighted to 100. Three columns:

- **Start**: our estimate of the state in `AUDIT_FRONTEND.md` (before any hackathon work). Nobody scored this at the time; it is reconstructed from the audit findings.
- **Judge, first impression**: the two simulated judge reviews at `6b8416c` ([UX](JUDGE_REVIEW_UX.md), [Tech](JUDGE_REVIEW_TECH.md)), mapped onto these criteria by us. The reviews used different dimensions, so the mapping is approximate.
- **Now**: our own re-assessment at HEAD after the netting rebate, Proof of Solvency and the UX fixes. **No independent re-review has been run**, so treat these as optimistic until one is.

| Criterion | Weight | Start | Judge, first impression | Now |
|---|---|---|---|---|
| Innovation | 25 | 4 | 7 (UX judge 8, Tech judge 6.5) | 8 |
| Usefulness | 15 | 4 | 4 (UX judge "adoption potential") | 5 |
| UI/UX | 20 | 3 | 6 (UX judge UI/UX 6, first-timer 5) | 7 |
| Technical / Solana | 20 | 5 | 6.5 (Tech judge technical depth 6.5, Solana-nativeness 5.5) | 7.5 |
| Reliability / security | 10 | 4 | 5 (Tech judge security 5, credibility 5.5) | 6 |
| Presentation | 10 | 3 | 5 (our reading of the docs and demo quality 6) | 5 |
| **Weighted total /100** | 100 | **39** | **58.5** | **67.5** |

Arithmetic: sum of weight x score / 10. Start 1.00+0.60+0.60+1.00+0.40+0.30 = 3.90. First impression 1.75+0.60+1.20+1.30+0.50+0.50 = 5.85. Now 2.00+0.75+1.40+1.50+0.60+0.50 = 6.75.

## Evidence for the current scores

**Innovation 4 -> 7 -> 8.** Start: the matrix was hidden behind a click and the bet-preview math was unused in the UI (AUDIT issues 1 and 2). First impression: the public, bet-time-enforced matrix; but the Tech judge noted "nothing on-chain was added for the hackathon" and the novelty was a dashboard. Now: the program itself prices risk (netting rebate, `math.rs` `netting_rebate`, `rebate_headroom`; `cargo test` `prop_rebate_never_increases_max_loss`, `rebate_hedge_gets_improved_payout`) and the book is verifiable (`solvency.ts`). The Tech judge's own list called these the "unmistakably novel" pieces and the "stretch" mechanism. Caveat: the rebate is capped at +1.5% on profit, so it is a mechanism demonstration, not a large economic effect.

**Usefulness 4 -> 4 -> 5.** Unchanged problem statement (LPs and bettors on small matches); no real users, no demand validation. Slight gain: an LP can now verify the vault covers obligations (`solvency-desktop.png`). The UX judge's complaint that nothing shows why an LP would deposit (no APR, NAV chart) is not fixed beyond the plain-language "LP case" copy in `baf4ca3`.

**UI/UX 3 -> 6 -> 7.** Start: a 430 px phone column on desktop, no chain-offline states (`screenshots/before/`, AUDIT issues 3 and 4). Now: desktop shell and Risk Room (`after/risk-desktop.png`, `risk-desktop-whatif.png`, `risk-mobile.png`), offline states (`risk-desktop-offline.png`, `risk-mobile-offline.png`), preview in the slip (`e2e-03-preview-desktop.png`, `e2e-08-refused-desktop.png`), solvency panel (`solvency-desktop.png`, `solvency-mobile.png`), and the fixes in `baf4ca3` for most of the UX judge's top 5 (banner, market jump, mobile landing and nav, overlay bleed-through, KPI wording). Not re-walked by a reviewer after those fixes. The rebate box in the preview (`RiskPreviewPanel.tsx`, `data-testid="netting-rebate"`) has no dedicated screenshot yet; `betslip-hedge-*.png` predate it.

**Technical / Solana 5 -> 6.5 -> 7.5.** Evidence: `cargo test` 22 passed (was 18 at the first review; 4 new rebate tests); `bunx vitest run src/solana` 47 passed (36 in `risk.test.ts`, 11 in `solvency.test.ts`); localnet `demo.ts` green with rebate and pre-kickoff settle refusal (error 6020); `bun scripts/verify.ts` 104/104 on a 25-market, 48-bet book (TEST_REPORT "Proof of Solvency"); events with exposure deltas; hardening (`max_odds_age` 60..3600, `reserve_share_bps <= 10000`, settle after kickoff). Held back by: no instruction-level Rust tests, events not consumed by the app (full `getProgramAccounts` re-read), preview was a TS mirror rather than `simulateTransaction` (now fixed on `hackathon/next-priorities`: the slip simulates the exact transaction and the program's verdict wins), no CPI or composability.

**Reliability / security 4 -> 5 -> 6.** Fixed: LP share-inflation dust guard (finding 1), settle-before-kickoff, bounded oracle staleness, reserve bound. Fixed on `hackathon/next-priorities`: parlay lock caveat (finding 2, parlay carry), oracle reopening a closed market (6021). Still open: oracle can post any score and move `kickoff` (finding 3), admin pause, JIT LP (5). Internal review only, not an audit (TEST_REPORT).

**Presentation 3 -> 5 -> 5.** Docs are detailed and claims were aligned with code (`ef59583`); a 3:00 script exists. No change in score because there is still no demo video and no public URL.

## Remaining weaknesses (these cap the score)

1. **No public URL.** Devnet deploy and hosting are pending (owner). All screenshots and test numbers are localnet. Judges who cannot open it cannot score "working end to end".
2. **No demo video** recorded yet.
3. **Centralised oracle.** One key sets prices, `kickoff` and final scores; no dispute window. Since `hackathon/next-priorities` it can no longer move `kickoff` later once betting has closed (6021). A compromised key can settle any market with any score (TEST_REPORT finding 3). The solvency proof does not help here: it checks the accounts are consistent, not that the inputs are true.
4. ~~**Parlay lock caveat.**~~ Fixed: parlay liability on a settled leg is carried in `parlay_carry` inside `locked` until the parlay resolves (TEST_REPORT "Parlay carry and oracle kickoff lock"). Open parlays whose legs already lost stay locked until the keeper cranks them.
5. **Empty reserve at launch.** The platform reserve fills from 40% of house profit, so at launch the waterfall's reserve tier is empty (UX judge saw "Reserve health 0.0%"; copy was changed in `baf4ca3` but the economics are unchanged). LP NAV in the judge's run was 0.9971 with negative realised P&L, which does not argue for depositing.
6. **Rebate is small and unproven economically.** Max +1.5% on profit; the safety bound is tested, the economics (wash trading, LP cost) are only argued informally in SUBMISSION FAQ 12.
7. **Base-work ambiguity.** The program, keeper and base app are a teammate's commit dated inside the hackathon window; the owner must confirm how it counts (SUBMISSION "Built before").
8. **Unverified on real wallets.** Phantom and Solflare via Wallet Standard are untested on this branch.
9. **Flow-bot dependence.** The live book looks active because of a labelled bot configured to hedge about half the time; it also depends on the keeper staying up (all markets go `OddsStale` after 30 minutes without it).
