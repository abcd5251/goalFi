import type { QueryClient } from "@tanstack/react-query";
import type { Address } from "@solana/kit";
import { normalizeRiskEngineBets } from "@/lib/profileBets";
import type { RiskEngineProfileBet, RiskEngineProfileBetsResponse } from "@/services/riskEngine";
import { getMatchData } from "@/lib/api";
import { rpc } from "@/solana/wallet";
import { fetchAllMarkets, fetchBetsByOwner, type Bet, type Leg, type Market } from "@/solana/sdk";
import { betWins } from "@/solana/risk";

/**
 * Bets now come straight from the chain: every ticket is a `Bet` account owned by the wallet, and
 * every match a `Market` account. Fixture names and live state are joined from the GoalFi API so
 * the existing screens (Trade hall, Profile, ticket details) render them unchanged.
 */
export const PROFILE_BETS_QUERY_KEY = "profileBets";

export const profileBetsQueryKey = (address: string | undefined) => [PROFILE_BETS_QUERY_KEY, address] as const;

export type NormalizedProfileBets = ReturnType<typeof normalizeRiskEngineBets>;

type MatchInfo = Awaited<ReturnType<typeof getMatchData>>;
const matchCache = new Map<string, { at: number; info: MatchInfo | null }>();

async function matchInfo(id: string): Promise<MatchInfo | null> {
  const hit = matchCache.get(id);
  if (hit && Date.now() - hit.at < 30_000) return hit.info;
  const info = await getMatchData(id).catch(() => null);
  matchCache.set(id, { at: Date.now(), info });
  return info;
}

export function selectionLabel(leg: Pick<Leg, "marketType" | "selection" | "line">, home: string, away: string): string {
  const line = leg.line / 1000;
  if (leg.marketType === 0) return ["Home Win", "Draw", "Away Win"][leg.selection] ?? "—";
  if (leg.marketType === 1) return `${leg.selection === 0 ? "Over" : "Under"} ${line}`;
  const signed = line > 0 ? `+${line}` : `${line}`;
  return `${leg.selection === 0 ? home : away} ${signed}`;
}

const MARKET_KEYS = ["MATCH_ODDS_1X2", "OVER_UNDER", "HANDICAP", "CUSTOM"];
const human = (base: bigint) => Number(base) / 1_000_000;

function legStatus(leg: Leg, market: Market | undefined): "won" | "lost" | "void" | "pending" {
  if (!market || market.status < 2) return "pending";
  if (market.status === 3) return "void";
  return betWins(leg.marketType, leg.selection, leg.line, market.homeScore, market.awayScore) ? "won" : "lost";
}

function matchStatusOf(info: MatchInfo | null | undefined) {
  if (!info) return undefined;
  const s = (info as { status?: { short?: string; long?: string; elapsed?: number | null } }).status;
  return s?.short
    ? { short: s.short, long: s.long ?? s.short, elapsed: s.elapsed ?? null, isLive: Boolean((info as { isLive?: boolean }).isLive) }
    : undefined;
}

export const fetchProfileBets = async (address: string): Promise<NormalizedProfileBets> => {
  const [bets, markets] = await Promise.all([fetchBetsByOwner(rpc, address as Address), fetchAllMarkets(rpc)]);
  const marketByAddr = new Map(markets.map((m) => [m.address, m.data]));
  const ids = [...new Set(bets.flatMap((b) => b.data.legs.slice(0, b.data.legCount).map((l) => String(l.matchId))))];
  const infos = new Map(await Promise.all(ids.map(async (id) => [id, await matchInfo(id)] as const)));

  const response: RiskEngineProfileBetsResponse = { active: { singles: [], parlays: [] }, finished: { singles: [], parlays: [] } };
  for (const { address: betAddr, data: bet } of bets as { address: string; data: Bet }[]) {
    const legs = bet.legs.slice(0, bet.legCount);
    const named = legs.map((leg) => {
      const info = infos.get(String(leg.matchId));
      const home = info?.homeTeam ?? "Home";
      const away = info?.awayTeam ?? "Away";
      return { leg, info, label: `${home} vs ${away}`, selection: selectionLabel(leg, home, away) };
    });
    const allFinal = legs.every((l) => (marketByAddr.get(l.market)?.status ?? 0) >= 2);
    const status =
      bet.status === 1 ? "won" : bet.status === 2 ? "lost" : bet.status === 3 ? "refunded" : allFinal ? "settling" : "pending";
    const row: RiskEngineProfileBet = {
      ticketId: betAddr,
      matchIds: legs.map((l) => String(l.matchId)),
      matchId: String(legs[0].matchId),
      marketType: MARKET_KEYS[legs[0].marketType],
      amount: String(bet.stake),
      odds: String(bet.odds),
      status,
      createdAt: Number(bet.placedAt) * 1000,
      isParlay: bet.kind === 1,
      match: bet.kind === 1 ? `${legs.length}-leg parlay` : named[0].label,
      selection: bet.kind === 1 ? `${legs.length}-leg parlay` : named[0].selection,
      matchStatus: matchStatusOf(named[0].info),
      ...(bet.status !== 0 ? { paidOut: human(bet.paid) } : {}),
      ...(bet.kind === 1
        ? {
            legsWon: legs.filter((l) => legStatus(l, marketByAddr.get(l.market)) === "won").length,
            legDetails: named.map((n) => ({
              matchId: String(n.leg.matchId),
              match: n.label,
              selection: n.selection,
              odds: n.leg.odds,
              status: legStatus(n.leg, marketByAddr.get(n.leg.market)),
              matchStatus: matchStatusOf(n.info),
            })),
          }
        : {}),
    };
    const bucket = bet.status === 0 ? response.active : response.finished;
    (bet.kind === 1 ? bucket.parlays : bucket.singles).push(row);
  }
  const byNewest = (a: RiskEngineProfileBet, b: RiskEngineProfileBet) => Number(b.createdAt) - Number(a.createdAt);
  for (const b of [response.active, response.finished]) {
    b.singles.sort(byNewest);
    b.parlays.sort(byNewest);
  }
  return normalizeRiskEngineBets(response);
};

/** True once the ticket appears in the wallet's bets, active or already settled. */
export function hasTicket(data: NormalizedProfileBets | undefined, ticketId: string | number): boolean {
  if (!data) return false;
  const id = String(ticketId);
  return [data.active.singles, data.active.parlays, data.finished.singles, data.finished.parlays].some((list) =>
    list.some((bet) => bet.ticketId === id),
  );
}

/**
 * Solana confirms before `sendTransaction` resolves, so the ticket is readable right away; this
 * keeps the EVM-era API (a few quick refreshes until it shows) for the screens that call it.
 */
export function pollUntilBetIndexed({
  queryClient,
  address,
  ticketId,
  onIndexed,
}: {
  queryClient: QueryClient;
  address: string;
  ticketId?: string | number | null;
  onIndexed?: () => void;
  timeoutMs?: number;
}): () => void {
  let cancelled = false;
  let tries = 0;
  const tick = async () => {
    if (cancelled) return;
    tries += 1;
    const data = await queryClient
      .fetchQuery({ queryKey: profileBetsQueryKey(address), queryFn: () => fetchProfileBets(address), staleTime: 0 })
      .catch(() => undefined);
    if (cancelled) return;
    if (ticketId != null && hasTicket(data, ticketId)) {
      onIndexed?.();
      return;
    }
    if (tries < 5) setTimeout(tick, 1_500);
  };
  void tick();
  return () => {
    cancelled = true;
  };
}
