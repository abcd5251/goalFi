import { Link } from "@tanstack/react-router";
import { capitalEfficiency, maxLoss } from "@/solana/risk";
import type { BetRow, MarketRow } from "@/hooks/useRiskBook";
import { usd } from "./format";

export function CapitalEfficiencyPanel({ bets, markets }: { bets: BetRow[]; markets: MarketRow[] }) {
  const open = bets.filter((b) => b.data.status === 0);
  const openMarkets = markets.filter((m) => m.data.status <= 1);
  const e = capitalEfficiency(
    open.map((b) => ({ stake: b.data.stake, payout: b.data.payout })),
    openMarkets.map((m) => maxLoss(m.data.matrix)),
  );
  const none = e.gross === 0n;
  const netW = none ? 0 : Math.max(2, Math.min(100, Number((e.netted * 10_000n) / e.gross) / 100));
  return (
    <section aria-label="Capital efficiency" className="rounded-[14px] border border-white/10 bg-risk-surface p-4">
      <h2 className="font-oxanium text-[15px] font-bold text-[#F1F9FF]">Capital efficiency</h2>
      {none ? (
        <p className="mt-2 font-oxanium text-[13px] leading-snug text-[#9FBAD4]">
          No open bets yet. Once bets land on both sides of a match, the house only has to lock the worst single outcome, not the sum of every payout.{" "}
          <Link to="/match" className="font-semibold text-risk-profit hover:underline">Place a bet</Link>
        </p>
      ) : (
        <>
          <p className="mt-1 font-oxanium text-[26px] font-bold leading-tight tabular-nums text-risk-profit">
            {e.freedPct.toFixed(0)}% <span className="text-[14px] font-medium text-[#F1F9FF]">of capital freed by netting</span>
          </p>
          <div className="mt-4 space-y-3 font-oxanium text-[12px]">
            <div>
              <div className="flex justify-between text-[#9FBAD4]"><span>Gross liability · Σ (payout − stake), {open.length} open bets</span><span className="tabular-nums text-[#F1F9FF]">${usd(e.gross)}</span></div>
              <div className="mt-1 h-3 rounded-[4px] bg-[#9FBAD4]/40" />
            </div>
            <div>
              <div className="flex justify-between text-[#9FBAD4]"><span>Locked after netting · Σ per-match max loss</span><span className="tabular-nums text-[#F1F9FF]">${usd(e.netted)}</span></div>
              <div className="mt-1 h-3 rounded-[4px] bg-white/10"><div className="h-full rounded-[4px] bg-risk-profit" style={{ width: `${netW}%` }} /></div>
            </div>
          </div>
          <p className="mt-3 font-oxanium text-[11px] leading-snug text-[#9FBAD4]">Opposite bets cancel inside the 39-state matrix, so LP capital backs the worst result per match instead of every ticket winning at once.</p>
        </>
      )}
    </section>
  );
}
