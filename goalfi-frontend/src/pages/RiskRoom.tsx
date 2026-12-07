import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowClockwise, ArrowSquareOut, CaretDown, PlugsConnected, Wallet } from "@phosphor-icons/react";
import { useAppStore } from "@/store/useAppStore";
import { RPC_URL, useRiskBook } from "@/hooks/useRiskBook";
import { SOLANA_CLUSTER, disconnectWallet, useSolanaWallet } from "@/solana/wallet";
import { useConnectModal } from "@/components/auth/SolanaConnectModal";
import { deployment, explorerAddress } from "@/solana/sdk";
import { maxLoss, reserveTier } from "@/solana/risk";
import { BetTape } from "@/components/risk/BetTape";
import { CapitalEfficiencyPanel } from "@/components/risk/CapitalEfficiency";
import { LiveBadge } from "@/components/risk/LiveBadge";
import { MarketRail } from "@/components/risk/MarketRail";
import { SolvencyPanel } from "@/components/risk/SolvencyPanel";
import { ScoreGrid } from "@/components/risk/ScoreGrid";
import { WhatIf } from "@/components/risk/WhatIf";
import { shortTeam, usd } from "@/components/risk/format";
import { useMatchInfo } from "@/components/risk/useMatchInfo";

const NAV = [
  { label: "Risk Room", tab: -1 },
  { label: "Feed", tab: 0 },
  { label: "Match", tab: 1 },
  { label: "Trade", tab: 2 },
  { label: "Vault", tab: 3 },
  { label: "Profile", tab: 4 },
] as const;


function Bone({ className }: { className: string }) {
  return <div className={`rounded-[8px] bg-white/[0.06] motion-safe:animate-pulse ${className}`} aria-hidden />;
}

function Kpi({ label, value, sub, tone, hint }: { label: string; value: string; sub?: string; tone?: "loss" | "warn"; hint?: string }) {
  return (
    <div className="rounded-[12px] border border-white/10 bg-risk-surface px-3.5 py-2.5 lg:px-4" title={hint}>
      <div className="font-oxanium text-[11px] font-semibold uppercase tracking-[0.1em] text-[#9FBAD4]">{label}</div>
      <div className={`mt-1 truncate font-oxanium text-[22px] font-bold leading-none tabular-nums sm:text-[24px] ${tone === "loss" ? "text-risk-loss" : tone === "warn" ? "text-risk-line" : "text-[#F1F9FF]"}`}>{value}</div>
      <div className="mt-1 min-h-[2.4em] font-oxanium text-[11px] leading-[1.2] text-[#9FBAD4]">{sub ?? " "}</div>
    </div>
  );
}

/** Compact dollar amount for context lines: $24.9k, $1.2M. */
function usdShort(base: bigint): string {
  const v = Number(base) / 1e6;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `$${(v / 1000).toFixed(1)}k`;
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function WalletPill() {
  const address = useSolanaWallet((w) => w.address);
  const status = useSolanaWallet((w) => w.status);
  const openConnect = useConnectModal((m) => m.open);
  if (address) {
    const a = String(address);
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-risk-surface py-1 pl-3 pr-1 font-oxanium text-[12px] text-[#F1F9FF]">
        <span className="h-2 w-2 rounded-full bg-risk-profit" aria-hidden />
        <span className="tabular-nums" title={a}>{a.slice(0, 4)}…{a.slice(-4)}</span>
        <button type="button" onClick={() => void disconnectWallet()} className="rounded-full px-2 py-0.5 text-[11px] text-[#9FBAD4] hover:bg-white/10 hover:text-[#F1F9FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">Disconnect</button>
      </span>
    );
  }
  return (
    <button type="button" onClick={openConnect} disabled={status === "connecting"} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 font-oxanium text-[12px] font-semibold text-[#F1F9FF] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
      <Wallet size={14} aria-hidden /> {status === "connecting" ? "Connecting…" : "Connect wallet"}
    </button>
  );
}

const STEPS = [
  { n: "1", t: "You bet", d: "Pick a result. Stake and odds go straight to the GoalFi program on Solana." },
  { n: "2", t: "The risk book updates", d: "In the same transaction, the house profit or loss for all 39 final scores is rewritten. Opposite bets cancel out." },
  { n: "3", t: "Over the red line? Refused", d: "The program rejects any bet that would push the worst case past the limit for that match." },
] as const;

function HowItWorks() {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches);
  return (
    <section aria-label="How it works" className="rounded-[12px] border border-white/10 bg-risk-surface px-4 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex items-center gap-1.5 font-oxanium text-[12px] font-semibold uppercase tracking-[0.12em] text-[#9FBAD4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white lg:pointer-events-none"
        >
          How it works
          <CaretDown size={12} weight="bold" className={`transition-transform lg:hidden ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <a href={explorerAddress(deployment.programId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-oxanium text-[12px] font-semibold text-risk-profit hover:underline">
          View program <ArrowSquareOut size={12} aria-hidden />
        </a>
      </div>
      {open && (
        <ol className="mt-2.5 grid gap-2.5 pb-1 md:grid-cols-3 md:gap-4">
          {STEPS.map((st) => (
            <li key={st.n} className="flex gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 font-oxanium text-[11px] font-bold text-[#F1F9FF]" aria-hidden>{st.n}</span>
              <div>
                <div className="font-oxanium text-[13px] font-semibold text-[#F1F9FF]">{st.t}</div>
                <p className="mt-0.5 font-oxanium text-[12px] leading-snug text-[#9FBAD4]">{st.d}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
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
  const requestMatchDetail = useAppStore((s) => s.requestMatchDetail);
  const router = useRouter();

  // Exposed, soonest-first at first sight; after that the order is frozen so nothing jumps under the user's cursor.
  // Markets that appear later are appended.
  const order = useRef<string[]>([]);
  const sorted = useMemo(() => {
    const initial = (a: (typeof markets)[number], b: (typeof markets)[number]) => {
      const ao = a.data.status <= 1 ? 0 : 1;
      const bo = b.data.status <= 1 ? 0 : 1;
      if (ao !== bo) return ao - bo;
      if (a.data.maxLoss !== b.data.maxLoss) return a.data.maxLoss > b.data.maxLoss ? -1 : 1;
      return Number(a.data.kickoff - b.data.kickoff);
    };
    const known = new Map(order.current.map((a, i) => [a, i]));
    const seen = markets.filter((m) => known.has(m.address)).sort((a, b) => known.get(a.address)! - known.get(b.address)!);
    const fresh = markets.filter((m) => !known.has(m.address)).sort(initial);
    const out = [...seen, ...fresh];
    order.current = out.map((m) => m.address);
    return out;
  }, [markets]);

  const [pick, setPick] = useState<string | null>(null);
  const [cellSel, setCellSel] = useState<Record<string, number>>({});
  // Deep link from the bet receipt / vault: /risk?market=<matchId> selects that match until the user picks another.
  const [linked] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("market")));
  // Selection changes only on a click or a deep link: the first choice is pinned and then never re-derived.
  const [pinned, setPinned] = useState<string | null>(null);
  useEffect(() => {
    if (pinned || sorted.length === 0) return;
    const l = linked ? sorted.find((m) => String(m.data.matchId) === linked) : undefined;
    setPinned((l ?? sorted[0]).address);
  }, [pinned, sorted, linked]);
  const current =
    sorted.find((m) => m.address === (pick ?? pinned)) ??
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
            <WalletPill />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1440px] flex-col px-4 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="order-1 pb-3 pt-3 lg:pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.14em] text-risk-profit">Risk Room</p>
            <div className="flex items-center gap-2"><LiveBadge conn={conn} slot={book.slot} /><WalletPill /></div>
          </div>
          <div className="mt-2 flex flex-col gap-3 lg:mt-0 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
            <div className="min-w-0">
              <p className="hidden font-oxanium text-[12px] font-semibold uppercase tracking-[0.14em] text-risk-profit lg:block">Risk Room</p>
              <h1 className="max-w-[30ch] font-oxanium text-[20px] font-bold leading-[1.15] tracking-tight text-[#F1F9FF] sm:text-[26px] sm:max-w-[34ch] lg:mt-1 lg:max-w-[56ch] lg:text-[26px]">
                Every bet on GoalFi updates a public, on-chain risk book. <span className="text-risk-profit">Watch it live.</span>
              </h1>
            </div>
            {current && (
              <button
                type="button"
                onClick={() => {
                  requestMatchDetail(String(current.data.matchId), "Market");
                  router.history.push(`/match?fixture=${encodeURIComponent(String(current.data.matchId))}`);
                }}
                className="inline-flex shrink-0 items-center justify-center gap-2 self-stretch rounded-full bg-risk-profit px-5 py-2 sm:self-start lg:py-2.5 font-oxanium text-[14px] font-bold text-[#060A14] hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white lg:self-auto"
              >
                Bet on {info.home && info.away ? `${shortTeam(info.home)} v ${shortTeam(info.away)}` : "this match"} →
              </button>
            )}
          </div>
        </section>

        <section aria-label="Key numbers" className="order-3 mb-3 grid grid-cols-2 gap-2.5 lg:order-2 lg:mb-3 lg:grid-cols-4 lg:gap-3">
          {loaded && vault ? (
            <>
              <Kpi label="Vault pool" value={`$${usd(vault.tvl, 0)}`} sub={`LP money behind every bet · ${vault.utilizationPct.toFixed(1)}% in use`} />
              <Kpi
                label="Most the house can lose"
                value={`$${usd(vault.vault.locked, 0)}`}
                sub={`of a ${usdShort(vault.tvl)} pool${vault.tvl > 0n ? ` (${(Number((vault.vault.locked * 10_000n) / vault.tvl) / 100).toFixed(1)}%)` : ""} if every open match ends at its worst score`}
                tone={vault.tvl > 0n && vault.vault.locked * 2n > vault.tvl ? "loss" : undefined}
                hint="Sum of the worst case of every open match"
              />
              <Kpi
                label="Riskiest match"
                value={worstMarket.v > 0n ? `$${usd(worstMarket.v, 0)}` : "None yet"}
                sub={worstMarket.m ? `${worstInfo.title}, biggest single-match loss` : "No open bets, so nothing at risk"}
                hint="The open match with the largest worst-case loss"
              />
              <Kpi
                label="Safety reserve"
                value={vault.vault.reserve > 0n ? `$${usd(vault.vault.reserve, 0)}` : "Empty"}
                sub={
                  vault.vault.reserve > 0n
                    ? `${tier?.healthPct.toFixed(1)}% of the pool. Absorbs losses after the first 3% LP layer`
                    : `Fills from ${vault.vault.reserveShareBps / 100}% of house profit`
                }
                tone={tier?.tier === "reduced" ? "warn" : undefined}
                hint="A buffer funded by house profit that absorbs losses before most LPs do"
              />
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <Bone key={i} className="h-[92px]" />)
          )}
        </section>

        {loaded && (
          <div className="order-4 mb-3 lg:order-3 lg:mb-4">
            <HowItWorks />
          </div>
        )}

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
          <div className="order-2 mb-4 grid grid-cols-[minmax(0,1fr)] gap-3 lg:order-4 lg:gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start xl:grid-cols-[300px_minmax(0,1fr)_340px]">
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
              <div className="min-w-0 lg:col-span-2 xl:col-span-1">
                <SolvencyPanel vault={vault} markets={book.rawMarkets} bets={book.rawBets} slot={book.slot} />
              </div>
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
