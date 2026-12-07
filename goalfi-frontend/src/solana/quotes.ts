/**
 * Parlay quotes and config straight from the chain (they used to come from the EVM risk engine).
 * Prices are each leg's on-chain price board; the cap mirrors `place_parlay`:
 * payout <= min(5% of active TVL, 50k USDC). Same floor-product combined odds as the program.
 */
import type { ParlayConfig, ParlayQuote, ParlayQuoteRequest } from "@/services/riskEngine";
import { fetchMarket, fetchVaultState } from "./sdk";
import { combinedOdds, programLine } from "./risk";
import { rpc } from "./wallet";

const MARKET_INDEX: Record<string, number> = { MATCH_ODDS_1X2: 0, OVER_UNDER: 1, HANDICAP: 2 };
const QUOTE_TTL = 15;

async function maxPayoutUsdc(): Promise<number> {
  const v = await fetchVaultState(rpc);
  if (!v) return 0;
  const cap = (v.tvl * 500n) / 10_000n;
  const abs = 50_000n * 1_000_000n;
  return Number(cap < abs ? cap : abs) / 1e6;
}

export async function solanaParlayQuote(body: ParlayQuoteRequest): Promise<ParlayQuote> {
  const legs = await Promise.all(
    body.selections.map(async (s) => {
      const market = await fetchMarket(rpc, s.matchId);
      if (!market) throw Object.assign(new Error("This match is not on-chain yet"), { code: "MARKET_CLOSED" });
      if (market.status !== 0) throw Object.assign(new Error("Market closed"), { code: "MARKET_CLOSED" });
      const mt = MARKET_INDEX[s.marketType] ?? Number(s.marketType);
      const line = programLine(mt, s.selectionIndex, Math.round(Number(s.lineValue) * 1000));
      const slot = market.slots.find((x) => x.active && x.marketType === mt && x.selection === s.selectionIndex && x.line === line);
      if (!slot || slot.odds === 0) throw Object.assign(new Error("Selection not offered"), { code: "MARKET_CLOSED" });
      return { ...s, odds: slot.odds / 1000 };
    }),
  );
  const combined = combinedOdds(legs.map((l) => Math.round(l.odds * 1000)));
  const theoretical = (body.stake * combined) / 1000;
  const maxPayout = await maxPayoutUsdc();
  const capped = maxPayout > 0 && theoretical > maxPayout;
  const payout = capped ? maxPayout : theoretical;
  return {
    legs,
    combinedOddsScaled: combined,
    displayOdds: Math.floor(combined / 10) / 100,
    stake: body.stake,
    theoreticalPayout: theoretical,
    maxPayout,
    capped,
    estimatedPayout: payout,
    estimatedNetProfit: payout - body.stake,
    maxEffectiveStake: maxPayout > 0 ? (maxPayout * 1000) / combined : body.stake,
    expiresAt: Math.floor(Date.now() / 1000) + QUOTE_TTL,
  };
}

export async function solanaParlayConfig(): Promise<ParlayConfig> {
  return {
    allowedLegCounts: [3, 5],
    parlayAllowedMarkets: ["MATCH_ODDS_1X2", "OVER_UNDER", "HANDICAP"],
    oddsSlippageTolerance: 0.02,
    quoteTtlSeconds: QUOTE_TTL,
    signatureTtlSeconds: 60,
    closeBeforeKickoffSec: 60,
    postponeVoidAfterHours: 24,
    minStake: 0.01,
    maxStake: null,
    currentMaxPayout: await maxPayoutUsdc(),
  };
}
