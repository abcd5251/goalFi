# GoalFi delivery plan — 2 October 2026

Working target: feature complete **16 October**, full regression **19–23 October**, release rehearsal and fixes **26–29 October**, launch decision **30 October**. This is a conditional engineering estimate, not a team commitment. It assumes final designs and scope by 5 October, parallel frontend/backend work, and closure of operational blockers before regression starts.

Evidence: the supplied team chat through 30 September and local code after pulling the three sibling repos on 2 October. Runtime deployment, current chain roles, reconciliation and indexer completeness have **not** been independently checked in this review. A merged PR counts as implemented, not deployed or accepted.

## Repository sync

| Repository | Branch / resulting revision | Result |
|---|---|---|
| goalfi-frontend | main / `82301be` | Reviewed existing checkout; no frontend pull requested. |
| risk-engine | develop / `e2f3a570` | Fetched origin through `d8e61cad`; merged without conflicts, preserving five existing local commits. Now six commits ahead of origin; no push performed. |
| goalfi-backend | dev / `1ca7756` | Fast-forwarded; new SSM deployment workflow and bash fix. |
| goalfi-contracts | develop / `ccc278a` | Fast-forwarded; signer/publisher timelock implementation. |

Existing untracked `.DS_Store` files in backend/contracts were preserved.

## Work that should no longer be described as missing

| Area | Evidence and remaining acceptance |
|---|---|
| App parlay picks | Frontend `34dad9e`, `services/riskEngine.ts:buildSignBetLegs`, and `BetConfirmationFlow` send each leg's pick. Verify the deployed app places a new ticket with complete indexed legs. Older app tickets without picks still need triage. |
| Paid/repriced payouts and per-leg states | Risk-engine #105 and frontend `6ebf3dc` consume `paidOut`, `repricedPayout`, and won/lost/void/pending. Verify a repriced win against the vault payment. Force-settled presentation is derived client-side; an explicit API flag is not required by the current implementation. |
| Early parlay loss | JP reports ticket `950000000001` settled and released payout after the first loss. Both outcome and settlement-service test files explicitly cover lost + cancelled on one ticket. This is no longer an unimplemented test case. |
| Active TVL display | Risk-engine #106 reads contract Active TVL. Acceptance remains a deployed API/contract comparison; old ledger-vs-contract discrepancy is not a new feature task. |
| Stale GOAL price | Risk-engine #107 refuses old feed prices; frontend `22dabc4` labels stale display prices. This does not establish that every other price/rate consumer is ready. |
| Pool TWAP | Risk-engine #110 implements the agreed 30-minute TWAP, default 20% jump refusal, and feed/TWAP config switch. Compose selects TWAP. Rollout and pool history still need evidence. |
| Booking retries / nonce collision | Risk-engine #109 adds signer nonce tracking and a 10-minute booking-repair cron with an attempts cap. Confirm failed bookings drain and signing processes do not compete for one key. |
| Historical correction | Risk-engine #111 provides a guarded, dry-run-by-default testnet correction script. Its existence is not evidence that the correction ran or that history was recovered. |
| Key rotation timelock | Contracts #36 implements the role and deployment script; risk-engine #113 documents migration. This is beyond the earlier ADR-only status, but migration and monitoring remain open. |

## Remaining delivery work

Effort below is my planning estimate unless labelled as JP's estimate. Days mean working days; overlapping rows must not be added as elapsed calendar time. Owners are based on the chat; they must confirm dates.

| Deliverable | Owner | Remaining work and acceptance | Effort / dependency |
|---|---|---|---|
| Final designs and scope | Tomas + Kami; Gio coordinates | Finish receipt, Copy Bet, parlay builder, the V3.2 ticket states (Pending, Partially complete, Leg dropped, Lost, Won, Refunded), ticket-to-match drawer and positions. Clarify whether multiple *draft carts* are required: multiple placed/active tickets already work. 3/5-only is settled by V3.2 (`allowedLegCounts`); all-void is now specified as an automatic full refund, "Settled – Refunded". | Target handoff 5 Oct; estimate needs Tomas's confirmation. |
| Ticket → Match and positions, GOA-487/488 | Gio | Add a navigable match destination, single-card vs View Detail actions, parlay match selection, standard back/deep-link behavior, finished read-only pages, Trade indicators/stable priority order, All Positions and per-market rows. | 4–6 days after design handoff, assuming these position surfaces are launch scope. |
| Finish parlay UI integration | Gio | Activate disabled/deselect pick states on the parlay builder; source leg counts from a served backend config; receipt/NFT/Resale surface; final V3.2 state presentation; Copy Bet landing and automatic drawer opening. Groundwork exists; these are still unwired. | 3–5 days after handoff; shares components with navigation, so combined frontend budget is roughly 8–10 days. |
| Shared Copy Bet links | Gio + Allen | If launch scope includes external links, define stable pick IDs and fresh re-quoting on landing. In-app store copying exists, URL flow does not. Feed currently requests 3 legs; agree final card content with Tomas. | Included only if API contract is ready; otherwise scope decision by 5 Oct. A mandatory external-link API or multi-draft builder requires re-estimation. |
| Config endpoint | JP + Allen; Gio consumes | Expose effective allowed leg counts and wire frontend setter. Production call to `setAllowedParlayLegCounts` is absent; tests and a swappable set are not remote configuration. | 0.5–1 day backend + 0.5 day frontend, proposed. |
| Testnet TWAP acceptance | JP | Deploy/configure #110, provide pool history setup transaction and successful 30-minute read, prove unavailable/jumping prices skip valuation. | About 1 day rollout/verification now implementation exists; original 2–3-day build estimate is superseded. |
| Mainnet price/rate readiness | JP + Gio/Kami | Decide sufficient GOAL pool depth or keep affected valuation paths disabled until a suitable source exists. Confirm Treasury-rate source and freshness separately: GOAL TWAP does not replace the Treasury feed. Jump reference is in memory and re-anchors on restart. | No committed ETA; potential launch blocker. Testnet TWAP approval alone does not close mainnet pricing. |
| Booking repair and reconciliation | JP + Sergei | Deploy #109; verify repair queue and capped failures, new settlement P&L exactly once, and no competing signer processes. Only then dry-run the testnet correction, retain before/after figures and transaction evidence. | 1–2 days proposed for acceptance/correction; unexpected accounting failures require investigation. |
| Indexer backfill, RE-14 | Sergei | Re-fetch V6.4 BetPlaced history from block `45908822`; compare chain tickets with indexed/history rows. Repository is outside the three pulled here; completion remains unverified. Coordinate sequencing with the correction so recovered history cannot double-book losses. | ETA still required; no defensible completion date from the supplied evidence. |
| Safe and timelock rollout | JP + Kami/Gio | Collect all three addresses; create 2-of-3 Safe; all sign a test transaction; rehearse/apply vault upgrade, treasury move, key timelock and ownership migration per ADR-005. Decide upgrade timelock separately. | JP: same day after addresses; allow 1 day verification. Two key rotations use a 48h delay; upgrades remain directly controlled by the Safe in current design. |
| Owner operations and monitoring | Sergei + JP | Resolve five owner-only KMS routes through Safe/timelock workflows or retirement; test pause/unpause/refund. Add signer/publisher/upgrade and gas-balance monitoring. AdminVaultController has no app auth guard; verify deployed ingress restrictions and intended protection for every signer-authorized mutation. Code alone cannot establish internet exposure. | JP watcher: ~1 day; Sergei route/backfill ETAs still required. |
| Mainnet risk configuration | JP | Enforce odds checks; confirm risk matrix fail-closed behavior, remove/disable testnet faucet and minting paths, document gas top-up owner. Per-match cap including parlay legs is a product decision, not automatically agreed scope. | JP odds enforcement: 0.5 day; optional cap: 2 days if selected. |
| Legacy and all-void tickets | JP + Kami/Gio | Identify app tickets signed before deployed leg-pick fix, resolve missing-pick tickets, and test owner refund for all-void. Current all-void path is manual review, not automatic refund. Make that exception explicit in product behavior. | 0.5–1 day triage if small inventory; blocked by working owner operations. |
| Release rehearsal | JP + Gio + Sergei/Allen | Fork rehearse final mainnet deploy, Safe ownership from initialization, addresses/ABIs/frontend chain config, migrations, deployment health, monitoring and rollback/pause runbook. | JP: ~2 days deployment work; schedule 26–29 Oct with fix buffer. |

## Milestones and evidence gates

1. **5 October — scope and owners fixed.** Designs handed off or an agreed implementable fallback; Safe addresses collected; Sergei confirms dates for backfill/admin routes; mainnet price/rate decision has an owner and deadline.
2. **9 October — backend and operator acceptance.** TWAP read works; booking repairs drain; indexer reconciliation evidence is available; testnet ledger correction is coordinated and evidenced; Safe/admin workflows and alerts are usable. This deadline is proposed, not confirmed.
3. **16 October — feature complete.** Deployed frontend navigation/positions and parlay flows accepted on desktop/mobile; config-driven counts; receipts and Copy Bet work for agreed scope; legacy tickets resolved. Freeze feature scope here.
4. **19–23 October — integrated regression.** Evidence for new app-placed 3/5-leg tickets, concurrent tickets, early loss with unplayed legs, lost + cancelled, repriced win, below-minimum downgrade-and-continue (V3.2 §1.1, no force-settle), all-void automatic refund and legacy handling. Also single-bet win/loss/refund/claim, finished-match history navigation, LP deposit/instant and requested withdrawal, staking/rewards/dividends, wallet failures and risk refusal. Compare UI/API/indexer/chain amounts and locked-payout/P&L changes. Local unit tests do not replace this week.
   - **Backend/contract cases:** the risk-engine team's `docs/regression-checklist.md` (on `origin/develop`, PR #119; 6 sections, ~55 cases, run against `https://dev.goalfi.io/vault/v6/risk-engine`) is the source of truth for API, vault and ownership checks. Run it alongside the app flows above rather than duplicating it here. Mapping:
     - §1 single bets, §2 parlay signing/quotes, §3 parlay settlement/history → exercise through the app; compare UI against `/profile/bets` (`legDetails[]`, `repricedPayout`, `paidOut`).
     - §4 parlay risk engine → backend-only; `PARLAY_RISK_MODE` is `log` on testnet, so 4.5/4.6 cannot run until it is switched to `enforce`.
     - §5 LP and vault → pairs with the LP deposit/withdraw and Active TVL checks above (5.6 reconciliation, 5.7 TWAP price).
     - §6 ownership and keys (Safe, `updateSigner` timelock) → belongs with the release rehearsal, not the app regression.
   - **Cannot run yet (per the checklist's open items):** §6 until the three Safe signer addresses exist; 5.6 solvency reads ≈ −21k until ledger cleanup #111 runs; 2.13–2.15 until `PARLAY_SERVER_PRICING` is on, which needs the app to handle `ODDS_CHANGED` / `PAYOUT_CAPPED` (frontend work, not yet done). Kami still owes the aggregate parlay limit, forward-booking k and max stake.
5. **26–29 October — release rehearsal and fixes.** Final fork deployment and configuration, smoke tests and owner/operator runbook. Fix material regression failures and rerun affected scenarios.
6. **30 October — go/no-go.** No unresolved payout/accounting/price-authority failures; deployed components match accepted revisions; backfill/reconciliation and operator evidence recorded. If a dependency misses its gate, move the release and name that dependency rather than compressing regression.

A roughly four-week path is plausible under these assumptions. It is not yet an unconditional mainnet date because backfill, owner-route delivery, mainnet pricing and final design handoff have no verified completion evidence.

## Local verification

- Frontend: `npm run typecheck` passed; `npm test -- --reporter=dot` passed **103 files, 921 tests**, with **1 skipped**. Existing React act/deprecation warnings occurred.
- Risk-engine: targeted run passed nonce/outcome suites (**17 tests**); TWAP, booking retry and parlay service suites could not compile because local `@aws-sdk/client-kms` was missing. Lockfile-based dependency installation stalled without output and was stopped; those three suites remain unverified locally. No tracked dependency files were changed.
- Contracts: `forge test --match-contract KeyAdminTimelockTest -vv` passed **11 tests**, including the 48h rotation delay, cancellation, owner refusal and distributor publisher/recovery restrictions. An earlier filter matched no tests and does not count as validation.
- No deployments, chain writes, remote messages or Linear mutations were performed.

## Draft CEO update

Kami, the recent fixes have reduced the outstanding engineering work: parlay picks, actual/repriced payouts, per-leg status, Active TVL display and stale-price handling are implemented. The latest code also includes the pool TWAP, signer nonce fix, automatic booking retries and the key-rotation timelock. We still need deployment and end-to-end evidence for those changes.

The remaining work is final parlay/ticket-navigation design and frontend integration; indexer backfill and ledger reconciliation; Safe/timelock setup, working admin operations and monitoring; and the mainnet price/rate setup. I propose feature complete on 16 October, regression on 19–23 October, and a launch decision on 30 October. That needs design handoff by 5 October and backend/operator blockers closed by 9 October. Sergei's backfill/admin-route dates and the mainnet pricing plan are still needed before I can commit to the overall date. We'll track acceptance evidence for each item so merged code is not mistaken for a tested release.
