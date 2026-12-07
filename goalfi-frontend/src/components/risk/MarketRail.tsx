import { useEffect, useRef, useState } from "react";
import type { Address } from "@solana/kit";
import { maxLoss, redLine } from "@/solana/risk";
import type { Market } from "@/solana/sdk";
import { kickoffLabel, plural, shortTeam, usd } from "./format";
import { useMatchInfo } from "./useMatchInfo";

const STATUS_STYLE = [
  "text-risk-profit border-risk-profit/40",
  "text-risk-line border-risk-line/40",
  "text-[#9FBAD4] border-white/15",
  "text-[#9FBAD4] border-white/15",
] as const;
const STATUS = ["Open", "Paused", "Settled", "Void"] as const;

function useIsDesktop() {
  const q = "(min-width: 1024px)";
  const [on, setOn] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return;
    const h = () => setOn(mq.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  return on;
}

function Row({ market, tvl, nowMs, active, onSelect, chip }: { address: Address; market: Market; tvl: bigint; nowMs: number; active: boolean; onSelect: () => void; chip: boolean }) {
  const info = useMatchInfo(market.matchId);
  const live = market.status <= 1;
  const worst = maxLoss(market.matrix);
  const limit = live ? redLine(tvl, Number(market.kickoff) - Math.floor(nowMs / 1000)) : 0n;
  const pct = limit > 0n ? Math.min(100, Number((worst * 10_000n) / limit) / 100) : 0;
  const barTone = pct > 80 ? "bg-risk-loss" : pct > 50 ? "bg-risk-line" : "bg-risk-profit";
  if (chip) {
    const short = info.home && info.away ? `${shortTeam(info.home)} v ${shortTeam(info.away)}` : info.title;
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        title={info.title}
        aria-label={`${info.title}, ${STATUS[market.status]}, ${worst > 0n ? `worst case ${usd(worst)} USDC` : "flat"}, ${plural(market.betCount, "bet")}`}
        className={`w-[148px] shrink-0 snap-start rounded-[10px] border px-2.5 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${active ? "border-white/50 bg-risk-raised" : "border-white/10 bg-transparent"} ${live ? "" : "opacity-60"}`}
      >
        <div className="truncate font-oxanium text-[12px] font-semibold text-[#F1F9FF]">{short}</div>
        <div className="mt-0.5 truncate font-oxanium text-[11px] tabular-nums text-[#9FBAD4]">
          {worst > 0n ? <span className="text-risk-loss">−${usd(worst, 0)}</span> : "Flat"} · {plural(market.betCount, "bet")}
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full ${barTone}`} style={{ width: `${live ? Math.max(pct, worst > 0n ? 4 : 0) : 0}%` }} />
        </div>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`${info.title}, ${STATUS[market.status]}, worst case ${usd(worst)} USDC, ${pct.toFixed(0)} percent of red line`}
      className={`w-full shrink-0 rounded-[10px] border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
        active ? "border-white/40 bg-risk-raised" : "border-white/10 bg-transparent hover:bg-white/[0.03]"
      } ${live ? "" : "opacity-60"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="truncate font-oxanium text-[14px] font-semibold text-[#F1F9FF]" title={info.title}>{info.home && info.away ? `${shortTeam(info.home)} v ${shortTeam(info.away)}` : info.title}</span>
        <span className={`shrink-0 rounded-full border px-1.5 py-px font-oxanium text-[10px] font-semibold ${STATUS_STYLE[market.status]}`}>{STATUS[market.status]}</span>
      </div>
      <div className="mt-0.5 font-oxanium text-[11px] text-[#9FBAD4]">
        {market.status === 2 ? `FT ${market.homeScore}–${market.awayScore}` : kickoffLabel(Number(market.kickoff), nowMs)} · {plural(market.betCount, "bet")}
      </div>
      {live ? (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.max(pct, worst > 0n ? 2 : 0)}%` }} />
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
  const desktop = useIsDesktop();
  // Bring the selected market into view inside the rail (never scrolls the page), e.g. after a deep link.
  useEffect(() => {
    const c = box.current;
    const el = c?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!c || !el) return;
    const horizontal = c.scrollWidth > c.clientWidth && c.scrollHeight <= c.clientHeight + 2;
    if (horizontal) c.scrollTo({ left: Math.max(0, el.offsetLeft - c.offsetLeft - 12), behavior: "auto" });
    else c.scrollTo({ top: Math.max(0, el.offsetTop - c.offsetTop - 8), behavior: "auto" });
  }, [selected, markets.length, desktop]);
  return (
    <nav aria-label="Markets" className="rounded-[14px] border border-white/10 bg-risk-surface p-3">
      <h2 className="px-1 pb-2 font-oxanium text-[12px] font-semibold uppercase tracking-[0.12em] text-[#9FBAD4]">
        Markets · {markets.length}
        {!desktop && <span className="ml-2 font-normal normal-case tracking-normal">swipe for all →</span>}
      </h2>
      <div ref={box} className={desktop ? "relative flex max-h-[620px] flex-col gap-2 overflow-y-auto overflow-x-hidden" : "relative flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"}>
        {markets.map((m) => (
          <Row key={m.address} address={m.address} market={m.data} tvl={tvl} nowMs={nowMs} active={selected === m.address} onSelect={() => onSelect(m.address)} chip={!desktop} />
        ))}
      </div>
    </nav>
  );
}
