import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchMarket, fetchVaultState, simulatePlaceBet, type Market, type Selection, type SimulatedBet, type VaultState } from "@/solana/sdk";
import { rpc, useSolanaWallet } from "@/solana/wallet";
import {
  ERR,
  MIN_STAKE,
  combinedOdds,
  maxAcceptedStake,
  programLine,
  wouldAccept,
  wouldAcceptParlay,
  type LegInput,
  type RiskDecision,
} from "@/solana/risk";

/** One leg of the slip as the UI encodes it (`lineValue` is home-referenced, goals x1000). */
export interface PreviewLeg {
  matchId: string;
  label: string;
  marketType: number;
  selectionIndex: number;
  homeLine: number;
}

export interface PreviewLegInfo {
  matchId: string;
  label: string;
  /** Market account as read from the chain just now. */
  market: Market;
  /** Odds x1000 on the on-chain price board (what the program books at). */
  odds: number;
}

export type RiskPreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "offline" }
  | { status: "unavailable"; reason: string }
  | {
      status: "ready";
      decision: RiskDecision;
      legs: PreviewLegInfo[];
      vault: VaultState;
      stake: bigint;
      /** Largest stake the program would accept (set when the bet is refused). */
      maxStake: bigint | null;
      /** The send button should be disabled: the program is certain to refuse it. */
      blocking: boolean;
      /**
       * The program's own verdict: the exact bet transaction simulated against the live chain as the
       * connected wallet (no signature, nothing sent). `null` while no wallet is connected or before
       * the first answer; the TS mirror above is the instant estimate meanwhile.
       */
      sim: SimState | null;
    };

export type SimState =
  | { status: "pending" }
  /** `stale`: the answer is for a previous stake / board refresh and a newer one is on its way. */
  | { status: "done"; result: SimulatedBet; stale: boolean };

/** Refusals the preview is sure about; anything else (stale odds, closed market) is left to the program. */
const BLOCKING: number[] = [ERR.RedLineExceeded, ERR.InsufficientFreeLiquidity, ERR.PayoutCapped];

export const RISK_PREVIEW_KEY = "solana-market";

/**
 * Reads the on-chain Market(s) and the vault and runs the program's own acceptance check
 * (`wouldAccept`) against the slip, so the player sees the refusal before signing.
 */
export function useRiskPreview({ legs, stake, enabled }: { legs: PreviewLeg[]; stake: bigint; enabled: boolean }): RiskPreviewState {
  const ids = legs.map((l) => l.matchId).join(",");
  const query = useQuery({
    queryKey: [RISK_PREVIEW_KEY, "risk-preview", ids],
    enabled: enabled && legs.length > 0,
    refetchInterval: 8_000,
    staleTime: 3_000,
    retry: false,
    queryFn: async () => {
      const [vault, markets] = await Promise.all([fetchVaultState(rpc), Promise.all(legs.map((l) => fetchMarket(rpc, l.matchId)))]);
      return { vault, markets, at: Date.now() };
    },
  });

  const data = query.data;
  const wallet = useSolanaWallet((s) => s.address);

  // The selections exactly as `place_bet` / `place_parlay` will receive them, at the board odds.
  const selections = useMemo(() => {
    if (!data || legs.length === 0) return null;
    const out: Selection[] = [];
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i];
      const market = data.markets[i];
      const line = programLine(l.marketType, l.selectionIndex, l.homeLine);
      const slot = market?.slots.find((s) => s.active === 1 && s.marketType === l.marketType && s.selection === l.selectionIndex && s.line === line);
      if (!slot || slot.odds === 0) return null;
      out.push({ matchId: l.matchId, marketType: l.marketType, selectionIndex: l.selectionIndex, line, minOdds: slot.odds });
    }
    return out;
  }, [data, legs]);

  const simKey = selections ? `${wallet}|${stake}|${selections.map((s) => `${s.matchId}:${s.marketType}:${s.selectionIndex}:${s.line}:${s.minOdds}`).join(",")}|${data?.at}` : "";
  const simQuery = useQuery({
    queryKey: [RISK_PREVIEW_KEY, "risk-sim", simKey],
    enabled: enabled && !!wallet && !!selections && stake >= MIN_STAKE,
    staleTime: 3_000,
    retry: false,
    placeholderData: (prev) => prev,
    queryFn: () =>
      simulatePlaceBet(
        rpc,
        wallet!,
        selections!,
        stake,
        selections!.length > 1 ? BigInt(combinedOdds(selections!.map((s) => s.minOdds))) : undefined,
      ),
  });
  const { data: simData, isPlaceholderData: simOld, isFetching: simFetching, error: simError } = simQuery;
  const sim = useMemo<SimState | null>(() => {
    if (!enabled || !wallet || !selections || stake < MIN_STAKE) return null;
    if (simData) return { status: "done", result: simData, stale: simOld || simFetching };
    if (simError) return { status: "done", result: { ok: false, code: null, message: simError.message?.slice(0, 120) || "simulation failed" }, stale: false };
    return { status: "pending" };
  }, [enabled, wallet, selections, stake, simData, simOld, simFetching, simError]);

  return useMemo<RiskPreviewState>(() => {
    if (!enabled || legs.length === 0 || stake <= 0n) return { status: "idle" };
    if (!data) return query.isError ? { status: "offline" } : { status: "loading" };
    if (!data.vault) return { status: "unavailable", reason: "the House Pool is not initialised" };

    const infos: PreviewLegInfo[] = [];
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i];
      const market = data.markets[i];
      if (!market) return { status: "unavailable", reason: `${l.label} is not on-chain yet` };
      const line = programLine(l.marketType, l.selectionIndex, l.homeLine);
      const slot = market.slots.find((s) => s.active === 1 && s.marketType === l.marketType && s.selection === l.selectionIndex && s.line === line);
      if (!slot || slot.odds === 0) return { status: "unavailable", reason: `this selection is not on the on-chain price board for ${l.label}` };
      infos.push({ matchId: l.matchId, label: l.label, market, odds: slot.odds });
    }

    const nowSecs = Math.floor(Date.now() / 1000);
    const inputs: LegInput[] = infos.map((info, i) => ({
      marketType: legs[i].marketType,
      selection: legs[i].selectionIndex,
      line: programLine(legs[i].marketType, legs[i].selectionIndex, legs[i].homeLine),
      odds: BigInt(info.odds),
      matrix: [...info.market.matrix],
      oldLoss: info.market.maxLoss,
      secsToKickoff: Number(info.market.kickoff) - nowSecs,
    }));
    const { tvl } = data.vault;
    const locked = data.vault.vault.locked;
    const decide = (s: bigint) =>
      inputs.length === 1 ? wouldAccept({ leg: inputs[0], stake: s, tvl, locked }) : wouldAcceptParlay({ legs: inputs, stake: s, tvl, locked });
    const decision = decide(stake);
    const mirrorBlocks = !decision.accepted && decision.error !== null && BLOCKING.includes(decision.error);
    // A fresh simulation is authoritative: it refuses for reasons the mirror cannot see (stale odds,
    // closed market, pause) and clears a mirror refusal that came from a stale read.
    const fresh = sim?.status === "done" && !sim.stale ? sim.result : null;
    const programRefuses = fresh !== null && !fresh.ok && fresh.code !== null;
    const blocking = fresh?.ok ? false : programRefuses || mirrorBlocks;
    return {
      status: "ready",
      decision,
      legs: infos,
      vault: data.vault,
      stake,
      maxStake: mirrorBlocks ? maxAcceptedStake(decide, stake) : null,
      blocking,
      sim,
    };
    // `data.at` changes on every refetch, which is what re-reads the clock for the red line.
  }, [enabled, legs, stake, data, query.isError, sim]);
}
