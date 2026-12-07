import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowClockwise, PlugsConnected } from "@phosphor-icons/react";
import { useAppStore } from "@/store/useAppStore";
import { RPC_URL, useRiskBook } from "@/hooks/useRiskBook";
import { SOLANA_CLUSTER } from "@/solana/wallet";
import { maxLoss, reserveTier } from "@/solana/risk";
import { BetTape } from "@/components/risk/BetTape";
import { CapitalEfficiencyPanel } from "@/components/risk/CapitalEfficiency";
import { LiveBadge } from "@/components/risk/LiveBadge";
import { MarketRail } from "@/components/risk/MarketRail";
import { ScoreGrid } from "@/components/risk/ScoreGrid";
import { WhatIf } from "@/components/risk/WhatIf";
import { usd } from "@/components/risk/format";
import { useMatchInfo } from "@/components/risk/useMatchInfo";

const NAV = [
  { label: "Risk Room", tab: -1 },
  { label: "Feed", tab: 0 },
  { label: "Match", tab: 1 },
  { label: "Trade", tab: 2 },
  { label: "Vault", tab: 3 },
  { label: "Profile", tab: 4 },
] as const;

const TIER_NAME = { maximum: "Maximum protection", standard: "Standard", reduced: "Reduced", shared: "Shared" } as const;

function Bone({ className }: { className: string }) {
  return <div className={`rounded-[8px] bg-white/[0.06] motion-safe:animate-pulse ${className}`} aria-hidden />;
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "loss" | "profit" }) {
  return (
    <div className="rounded-[12px] border border-white/10 bg-risk-surface px-4 py-2.5">
      <div className="font-oxanium text-[11px] font-semibold uppercase tracking-[0.1em] text-[#9FBAD4]">{label}</div>
      <div className={`mt-1 truncate font-oxanium text-[22px] font-bold leading-none tabular-nums sm:text-[26px] ${tone === "loss" ? "text-risk-loss" : tone === "profit" ? "text-risk-profit" : "text-[#F1F9FF]"}`}>{value}</div>
      <div className="mt-1.5 truncate font-oxanium text-[11px] text-[#9FBAD4]">{sub ?? " "}</div>
    </div>
  );
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const RiskRoomPage = () => {
  const book = useRiskBook();
  const { vault, markets, bets, conn, loaded } = book;
  const nowMs = useNow(5_000);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const sorted = useMemo(
    () =>
      [...markets].sort((a, b) => {
        const ao = a.data.status <= 1 ? 0 : 1;
        const bo = b.data.status <= 1 ? 0 : 1;
        if (ao !== bo) return ao - bo;
        if (a.data.maxLoss !== b.data.maxLoss) return a.data.maxLoss > b.data.maxLoss ? -1 : 1;
        return Number(a.data.kickoff - b.data.kickoff);
      }),
    [markets],
  );

  const [pick, setPick] = useState<string | null>(null);
  const [cellSel, setCellSel] = useState<Record<string, number>>({});
  // Deep link from the bet receipt: /risk?market=<matchId> selects that match until the user picks another.
  const [linked] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("market")));
  const current =
    sorted.find((m) => m.address === pick) ??
    (linked ? sorted.find((m) => String(m.data.matchId) === linked) : undefined) ??
    sorted[0] ??
    null;
  const worstIdx = current ? current.data.matrix.findIndex((v) => v === current.data.matrix.reduce((m, x) => (x < m ? x : m), 0n)) : -1;
  const hasWorst = current ? current.data.matrix.some((v) => v < 0n) : false;
  const cell = current ? cellSel[current.address] ?? (hasWorst ? worstIdx : null) : null;
  const info = useMatchInfo(current?.data.matchId ?? null);

  const worstMarket = useMemo(() => {
    let best: (typeof markets)[number] | null = null;
    let bestV = 0n;
    for (const m of markets) {
      if (m.data.status > 1) continue;
      const v = maxLoss(m.data.matrix);
      if (v > bestV) {
        bestV = v;
        best = m;
      }
    }
    return { m: best, v: bestV };
  }, [markets]);
  const worstInfo = useMatchInfo(worstMarket.m?.data.matchId ?? null);
  const tier = vault ? reserveTier(vault.vault.reserve, vault.tvl) : null;
  const initialShowValues = typeof window !== "undefined" && window.matchMedia?.("(min-width: 640px)").matches;

  const offlineFirst = !loaded && conn === "offline";

  return (
    <div className="min-h-full pb-28 lg:pb-12">
      {/* Desktop top bar (the bottom nav takes over below 1024px) */}
      <header className="sticky top-0 z-30 hidden border-b border-white/10 bg-[#060A14]/95 backdrop-blur lg:block">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-8 px-8">
          <span className="font-oxanium text-[18px] font-bold tracking-tight text-[#F1F9FF]">GoalFi</span>
          <nav aria-label="Main" className="flex items-center gap-1">
            {NAV.map((n) => {
              const active = n.tab === -1;
              return (
                <button
                  key={n.label}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => !active && setActiveTab(n.tab)}
                  className={`rounded-[8px] px-3 py-1.5 font-oxanium text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${active ? "bg-white/10 font-semibold text-[#F1F9FF]" : "text-[#9FBAD4] hover:text-[#F1F9FF]"}`}
                >
                  {n.label}
                </button>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="rounded-[4px] border border-[#9945FF]/40 bg-[#9945FF]/15 px-1.5 py-0.5 font-oxanium text-[10px] font-bold text-[#C9A7FF]">SOLANA {SOLANA_CLUSTER.toUpperCase()}</span>
            <LiveBadge conn={conn} slot={book.slot} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="pb-4 pt-5 lg:pt-6">
          <div className="flex items-center justify-between lg:block">
            <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.14em] text-risk-profit">Risk Room</p>
            <span className="lg:hidden"><LiveBadge conn={conn} slot={book.slot} /></span>
          </div>
          <h1 className="mt-2 max-w-[22ch] font-oxanium text-[28px] font-bold leading-[1.1] tracking-tight text-[#F1F9FF] sm:max-w-[30ch] sm:text-[34px] lg:max-w-[46ch] lg:text-[34px]">
            Every bet on GoalFi updates a public, on-chain risk book. <span className="text-risk-profit">Watch it live.</span>
          </h1>
          <p className="mt-2 max-w-[70ch] font-oxanium lg:hidden text-[14px] leading-snug text-[#9FBAD4]">
            Each match holds the house P&L for all 39 possible results. A bet is only accepted if the worst case stays under the red line, and opposite bets cancel out.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {loaded && vault ? (
              <>
                <Kpi label="Vault TVL" value={`$${usd(vault.tvl, 0)}`} sub={`NAV ${vault.nav.toFixed(4)} · ${vault.utilizationPct.toFixed(1)}% locked`} />
                <Kpi label="Open liability" value={`$${usd(vault.vault.locked, 0)}`} sub="Σ worst case of every open match" tone={vault.vault.locked > 0n ? "loss" : undefined} />
                <Kpi label="Worst case" value={worstMarket.v > 0n ? `−$${usd(worstMarket.v, 0)}` : "$0"} sub={worstMarket.m ? worstInfo.title : "No exposure yet"} tone={worstMarket.v > 0n ? "loss" : undefined} />
                <Kpi label="Reserve health" value={`${tier?.healthPct.toFixed(1)}%`} sub={tier ? `${TIER_NAME[tier.tier]} · $${usd(vault.vault.reserve, 0)} reserve` : undefined} tone="profit" />
              </>
            ) : (
              [0, 1, 2, 3].map((i) => <Bone key={i} className="h-[92px]" />)
            )}
          </div>
        </section>

        {/* Offline banner (data kept on screen) */}
        {conn === "offline" && loaded && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-risk-loss/40 bg-risk-loss/10 px-4 py-2.5 font-oxanium text-[13px] text-[#F1F9FF]">
            <span>Lost the connection to the Solana node. Showing the last known state. Retrying{book.retryIn != null ? ` in ${book.retryIn}s` : ""}.</span>
            <button type="button" onClick={book.refresh} className="rounded-full border border-white/20 px-3 py-1 text-[12px] hover:bg-white/10">Retry now</button>
          </div>
        )}

        {offlineFirst && (
          <section role="alert" className="rounded-[14px] border border-white/10 bg-risk-surface px-6 py-12 text-center">
            <PlugsConnected size={36} className="mx-auto text-risk-loss" aria-hidden />
            <h2 className="mt-3 font-oxanium text-[20px] font-bold text-[#F1F9FF]">Can't reach the Solana node</h2>
            <p className="mx-auto mt-2 max-w-[52ch] font-oxanium text-[14px] leading-snug text-[#9FBAD4]">
              The Risk Room reads the risk book straight from the chain at <span className="text-[#F1F9FF]">{RPC_URL}</span>. On localnet, start the validator and the keeper, then this page connects on its own.
              {book.retryIn != null && ` Next attempt in ${book.retryIn}s.`}
            </p>
            <button type="button" onClick={book.refresh} className="mt-5 inline-flex items-center gap-2 rounded-full bg-risk-profit px-4 py-2 font-oxanium text-[13px] font-bold text-[#060A14] hover:opacity-90">
              <ArrowClockwise size={14} weight="bold" aria-hidden /> Try again now
            </button>
          </section>
        )}

        {!offlineFirst && !loaded && (
          <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)_340px]" aria-busy="true" aria-label="Loading risk book">
            <Bone className="h-[200px] lg:h-[560px]" />
            <Bone className="h-[560px]" />
            <div className="space-y-4">
              <Bone className="h-[260px]" />
              <Bone className="h-[200px]" />
            </div>
          </div>
        )}

        {loaded && sorted.length === 0 && (
          <section className="rounded-[14px] border border-white/10 bg-risk-surface px-6 py-12 text-center font-oxanium">
            <h2 className="text-[18px] font-bold text-[#F1F9FF]">No markets on-chain yet</h2>
            <p className="mx-auto mt-2 max-w-[48ch] text-[14px] text-[#9FBAD4]">The keeper opens a market for each fixture. Once one exists, its score grid shows up here.</p>
            <Link to="/match" className="mt-4 inline-block font-semibold text-risk-profit hover:underline">Browse matches</Link>
          </section>
        )}

        {loaded && current && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start xl:grid-cols-[300px_minmax(0,1fr)_340px]">
            <div className="lg:sticky lg:top-[72px] lg:row-span-3 xl:row-span-1">
              <MarketRail markets={sorted} tvl={vault?.tvl ?? 0n} nowMs={nowMs} selected={current.address} onSelect={setPick} />
            </div>
            <div className="min-w-0 space-y-4">
              <ScoreGrid
                key={current.address}
                market={current.data}
                tvl={vault?.tvl ?? 0n}
                nowMs={nowMs}
                changes={book.changes[current.address]}
                selected={cell}
                onSelect={(s) => setCellSel((x) => ({ ...x, [current.address]: s }))}
                home={info.home ?? "Home"}
                away={info.away ?? "Away"}
                title={info.title}
                initialShowValues={initialShowValues}
              />
              <div className="hidden xl:block">
                <BetTape bets={bets} fresh={book.freshBets} nowMs={nowMs} />
              </div>
            </div>
            <div className="grid min-w-0 content-start gap-4 lg:col-start-2 lg:grid-cols-2 xl:col-start-3 xl:grid-cols-1">
              <WhatIf market={current.data} vault={vault} selected={cell} home={info.home ?? "Home"} away={info.away ?? "Away"} />
              <CapitalEfficiencyPanel bets={bets} markets={markets} />
            </div>
            <div className="min-w-0 lg:col-start-2 xl:hidden">
              <BetTape bets={bets} fresh={book.freshBets} nowMs={nowMs} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default RiskRoomPage;
