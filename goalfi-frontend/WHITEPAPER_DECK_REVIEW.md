# Whitepaper & Seed Deck — Review Notes

Review of the two fundraising/marketing documents Kami (CEO) circulated on 2026-08-20,
ahead of handing them to Tomás for visual design.

**Source files:** `CONTEXT/GoalFi_Whitepaper.docx` (Draft v1.1) and
`CONTEXT/GoalFi_Pitch_Deck_VC.pptx` (16 slides). `CONTEXT/` is gitignored — the
documents themselves are not tracked, only these notes are.

**Published version of this review:** https://claude.ai/code/artifact/da91f09d-7ee0-476d-aa5e-a329e874af01

> ⚠ The deck is stamped `SEED ROUND · CONFIDENTIAL`. This file summarises it, including
> the raise size and use-of-funds shape. Treat accordingly.

---

## Why this file exists

Future sessions get asked to edit, extend, or re-check these documents. This records
what was already found so the same read doesn't have to happen twice, and so nobody
"fixes" something that was already deliberate.

**Status as of 2026-08-21: nothing below has been actioned.** These are findings, not
changes. The `.docx` and `.pptx` are untouched originals.

---

## Overall assessment

Both documents are well-built for the stage. The economics are internally coherent, and
the whitepaper is more candid about its own uncertainty than most in this category.

Verified as correct — do not "fix" these:

- Use-of-funds table sums to **$1,122,200**; every percentage accurate to a tenth.
- Token allocations sum to **1,000,000,000** (40/30/15/10/5).
- Sub-Ledger A four-year schedule sums to 300M (50/25/15/10%) with correct daily averages.
- Multiplier Points at 0.27397%/day annualises to exactly 100%.
- Vesting periods are consistent between deck and whitepaper (team 12mo cliff + 36mo
  linear; investors 6mo cliff + 18mo linear).
- Slide 14's "marketing 8.9% + license/legal 7.2%" matches the slide 15 table.

Problems cluster in three places: the deck describes a yield mechanism the whitepaper
has already retired, several safety claims are stronger than the mechanics behind them,
and the whitepaper still carries its own internal to-do notes.

---

## Must fix — wrong, or contradicts the other document

### 1. Slide 7 sells a mechanism the whitepaper deleted

Slide 7 says Base Yield is "NAV growth **smoothed** from real house-edge profit,
**targeting 2× the U.S. Treasury yield**."

Whitepaper §4.3 explicitly **reversed** both: the Yield Buffer smoothing pool is gone,
and the reference rate is now Line ①'s own trailing realised rate, not an external
benchmark. NAV is unsmoothed and moves with every settlement.

The two documents give opposite answers to the question an LP investor cares most about
(*how volatile is my NAV?*). Highest-priority item in the pair.

Replacement copy for this slide is in the last section of this file.

### 2. Slide 8's loss-waterfall claim overstates LP seniority

Slide 8: "The Platform Reserve absorbs losses before LPs bear any real hit."

Per §4.5, Tier 1 losses (up to `Active TVL × T`) are shared **proportionally between LP
Equity and the Platform Reserve** from the first dollar. The reserve only takes losses
*first* in Tier 2. And below 5% reserve health, T = 0% and losses are, in the
whitepaper's own words, "Fully Shared."

Accurate alternative: "The Platform Reserve takes the majority of any single-settlement
loss before LP equity is materially exposed — and absorbs 100% of losses beyond the
first-tier threshold."

### 3. Rescue budget is not 30M/year, and the Treasury is not uncapped

Slide 8 claims "a dedicated 30M-token/year rescue budget, backstopped by an uncapped
Treasury reserve."

§5.7 caps Sub-Ledger B draws at **30% of *remaining* balance** per calendar year — that
equals 30M only in year one at a full 100M balance, and declines every year thereafter.
§5.8 additionally imposes a pro-rata haircut when Sub-Ledger B plus available Treasury
can't cover computed compensation, under a hard 1B cap. "Uncapped" is a promise-shaped
word on a definitionally capped mechanism.

§5.7's own parenthetical `(30,000,000 tokens)` has the same problem and should read
"30M in year one at full balance."

### 4. The deck never says locking is LP-only

§5.3 makes this load-bearing, argues for it at length, and documents that an earlier
open-to-all version was deliberately narrowed. The deck says only "lock $GOAL to unlock
up to 2.5× yield acceleration" — which reads to a token buyer as an offer open to token
buyers. It is not: a wallet must hold an active USDC deposit before it can lock at all.

This also wastes the strongest thing about the design — $GOAL's yield utility is *gated
on real deposits*, which is a much better value-accrual story than a generic multiplier.

### 5. The 2.5× ceiling is likely **zero** throughout the period this round funds

Boosted Yield is paid from the Platform Reserve. §5.9's tiering: below **20% reserve
health**, the 40% share is "100% retained, no dividend, no buyback" — not pro-rated,
*nothing*.

Against slide 13's own targets ($100K–$500K TVL at beta, $500K–$2M at months 1–2), the
reserve starts near zero and takes real time to cross 20%. So the headline 2.5× is very
likely unavailable across the entire launch window the $1.12M is raising for.

§5.5's caveat covers the pro-rata case but never states the zero case, so the whitepaper
doesn't catch this either. Fix in both: present Base Yield as the day-one product and
Boosted Yield as the mature-state layer.

### 6. Slide 9 names no competitors — including the one running this model

Slide 9 compares against two abstractions ("Traditional Web2 Betting", "Typical On-Chain
Prediction Markets") and the Web2 column is `N/A` in every row, making it decoration
rather than comparison. §7 has the same shape and even flags it.

**Azuro** is a decentralised betting protocol built on LP pools underwriting sportsbook
risk — structurally the closest thing to GoalFi in market. **Overtime/Thales** and
**SX Bet** are the other obvious names. Showing "LPs share the house edge: usually not"
to someone who knows Azuro exists reads as unaware or evasive.

Win instead on the axes that are genuinely differentiated: single global vault vs.
fragmented per-market pools, the three-tier waterfall, the LP-gated lock, Buzz as CAC.
**Verify each competitor's current mechanics before this goes out.**

---

## Gaps to close

| # | Where | Gap |
|---|---|---|
| 1 | WP — no section | **Nobody says who sets the odds.** Slide 2 attacks "centralised odds-setting with zero transparency", then neither document explains GoalFi's own pricing. In practice a signing risk engine does it off-chain (`src/services/riskEngine.ts`, `POST /sign-bet`). Defensible, but unwritten — which turns a design decision into an apparent evasion. Add a WP section on the risk engine; soften slide 2 to attack *opaque* odds and *unshared* edge rather than centralised pricing as such. |
| 2 | WP — no section | **Oracles and settlement are absent from 26 pages.** No mention of Chainlink Functions dual-source verification, UMA for Buzz, or Chainlink price feeds — see the repo `README.md` hybrid-oracle section. "How does the chain learn who won" is the #1 trust question, ahead of tokenomics. Also missing: the pre-match-only restriction ("The Lock") and the deliberate no-UGC decision, both of which are selling points. |
| 3 | WP §4.6 | **Per-match cap, no aggregate cap.** Nothing limits total concurrent exposure. Sportsbook losses correlate exactly the way that hurts here — favourites across a full fixture list win together. This also undercuts §14's "historically uncorrelated" claim (uncorrelated with *crypto*, plausibly; uncorrelated *within a matchday*, no). **Check with the engine whether a daily/slate aggregate cap already exists** before writing it up — if it doesn't, it's a design gap to close before audit. |
| 4 | Slide 15 | **The ask has no terms.** No valuation, no instrument (SAFE / SAFT / equity + token warrant), no runway length, no amount committed to date, no milestone beyond "mainnet public launch". Also: 74.4% to engineering needs headcount + months of runway to defuse the obvious objection. |
| 5 | Deck — missing slide | **Testnet live since 1 July, zero product evidence.** No screenshots, no testnet wallets, no volume. For a seed round seven weeks post-testnet, "we shipped, here's what happened" is the strongest available slide. Insert after slide 5. |
| 6 | WP §4.5, §5.9 | **"Reserve health" is never defined**, despite driving both the T-value table and the entire buyback/dividend tiering. (Treasury health *is* defined two sections later, which makes it look like an oversight.) `gCash` has the same problem — appears once in §4.2 with no prior definition. Consider a glossary; the doc coins a lot of terms. |
| 7 | WP §4.1 vs §5.9 | **The 60/40 table oversimplifies Boosted Yield's funding.** §4.1 says "40% of net profit"; §5.9 establishes only half of that is dividended even at healthy reserve levels, minus a 3–10% buyback carve-out, and none below 20%. Change the §4.1 funding cell to "a tiered share of the 40% Platform Reserve allocation (see §5.9)". |
| 8 | Roadmap, both docs | **Public launch scheduled before the licence has a date.** No licensing milestone on the roadmap; §12.3 says Curaçao is "in process" and slide 15 budgets $50K. Add "Curaçao licence granted" with a target and state which steps are contingent on it. |
| 9 | WP — no section | **No admin-key / upgradeability / pause section.** Multisig appears once, as a roadmap line. Missing: upgradeability policy, multisig composition and threshold, timelock, pause authority, audit scope and auditor. |

---

## Structural: two documents, not four

### The deck must fork before design

Slide 1 is stamped `SEED ROUND · CONFIDENTIAL`; slides 13–15 carry indicative traction
targets and a full use-of-funds breakdown. Correct for a VC deck, wrong for anything
public. Fork **before** Tomás starts, so he builds one visual system and two cuts:

- **VC deck** — as now, plus terms, plus the product/traction slide.
- **Public deck** — drop slide 13's targets and all of slide 15; add product,
  tokenomics detail, and a how-to-LP slide.

### The whitepaper's ⚠ blocks are two different things

Roughly a dozen ⚠ blocks are scattered through the document wearing the same marker:

- **Genuine investor disclosure** — NAV volatility (§4.3), the 2.5× caveat (§5.5), the
  pro-rata haircut (§5.8), the §12 risk factors. **Keep**, but re-voice as disclosure
  prose and drop the ⚠ glyph. A page of hazard symbols reads as a project warning you
  off itself. This candour is a credibility asset; almost nobody discloses this well.
- **Notes to the authors** — "should be re-verified before external use" (§2.1),
  "should be calibrated against real on-chain wallet activity" (§2.3), "has not been
  reviewed by legal counsel" (§12), "must be replaced with counsel-reviewed language"
  (§13), "verify competitor names before external distribution" (§7). **Resolve and
  delete.** These are tasks, not content.

**§12 and §13 both state in writing that they are unreviewed drafts that must not be
published as-is.** Counsel has the longest lead time of anything here.

Also: drop "Draft" from the cover. "v1.1 · August 2026" is enough.

---

## Smaller corrections

| Where | Issue | Fix |
|---|---|---|
| Slide 7 | "0.4× multiplier floor" sits under Base Yield, but 0.4 is the floor of `m`, a Boosted Yield parameter | Move both multiplier figures to the Boosted Yield side |
| Slides 5, 6 · WP §3.1 | "ERC-4626-style" / "ERC-4626 standard" used inconsistently — and gUSDC is non-transferable, so it isn't a compliant 4626 vault | Standardise on "ERC-4626-based accounting with non-transferable shares". An auditor will check |
| Deck — all | gUSDC's non-transferability is never mentioned; there is no secondary exit, only the fee or the T+24h queue | State it on the yield slide — material to an LP, and it justifies §4.4 |
| Deck — all | The 60/40 split never appears anywhere, despite being the core economic term | Put "60% of net settlement profit to LPs" on slide 5 or 7 in large type |
| Slide 4 | "$44B on-chain volume in 2025" next to "$20B+ monthly in early 2026" reads as a typo unless the ramp is explained | One clause on the growth curve, or normalise both to monthly |
| Slide 4 | Missing the sharpest sports-specific datapoint the WP already has: Kalshi ~85% / Polymarket ~39% sports share | Add it — it proves sports is the dominant on-chain category, which is the whole thesis |
| Slide 10 | No allocation breakdown at all. WP §5.2's Team & Advisors 30% is above the typical 15–20% and §5.2 answers it well | Show the allocation and carry §5.2's justification onto the slide — pre-empt rather than let them find it |
| WP §12.3 | Points to a licence budget "in Section 8"; §8 is the business model and has no budget | Broken cross-reference — the budget only exists in the deck |
| WP §6.1 | Governance weight is "holdings + locked amount", so held and locked tokens count equally — removing any governance reason to lock, and letting an unlocked whale match a 4-year locker | Confirm intended; if so, justify in one line. Reads as an oversight next to §5.3's care about lock incentives |

---

## Suggested order of work

1. **Send §12 and §13 to counsel.** Longest lead time, on the critical path to any public
   version. Start before the editing work.
2. **Resolve the six must-fix items.** Slides 7, 8, 9, 10 and 15 change materially —
   7 and 9 are rebuilds, not edits.
3. **Write the three missing whitepaper sections.** Odds & risk engine; settlement &
   oracles; security & administration. Plus the aggregate exposure cap in §4.6 — verify
   with the engine first whether it exists.
4. **Do the ⚠ pass.** Sort each into keep-as-disclosure or resolve-and-delete. Nothing
   reaches design carrying an author note.
5. **Add the product & traction slide.** Needs real screenshots and honest testnet
   numbers — depends on someone pulling the data.
6. **Fork the VC and public cuts, then hand to Tomás.** Give him the fork spec up front
   so shared slides are built once.

---

## Replacement copy — slide 7

Drafted against the *current* design (post-§4.3 reversal), ready to drop in.

> **Eyebrow:** YIELD DESIGN
> **Headline:** Two Yield Lines. One Deposit. No Emissions.
>
> **Line ① — Base Yield · every LP, from day one**
> 60% of every settlement's net profit is credited to LP equity immediately and in full.
> No smoothing pool, no target rate, no buffer — NAV is the vault's real state and moves
> with real match outcomes, up and down. What you see is what the house actually earned.
>
> **Line ② — Boosted Yield · LPs who lock $GOAL**
> Funded from the Platform Reserve's 40% share. Locking is open to LPs only: $GOAL
> accelerates capital that is already underwriting risk, and holding without depositing
> earns zero weight. Activates once the reserve is capitalised above 20% health; scales
> to a theoretical 2.5× of Line ① at full lock, subject to pool sufficiency.
>
> **Footer line:** Real-time NAV is a deliberate trade-off — one price for deposits,
> withdrawals and display, and no gap between reported and actual performance. Downside
> protection sits in the loss waterfall, not in a smoothing layer.

Design note for Tomás: this wants a two-column split with visibly different weights —
Line ① as the solid always-on product, Line ② as the conditional accelerator. The
current slide presents them as equals, which is part of why the 2.5× reads as a promise.

---

*Review conducted 2026-08-20 against Whitepaper Draft v1.1 and the 16-slide VC deck.
Competitor mechanics and market figures should be independently verified before external
distribution.*
