# GoalFi Vault: security review and test report

Scope: `solana/programs/goalfi_vault/src/{lib.rs,math.rs}` on branch `hackathon/risk-engine-live`.
Method: manual line-by-line review plus unit and property tests. This is a hackathon-grade
internal review by one reviewer, NOT an audit. No fuzzing against a live validator, no formal
verification, no review of the Codama client or keeper. The fix below is in source; check
the `.so` timestamp against `lib.rs`/`math.rs` before assuming a given localnet runs it.

Line numbers refer to the source after the fix.

## Findings

| # | Severity | Location | Description | Status |
|---|----------|----------|-------------|--------|
| 1 | High (for a fresh pool) | lib.rs `withdraw` ~L147-160, math.rs `withdraw_leaves_valid_supply` | First-depositor / share-inflation attack. An LP could burn down to 1 base unit of share supply, donate USDC directly to the vault token account (counted in `lp_equity`), and the next depositor's shares round down to about 1. In the unit-test model a 1,999 USDC depositor lost about 25% of their deposit to the attacker. | Fixed: a withdrawal may not leave a non-zero supply below 1 share (1e6 units). Interface unchanged. Tests: `inflation_attack_is_blocked_by_dust_guard`. Side effect: if total supply is under 1 share, only a full exit is allowed. |
| 2 | High (economic) | lib.rs `settle_market` ~L253 / `void_market` ~L268, `settle_parlay` ~L571 | Parlay liability is locked per leg inside each match's `max_loss`, and released when THAT match settles, while the parlay stays open until its last leg settles. Freed capacity can be reused by new bets, so outstanding parlay liability can exceed TVL. A winning parlay is paid from the shared token account (other users' stakes and unclaimed winnings included). Mitigated by the 5% of TVL / 50k USDC parlay cap and by `unclaimed` accounting, but not eliminated. | **Fixed** (see "Parlay carry and oracle kickoff lock" below). Each market records `parlay_liability` (Σ of the liability slices parlays booked on it); `settle_market` / `void_market` move it into `Vault.parlay_carry`, which stays inside `locked` until `settle_parlay` releases `parlay_liability_total(stake, payout, odds)`. Interface change: one new `u64` on `Market` and `Vault` (fresh deployment). Open parlays whose legs already lost stay locked until the keeper cranks them (conservative). |
| 3 | Medium | lib.rs `update_odds` L210-236, `settle_market` L239, `void_market` L263 | Oracle trust. The oracle sets prices, can change `kickoff` and status at any time (it can reopen betting after the real kickoff by moving `kickoff`), and posts the final score unchecked. A compromised oracle key can settle any market with any score and drain the pool. | Partly fixed: once betting has closed, `update_odds` can only move `kickoff` earlier (`KickoffLocked` 6021), so the oracle cannot reopen a market after the real kickoff. Still a trust assumption: the oracle posts the final score unchecked and can move `kickoff` earlier to settle early. |
| 4 | Medium | lib.rs `update_config` L68-84, `initialize` L53 | Admin can instantly rotate the oracle, pause deposits and withdrawals (LP funds are trapped while paused; claims still work), and set `max_odds_age` to any value (no bounds, so stale prices can be allowed). `initialize` does not require `reserve_share_bps <= 10000`; above 10000 the reserve takes more than 100% of profit from LPs. `update_config` does validate it. | Documented. |
| 5 | Medium | lib.rs `deposit` / `withdraw` | Just-in-time LP: shares are priced at NAV that excludes the expected value of open positions, so an LP can enter right before a favourable settlement and leave after, paying only the 1% to 15% exit fee. | Documented. |
| 6 | Low | math.rs `alpha_bps` L142 | Red line is not monotone in TVL above about 9M USDC (alpha steps from 10% to 5% just above 10M, so the limit halves). Monotone below that. | Documented; `red_line_cliff_above_10m_is_documented` pins the behaviour. Irrelevant at hackathon scale. |
| 7 | Low | math.rs `win_mask` | Tail buckets use house-worst rounding, so for high lines (above 5.5) an over and an under both count as winning in a tail bucket. Over-states, never under-states, house loss (conservative). | Documented; property test limited to lines up to 5.5 for exact netting. |
| 8 | Low | lib.rs `place_parlay` | Parlay slices floor each leg, so the matrix can under-state liability by fewer than N base units (N = legs, at most 5). | Accepted; verified by `prop_parlay_slices_do_not_leak`. |
| 9 | Low | lib.rs `Initialize` | `initialize` is first-caller-wins on the vault PDA (deploy-time front-run risk). The chosen USDC mint may have a freeze authority (real USDC does), which could freeze the vault. | Documented. |
| 10 | Info | lib.rs `faucet` L87 | Anyone can mint 1,000 mock USDC per call while `faucet_enabled`. Devnet/demo only; must be off for any real mint (a real mint's authority is not the faucet PDA, so the CPI would fail anyway). | Documented. |

### Checked and found sound
- Signers: `AdminOnly` uses `has_one = authority`; `create_market`, `update_odds`, `settle_market`, `void_market` use `has_one = oracle` plus `Signer`.
- PDA seeds and stored bumps are validated for vault, market and bet. Share mint and vault token are bound with `has_one`. User USDC accounts are checked for mint (`vault.usdc_mint`) and owner. A fake USDC mint or fake vault account is rejected.
- Double settlement or claim: market status must be OPEN or SUSPENDED to settle or void; bet status OPEN is required to claim or settle and is set after the transfer. `claim` rejects parlays and `settle_parlay` rejects singles.
- Claim pays only the bet owner's token account (`token::authority = bet.owner`); it is a permissionless crank.
- Parlay with voided legs: voided legs reprice at 1.00, payout is capped at the original `payout`, and all-void refunds the stake. Any lost leg loses the ticket, and settlement requires every leg final. Duplicate markets are rejected at placement and leg keys are re-checked at settlement.
- Stale prices: `assert_open` enforces `now - odds_updated_at <= max_odds_age` and a close 60s before kickoff (subject to the oracle trust in finding 3).
- Red line and TVL: TVL and balance are read before the stake transfer in the same instruction, so nothing can change mid-instruction. Risk-reducing bets are always accepted, risk-increasing ones must pass the red line and `locked <= tvl`.
- Rounding: deposit shares floor, withdrawal assets floor (vault favoured); the exit fee floors by under 1 unit in the user's favour (negligible). Release builds use `overflow-checks = true`, so arithmetic overflow aborts rather than wraps.
- Loss waterfall conserves the loss exactly.

## Trust assumptions
- Oracle/keeper is a single key: it controls prices, kickoff, status, and final scores. There is no dispute window, no multi-sig, no on-chain score proof.
- Admin is a single key (pause, oracle rotation, odds age).
- Demo faucet mints unlimited mock USDC; the vault holds no real value on devnet/localnet.
- LP solvency relies on `locked` being an accurate worst-case. Since the parlay carry (finding 2 fix) this includes parlay liability on already-settled legs; Proof of Solvency checks `locked = Σ open max_loss + parlay_carry` exactly.

## Test evidence
Commands (from `solana/`):
```
export PATH=$HOME/.avm/bin:$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH
CARGO_BUILD_JOBS=4 cargo test
CARGO_BUILD_JOBS=4 cargo check
```
Result: `18 passed; 0 failed` in `math.rs` (9 existing + 9 new), `cargo check` clean. New tests:
`prop_netting_never_exceeds_sum_of_liabilities`, `prop_opposite_bets_net`, `prop_red_line_monotone`,
`red_line_cliff_above_10m_is_documented`, `prop_waterfall_conserves_loss`,
`prop_exit_fee_bounds_and_monotone`, `prop_parlay_slices_do_not_leak`,
`deposit_rounds_in_favour_of_vault`, `inflation_attack_is_blocked_by_dust_guard`.
Property tests use a deterministic xorshift PRNG with fixed seeds (300 to 2,000 iterations each); they are random-sample tests, not exhaustive proofs.

Not covered: there are no Rust integration tests of the instructions themselves (account validation, CPI, state transitions); those were reviewed by reading only.
`target/deploy/goalfi_vault.so` was rebuilt after the last `lib.rs` change (file timestamps), but `demo.ts` has not been re-run against it for this report.

Frontend: `goalfi-frontend/src/solana/risk.test.ts` mirrors the `math.rs` vectors in TypeScript. Current run: `bunx vitest run src/solana src/test/solanaRiskSettlement.test.ts` gives 40 passed (2 files).

## Frontend mirror discrepancies (`goalfi-frontend/src/solana/risk.ts`, read only)
- Formulas for alpha, lambda, red line, exit fee, reserve cap, waterfall, combined odds, parlay slices and `checkRisk` match `math.rs`.
- Missing: the new withdrawal dust guard (`withdraw_leaves_valid_supply`); a UI that offers "withdraw max" should account for it.
- `parlaySlices` does not fix the `v` array at 8 entries as Rust does (equivalent for up to 5 legs).
- `exitFeeBps` and `lambdaBps` use JS `Number` arithmetic; results match for in-range inputs, but it is not bit-for-bit u128 arithmetic.


## Hackathon additions to the program

New on-chain behaviour written during the hackathon (program `goalfi_vault`, no `Config`/account layout change, instruction args unchanged, so the Codama client stays compatible):

1. **Netting rebate (risk-aware pricing) in `place_bet`.** After booking a single at the quoted payout, if the bet strictly reduces the match's `max_loss`, the program improves the payout on the profit part only:
   `rebate_bps = min(MAX_REBATE_BPS = 150, reduction x REBATE_SLOPE_BPS(300) / red_line)`, `extra = floor(profit x bps / 10000)` (floors toward the vault).
   Safety bound: `extra` is clamped to `rebate_headroom` = min over the bet's winning states of `(cell + old_loss)`. Losing cells do not change and every winning cell stays at or above `-old_loss`, so a rebated bet can never raise `max_loss` above its pre-bet value. Bets that add or keep risk get no rebate. The final payout (quoted + rebate) is what the Bet account, slot payout, matrix and `locked` carry. Code: `math.rs` `rebate_headroom`, `netting_rebate`, `book_single`.
2. **Exposure deltas in events.** `BetPlaced` now carries `max_loss_before`, `max_loss_after` (replaces `match_max_loss`), `red_line`, `rebate_bps`, final `payout`. `ParlayPlaced` adds `payout`, summed per-leg `max_loss_before` / `max_loss_after` and the tightest leg's `red_line`.
3. **Hardening.** `settle_market` requires `now >= kickoff` (new error `MarketNotStarted`, appended so existing codes are unchanged; `void_market` still allowed any time). `max_odds_age` must be within 60..=3600 s in `initialize` and `update_config`; `reserve_share_bps <= 10000` in `initialize` as well. `update_odds` kickoff movement is deliberately unchanged (oracle trust, see findings above).

Tests: `cargo test` 22 passed (18 earlier + `rebate_vectors`, `rebate_zero_when_risk_added`, `rebate_hedge_gets_improved_payout`, `prop_rebate_never_increases_max_loss`: 1,500 random books, asserts a rebated bet never lifts `max_loss`, no rebate when risk is added, bps <= MAX, rounding). Frontend `src/solana/risk.test.ts` 36 passed (5 new, same vectors); `tsc -p tsconfig.app.json` clean. `solana/scripts/demo.ts` on a fresh localnet running the rebuilt `.so`: hedge bet booked at 237.32 vs 237.25 quoted, still reduces max_loss, risk-adding bet unrebated, pre-kickoff settle refused (error 6020), prints ALL GOOD.

## Proof of Solvency

Anyone can recompute the book's safety invariants from raw on-chain accounts, with no trust in our UI or keeper. One pure module (`goalfi-frontend/src/solana/solvency.ts`) backs three surfaces: the CLI `bun scripts/verify.ts [--rpc URL]` (in `solana/`), the Risk Room "Proof of solvency" panel (re-runs on every book refresh, screenshots `screenshots/after/solvency-{desktop,mobile}.png`) and 11 vitest cases on synthetic books (tampered cell, hidden bet, off-by-one `locked`, short vault, settled/voided payouts, missing account, NAV).

Checks: per market (stored max_loss = maxLoss(matrix); matrix = exact replay of every single bet and parlay slice; stake and bet counters = tickets; utilisation vs today's red line, flagged not failed) and book-wide (no dangling tickets; locked = Σ recomputed worst cases; open_stakes; unclaimed; locked <= TVL; balance >= open_stakes + unclaimed + reserve; every-match-worst payouts <= balance; gUSDC NAV x supply = LP equity). Not checkable from accounts: the `reserve` ledger itself is taken as stated and only checked to be covered by the balance.

Live localnet run (25 markets incl. sandbox, 48 bets, exit code 0, no program bug found):

```
GoalFi Proof of Solvency · http://127.0.0.1:8899 · slot 1666 · program 3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae
76 accounts read: 25 markets, 48 bets · vault 26,357.49 USDC · TVL 24,927.49 USDC · locked 1,685.28 USDC

Book-wide
✓ Every ticket points at a market account that was read
✓ Locked capital equals the sum of every open match's worst case
✓ Open stakes equal the stakes of unsettled tickets
✓ Unclaimed payouts equal what settled winners are still owed
✓ Locked capital fits inside the pool
✓ The vault holds enough USDC to cover every obligation
✓ Even if every match ends at its worst score, the vault can pay
✓ gUSDC NAV × supply equals LP equity
...

✓ 104/104 invariants hold
```

## Parlay carry and oracle kickoff lock (branch `hackathon/next-priorities`)

1. **Parlay carry (finding 2).** `Market.parlay_liability` accumulates each parlay's liability slice (`parlay_slices`, `.1`). On `settle_market` / `void_market` the market's `max_loss` is released as before, and `Vault::carry_parlay_liability(parlay_liability)` adds the parlays' slices back into `locked` and into `Vault.parlay_carry`. `settle_parlay` can only run once every leg is final, so every leg's slice has been carried by then; it calls `Vault::release_parlay_liability(parlay_liability_total(..))`, recomputed from the ticket with the same flooring. Invariant: `locked == Σ open markets' max_loss + parlay_carry`.
2. **Kickoff lock (finding 3, partial).** `update_odds` requires `kickoff_change_allowed(now, current, new)`: before close (`now < kickoff - 60`) any reschedule is allowed; after close only `new <= current`. New error `KickoffLocked` = 6021 (appended). The keeper only pushes boards for matches more than 120 s from kickoff, so it is unaffected.
3. **Program check in the bet slip.** `sdk.simulatePlaceBet` builds the exact transaction with a no-op signer, simulates it with `sigVerify: false, replaceRecentBlockhash: true` and decodes the `BetPlaced` / `ParlayPlaced` event from the logs. `useRiskPreview` treats a fresh simulation as authoritative (blocks Sign on a GoalFi error, unblocks a stale mirror refusal) and falls back to the mirror when no wallet is connected or the simulation itself fails (no SOL, no USDC account).

Tests: `cargo test` 25 passed. New: `parlay_liability_total_matches_slices` (2,000 random tickets), `kickoff_is_frozen_once_betting_closes`, and `book_tests::prop_parlay_liability_stays_locked_until_the_parlay_resolves` (400 random books: singles and 2-5 leg parlays over 2-6 markets, settled in random order; after every step `locked == open max_loss + carry`, carry equals the final legs' slices of open parlays, a parlay with every leg final keeps its full liability locked, and everything returns to 0 after the parlays resolve). Vitest `src/solana` 50 passed: `solvency.test.ts` +1 (the carry passes and the pre-fix release is caught by `book.parlayCarry` and `book.locked`; a wrong `parlay_liability` fails the market's aggregates) and `simulate.test.ts` (event decoding from simulation logs, error table). Whole frontend suite: 1,161 passed.

Localnet (fresh validator, rebuilt `.so`, `setup.ts`, one keeper cycle, `demo.ts`):

```
  ✓ simulated home bet accepted by the program before signing (worst case 0.00 -> 137.00)
  ✓ home bet booked: match worst-case loss 137.00 USDC
  ✓ simulation predicted the booked worst case exactly
  ✓ simulation refuses the oversized bet before signing (6014)
  ✓ oversized draw bet refused on-chain (RedLineExceeded)
  ✓ settling before kickoff is refused on-chain (program error 6020)
  ✓ moving kickoff later after close is refused on-chain (KickoffLocked 6021)
  ✓ first leg settled: the parlay's 10.87 USDC slice stays locked (parlay carry 0.00 -> 10.87)
  ✓ all legs final, parlay not yet resolved: its full 20.14 USDC liability is still locked
  ✓ every bet resolved
  ✓ 101/101 invariants hold, including parlay carry
ALL GOOD ✅
```

`bun scripts/verify.ts` afterwards: exit 0. Browser (headless Chromium, 1440x900, demo wallet): the confirm step shows "Program check: accepted. Simulated on-chain just now: payout 197.50 USDC, worst case 0.00 → 147.50" (`screenshots/after/program-check-accepted.png`). With the vault paused by the admin, the TS mirror still accepts, but the stake step shows "✕ Betting is paused" from the simulated program error 6000 (`screenshots/after/program-check-paused-desktop.png`).

