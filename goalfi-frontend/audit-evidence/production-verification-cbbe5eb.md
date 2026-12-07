# GoalFi production verification — cbbe5eb

Checked November 24, 2026. The JavaScript bundle served by app.goalfi.io (`index-Bys8RCpw.js`) contained the full release SHA `cbbe5ebe35ff16979bd2ac9cfa29cd627a003010`.

| Check | Evidence | Result |
| --- | --- | --- |
| Signed-in profile email header | The production preview opened signed out. A local render of the Profile page with a mocked Coinbase email and connected wallet showed the email when the display name was empty. The header had its truncation class and full email in the title. A configured display name took precedence. | Pass in local fixture |
| Set Stake, $300 → $200 | The existing single-bet drawer test supplied a mocked $250 USDC balance. At $300 the drawer marked the field invalid and showed the insufficient-balance alert. At $200 the alert and invalid state cleared and Continue was enabled. Raising the stake to $250.01 restored the invalid state and Deposit USDC action. | Pass in local fixture |
| Expandable article arrows | In production, opened the Bodo/Glimt vs Lask Linz match overview. Read more revealed the full AI GoalFi Official article, set `aria-expanded` to true and rotated the arrow 180 degrees. Show less hid the full body and reset the arrow and expanded state. The local briefing fixture also passed. | Pass in production and local fixture |
| HOT indicator | The production Trade Hall Singles view had no hot examples during the check. The existing TradeMatchCard fixture showed 🔥 with the accessible label “Hot odds” for `isHot: true` and omitted the indicator for `isHot: false`. API flag mapping also passed. | Pass in local fixtures |

The available production browser session was signed out, so the two signed-in checks used local fixtures. GitHub Actions returned HTTP 404 for the workflow-run lookup. The SHA was verified through the served bundle.

Four existing suites passed all 60 tests. Two temporary component checks for the profile and article passed. Production browsing was read-only. No real trade, deposit, or balance change occurred.
