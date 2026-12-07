import { ArrowUpRight } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { BetRow } from "@/hooks/useRiskBook";
import { explorerAddress } from "@/solana/sdk";
import { MARKET_1X2, MARKET_OVER_UNDER } from "@/solana/risk";
import { ago, usd } from "./format";
import { useMatchInfo } from "./useMatchInfo";
import { useFlowBots } from "./useFlowBots";
import { useSolanaWallet } from "@/solana/wallet";

const STATUS = ["Open", "Won", "Lost", "Refunded"] as const;

const fmtLine = (l: number) => {
  const v = l / 1000;
  return v > 0 ? `+${v}` : `${v}`;
};

function Row({ row, fresh, nowMs, who }: { row: BetRow; fresh: boolean; nowMs: number; who: "you" | "sim" | "live" }) {
  const b = row.data;
  const leg = b.legs[0];
  const info = useMatchInfo(leg.matchId);
  const parlay = b.kind === 1;
  let side: string;
  if (parlay) side = `Parlay · ${b.legCount} legs`;
  else if (leg.marketType === MARKET_1X2) side = leg.selection === 0 ? `${info.home ?? "Home"} win` : leg.selection === 1 ? "Draw" : `${info.away ?? "Away"} win`;
  else if (leg.marketType === MARKET_OVER_UNDER) side = `${leg.selection === 0 ? "Over" : "Under"} ${leg.line / 1000}`;
  else side = `${leg.selection === 0 ? info.home ?? "Home" : info.away ?? "Away"} ${fmtLine(leg.selection === 0 ? leg.line : -leg.line)}`;
  return (
    <li className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-[8px] px-2 py-2 font-oxanium sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_72px_56px_72px_24px] ${fresh ? "motion-safe:animate-row-in" : ""}`}>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-[13px] font-semibold text-[#F1F9FF]">{side}</span>
        {who === "you" ? (
          <span className="shrink-0 rounded-full bg-risk-profit px-1.5 py-px text-[10px] font-bold text-[#060A14]">You</span>
        ) : who === "sim" ? (
          <span className="shrink-0 rounded-full border border-white/15 px-1.5 py-px text-[10px] font-medium text-[#9FBAD4]" title="Automated test-USDC bets from the market flow simulator">Simulated flow</span>
        ) : (
          <span className="shrink-0 rounded-full border border-white/15 px-1.5 py-px text-[10px] font-medium text-[#F1F9FF]" title="A bet placed by another wallet">Live user</span>
        )}
      </span>
      <span className="col-span-2 order-last truncate text-[11px] text-[#9FBAD4] sm:order-none sm:col-span-1 sm:text-[12px]">{parlay ? "multi-match" : info.title}</span>
      <span className="text-right text-[13px] tabular-nums text-[#F1F9FF] sm:order-none">${usd(b.stake)}</span>
      <span className="hidden text-right text-[12px] tabular-nums text-[#9FBAD4] sm:block">{(Number(b.odds) / 1000).toFixed(2)}x</span>
      <span className="hidden text-right text-[11px] text-[#9FBAD4] sm:block">{STATUS[b.status]} · {ago(Number(b.placedAt), nowMs)}</span>
      <a href={explorerAddress(row.address)} target="_blank" rel="noreferrer" aria-label="View bet account on Solana Explorer" className="hidden justify-self-end text-[#9FBAD4] hover:text-[#F1F9FF] sm:block">
        <ArrowUpRight size={14} aria-hidden />
      </a>
    </li>
  );
}

export function BetTape({ bets, fresh, nowMs }: { bets: BetRow[]; fresh: ReadonlySet<string>; nowMs: number }) {
  const flow = useFlowBots();
  const me = useSolanaWallet((s) => s.address);
  const sorted = [...bets].sort((a, b) => Number(b.data.placedAt - a.data.placedAt)).slice(0, 12);
  return (
    <section aria-label="Bet tape" className="rounded-[14px] border border-white/10 bg-risk-surface p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-oxanium text-[15px] font-bold text-[#F1F9FF]">Bet tape</h2>
        <span className="font-oxanium text-[11px] text-[#9FBAD4]">{bets.length === 1 ? "1 bet" : `${bets.length} bets`} on-chain · newest first</span>
      </div>
      {sorted.length === 0 ? (
        <p className="mt-3 font-oxanium text-[13px] text-[#9FBAD4]">
          Nothing on the tape yet. Every bet appears here the moment it lands on-chain.{" "}
          <Link to="/match" className="font-semibold text-risk-profit hover:underline">Place the first one</Link>
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-white/5">
          {sorted.map((r) => (
            <Row key={r.address} row={r} fresh={fresh.has(r.address)} nowMs={nowMs} who={me && String(r.data.owner) === String(me) ? "you" : flow.wallets.has(String(r.data.owner)) ? "sim" : "live"} />
          ))}
        </ul>
      )}
    </section>
  );
}
