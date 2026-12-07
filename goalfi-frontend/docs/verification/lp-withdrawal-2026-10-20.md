# LP withdrawal follow-up — 20 October 2026

BrowserOS neo checked https://test.app.goalfi.io/profile using the existing CDP smart wallet `0x22F29367a27cfFcC8aBF81F8A3c88818D8Fd8A2F`.

No pending or matured withdrawal existed. The 17 October verification queue had been cancelled, so waiting did not create a claimable withdrawal.

## Prepared live test

A new signed delayed withdrawal succeeded with HTTP 200:

- Amount: `0.01` (decimal string, not MAX).
- Withdrawal ID: `6ad71abb02b0ea758cf4d637`.
- Backend status: `Queued`.
- Release time: **21 October 2026, 07:39:39.756 UTC / 14:39:39.756 Vietnam time**.
- Available balance after queue: `37.60`; frozen total: `0.01`.
- UI confirmed “Withdrawal in queue”, “Zero Fee · Pending”, and `0.01 gUSDC frozen by pending withdrawals`.
- Wallet USDC before release: `19,582.51` (UI rounded to two decimals).

Leave this withdrawal queued; do not cancel it or create duplicates on the next check.

## Next check

1. After the release time, open the same profile with BrowserOS neo and confirm the same wallet.
2. Find this withdrawal by ID in the profile API / withdrawal details.
3. If still pending and matured, click Claim through the normal UI. Observe the signed `claim` request (`amount` and `withdrawalId` empty, fresh nonce, future deadline), response, transaction receipt and refreshed profile state.
4. If already completed, record its transaction hash and verify the successful on-chain receipt and updated balances. This verifies automatic delayed release, **not** the manual claim authorization path.
5. Do not label manual claim verified unless a real signed claim succeeds. The backend normally auto-releases expired queues, so checking several days later may miss the manual-claim window. Do not change backend scheduling or queue timestamps to force a test without separately scoping that work.

No automatic follow-up was scheduled. Manual claim completion remains unverified.

## Four-week follow-up slots

Prepared `lp-withdrawal-testing-next-four-weeks.ics` for manual calendar import. This is a reminder file, not an installed automation; no future withdrawal has been signed or submitted.

| Queue 0.01 (Vietnam time) | Check near maturity (Vietnam time) |
| --- | --- |
| 27 Oct 2026 14:40 | 28 Oct 2026 14:38 |
| 03 Nov 2026 14:40 | 04 Nov 2026 14:38 |
| 10 Nov 2026 14:40 | 11 Nov 2026 14:38 |
| 17 Nov 2026 14:40 | 18 Nov 2026 14:38 |

Budget: at most four further 0.01 testnet withdrawals (0.04 total), one per week. Use each actual backend releaseAt to time its check; scheduled slots are approximate. No additional withdrawals were queued on 20 October because they would mature alongside the existing test.

## Result — 21 October evening recheck

Browserclaw found the prepared withdrawal completed with no pending withdrawal / Claim button. The transaction timeline matched ID `6ad71abb02b0ea758cf4d637`, amount `0.01`, status `COMPLETED`, and transaction `0x2bbf59d85e5a3092b77adaf34aa5bbf1cd057d729374b02c94277189f2a7416e`.

RPC independently confirmed receipt status `success`, block `48400057`, mined **21 October 2026 at 07:40:02 UTC / 14:40:02 Vietnam time**, approximately 22 seconds after maturity. The USDC Transfer log records `10000` base units (0.01 USDC) from the vault to the expected smart wallet. UI shows Withdrawal Complete and no queued position.

**Automatic delayed withdrawal release is verified end to end. Manual signed claim remains unverified:** automatic release had already consumed the queue hours before this check. An evening check cannot exercise Claim for a withdrawal maturing in the afternoon. Do not infer wallet balance deltas from rounded totals because unrelated activity occurred between checks. No additional withdrawal was queued during this recheck.
