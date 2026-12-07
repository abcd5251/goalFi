import { useEffect, useRef } from "react";
import type { Address } from "@solana/kit";
import { maxLoss, redLine } from "@/solana/risk";
import type { Market } from "@/solana/sdk";
import { kickoffLabel, usd } from "./format";
import { useMatchInfo } from "./useMatchInfo";

const STATUS_STYLE = [
  "text-risk-profit border-risk-profit/40",
  "text-risk-line border-risk-line/40",
  "text-[#9FBAD4] border-white/15",
  "text-[#9FBAD4] border-white/15",
] as const;
const STATUS = ["Open", "Paused", "Settled", "Void"] as const;

function Row({ address, market, tvl, nowMs, active, onSelect }: { address: Address; market: Market; tvl: bigint; nowMs: number; active: boolean; onSelect: () => void }) {
  const info = useMatchInfo(market.matchId);
  const live = market.status <= 1;
  const worst = maxLoss(market.matrix);
  const limit = live ? redLine(tvl, Number(market.kickoff) - Math.floor(nowMs / 1000)) : 0n;
  const pct = limit > 0n ? Math.min(100, Number((worst * 10_000n) / limit) / 100) : 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`${info.title}, ${STATUS[market.status]}, worst case ${usd(worst)} USDC, ${pct.toFixed(0)} percent of red line`}
      className={`w-full min-w-[250px] shrink-0 rounded-[10px] border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white lg:min-w-0 ${
        active ? "border-white/40 bg-risk-raised" : "border-white/10 bg-transparent hover:bg-white/[0.03]"
      } ${live ? "" : "opacity-60"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="truncate font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{info.title}</span>
        <span className={`shrink-0 rounded-full border px-1.5 py-px font-oxanium text-[10px] font-semibold ${STATUS_STYLE[market.status]}`}>{STATUS[market.status]}</span>
      </div>
      <div className="mt-0.5 font-oxanium text-[11px] text-[#9FBAD4]">
        {market.status === 2 ? `FT ${market.homeScore}–${market.awayScore}` : kickoffLabel(Number(market.kickoff), nowMs)} · {market.betCount} bets
      </div>
      {live ? (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${pct > 80 ? "bg-risk-loss" : pct > 50 ? "bg-risk-line" : "bg-risk-profit"}`} style={{ width: `${Math.max(pct, worst > 0n ? 2 : 0)}%` }} />
          </div>
          <div className="mt-1 flex justify-between font-oxanium text-[11px] tabular-nums text-[#9FBAD4]">
            <span>{worst > 0n ? <span className="text-risk-loss">−${usd(worst)}</span> : "Flat"}</span>
            <span>{pct.toFixed(0)}% of ${usd(limit, 0)}</span>
          </div>
        </>
      ) : (
        <div className="mt-2 font-oxanium text-[11px] tabular-nums text-[#9FBAD4]">House P&L {market.housePnl < 0n ? "−" : "+"}${usd(market.housePnl < 0n ? -market.housePnl : market.housePnl)}</div>
      )}
    </button>
  );
}

export function MarketRail({
  markets,
  tvl,
  nowMs,
  selected,
  onSelect,
}: {
  markets: { address: Address; data: Market }[];
  tvl: bigint;
  nowMs: number;
  selected: string | null;
  onSelect: (a: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Bring the selected market into view inside the rail (never scrolls the page), e.g. after a deep link.
  useEffect(() => {
    const c = box.current;
    const el = c?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!c || !el) return;
    const horizontal = c.scrollWidth > c.clientWidth && c.scrollHeight <= c.clientHeight + 2;
    if (horizontal) c.scrollTo({ left: Math.max(0, el.offsetLeft - c.offsetLeft - 12), behavior: "auto" });
    else c.scrollTo({ top: Math.max(0, el.offsetTop - c.offsetTop - 8), behavior: "auto" });
  }, [selected, markets.length]);
  return (
    <nav aria-label="Markets" className="rounded-[14px] border border-white/10 bg-risk-surface p-3">
      <h2 className="px-1 pb-2 font-oxanium text-[12px] font-semibold uppercase tracking-[0.12em] text-[#9FBAD4]">Markets · {markets.length}</h2>
      <div ref={box} className="relative flex gap-2 overflow-x-auto pb-1 lg:max-h-[620px] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:pb-0">
        {markets.map((m) => (
          <Row key={m.address} address={m.address} market={m.data} tvl={tvl} nowMs={nowMs} active={selected === m.address} onSelect={() => onSelect(m.address)} />
        ))}
      </div>
    </nav>
  );
}
