# Solana Perps and Prediction Markets Hackathon - research (2026-12-07)

Sources: hackathons.solana.com/hackathons/perps-and-prediction-markets (fetched), solanacompass.com article (fetched), web search.
The /submit page requires sign-in; form fields NOT visible. /rules anchor and FAQ: page has no FAQ section.

## VERIFIED
- Deadline: Tuesday 8 Dec 2026, 4:00pm ET (= 21:00 UTC). Judging through 15 Dec. Edits allowed until close.
- Required: register, then submit; at least ONE link among GitHub / live demo / video. Invite teammates from the form. One submission per team.
- If extending an existing project: state in the description what you added during the hackathon; judges score only what was built during the hackathon. Open-source components OK if disclosed.
- NOT stated on the page: video max length, deck, devnet vs mainnet requirement (assumptions below).
- Judging (main track): guiding question "could this be a real product people will actually use?" Looks for real user + problem, working end-to-end demo, reason to be on Solana, execution quality. No numeric weights published.
- Main prize pool $50,000: 1st $9,900, 2nd $9,000, 3rd $8,500, 4th $8,000, 5th $7,500, 6th $7,100. Total shown $51,000 incl. $1,000 bounty.
- Judges: no individuals named. Partners judging: World, Phoenix, Solflare.
- Sponsor bounties:
  - PREDICT Spark pm-AMM, $1,000 (an investment, not a grant) + help raising up to $25k on Backable. pm-AMM must be core to product; public repo + short demo. Criteria in order: Traction (biggest), Why pm-AMM, Narrative, Depth of integration, Product today, Standalone potential. No winner if bar not met. Likely NOT a fit unless we adopt pm-AMM (a sportsbook with a house pool is a different design).
  - OrbitFlare: free Developer RPC 7 days for all (not judged). Helius: free Developer plan 1 month for all (not judged). Mention if used.
  - No Pyth / Switchboard / Jupiter / Phantom / Squads bounties exist on this hackathon.
- Related parallel event (separate): Superteam x CoinGecko Long Tail hackathon, $25k USDC + API plans, 20 winners, tracks incl. "trading and financial markets"; submissions close 15 Dec 23:59 UTC via Superteam Earn; results 22 Dec; any CoinGecko data screen needs "Data by Coingecko API"; no leaked API keys. Could be a second entry (check Superteam FAQ on multi-entry; assumption).
- Page's "what to build" explicitly lists: margin and risk engines, market makers, resolution and oracles, risk dashboards, settlement. Our risk engine fits this.

## ASSUMPTIONS (not verified)
- An earlier Solana "Prediction Markets Hack" (Mar 2026) required working demo + video up to 3 min + GitHub; likely similar here. Safe plan: GitHub + live URL + ~3 min video.
- Devnet probably acceptable, mainnet unlikely required; deploy on devnet with a live demo link, mention mainnet path.
- Judging likely subjective; weights unknown.

## Landscape (from general knowledge, NOT verified this session; verify before citing)
- Polymarket: Polygon, CLOB, binary event markets, sports growing; off-chain matching, UMA resolution; not Solana.
- Kalshi: CFTC-regulated, centralized, big sports volume; tokenized/Solana access via third parties (assumption).
- Drift BET: Solana prediction markets on Drift, perp-style infra; event-focused, not a sportsbook with per-match risk engine.
- Hedgehog Markets: Solana; had sports pools/parimutuel-style markets; reportedly wound down or pivoted (uncertain).
- Monaco Protocol (Betfair-style exchange on Solana, peer-to-peer order book): needs counterparties, thin liquidity in long tail.
- SX Bet: own EVM chain (SX Network), peer-to-peer order-book sportsbook; liquidity from makers.
- Typical Web2 sportsbooks: house takes risk, opaque risk management, account limits/bans on winners.
- Gap: order-book PMs have thin liquidity on small football matches; AMMs ignore correlated exposure across outcomes. A pooled-liquidity house (LPs underwrite, earn margin) with a risk engine whose per-match exposure matrix (39 states), red-line limits and loss waterfall are enforced on-chain gives (1) instant liquidity at quoted odds, (2) provable solvency/bounded LP loss, (3) transparent, auditable limits instead of discretionary bookmaker rules, (4) LP yield product. Pitch against "reason it belongs on Solana": cheap per-bet state updates for exposure matrix.
- Submission angle: demo end-to-end (LP deposit, bet, exposure matrix updates, red-line rejection, settlement, waterfall), list what was built during 1-8 Dec.
