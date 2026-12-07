import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Vault as VaultIcon } from "@phosphor-icons/react";
import { PageHeader, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { RiskMatrixHeatmap } from "@/components/solana/RiskMatrixHeatmap";
import { DataSourcesPanel } from "@/components/solana/DataSourcesPanel";
import { LpPanel } from "@/components/solana/LpPanel";
import { useVaultState } from "@/hooks/useVaultReads";
import { getMatchData } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { rpc, SOLANA_CLUSTER } from "@/solana/wallet";
import {
  PROGRAM_ID,
  USDC_MINT,
  explorerAddress,
  fetchAllMarkets,
  isSandboxMarket,
  formatUsdc,
  vaultAddress,
  type Market,
} from "@/solana/sdk";
import { redLine, stateIndex } from "@/solana/risk";

const TIER_LABEL = {
  maximum: { label: "Maximum Protection", color: "#00E676" },
  standard: { label: "Standard Baseline", color: "#D4FF00" },
  reduced: { label: "Reduced Protection", color: "#FFB020" },
  shared: { label: "Fully Shared", color: "#FF6B6B" },
} as const;

const card = "rounded-[14px] border border-white/10 bg-[#0A121D] p-4";

function useMarkets() {
  return useQuery({ queryKey: ["solana-markets"], queryFn: async () => (await fetchAllMarkets(rpc)).filter((m) => !isSandboxMarket(m.data.matchId)), refetchInterval: 15_000 });
}

const VaultPage = () => {
  const { data: v } = useVaultState();
  const { data: markets } = useMarkets();
  const { data: vaultAddr } = useQuery({ queryKey: ["vault-address"], queryFn: vaultAddress, staleTime: Infinity });

  const open = useMemo(() => (markets ?? []).filter((m) => m.data.status <= 1), [markets]);
  const exposed = useMemo(
    () => [...open].filter((m) => m.data.betCount > 0).sort((a, b) => Number(b.data.maxLoss - a.data.maxLoss)),
    [open],
  );
  const settled = useMemo(() => (markets ?? []).filter((m) => m.data.status >= 2 && m.data.betCount > 0), [markets]);
  const sampleMatchId = open[0] ? String(open[0].data.matchId) : null;
  const tier = v ? TIER_LABEL[v.protectionTier] : null;

  return (
    <div className="pb-28">
      <PageHeader
        icon={<VaultIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />}
        title="House Pool"
        titleAdornment={
          <span className="shrink-0 rounded-[4px] border border-[#9945FF]/40 bg-[#9945FF]/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#C9A7FF]">
            SOLANA {SOLANA_CLUSTER.toUpperCase()}
          </span>
        }
      />

      <div className="space-y-3 px-4 pt-3">
        <Link to="/risk" className={`${card} flex items-center justify-between font-oxanium text-[13px] font-semibold text-[#F1F9FF]`}>
          <span>Open the Risk Room: live score grid, bet tape, what-if settlement</span>
          <span className="text-[#00E676]" aria-hidden>→</span>
        </Link>
        {/* Health */}
        <div className={card}>
          <div className="flex items-center justify-between">
            <h3 className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">Vault health · on-chain</h3>
            {tier && (
              <span className="rounded-full px-2 py-0.5 font-oxanium text-[10px] font-bold" style={{ color: tier.color, border: `1px solid ${tier.color}55`, background: `${tier.color}14` }}>
                {tier.label}
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Tile k="Active TVL" v={v ? `$${formatUsdc(v.tvl)}` : "—"} />
            <Tile k="NAV / gUSDC" v={v ? v.nav.toFixed(4) : "—"} />
            <Tile k="Locked (Σ match MaxLoss)" v={v ? `$${formatUsdc(v.vault.locked)}` : "—"} sub={v ? `${v.utilizationPct.toFixed(2)}% utilisation` : undefined} />
            <Tile k="Free liquidity" v={v ? `$${formatUsdc(v.free)}` : "—"} />
            <Tile k="Platform Reserve" v={v ? `$${formatUsdc(v.vault.reserve)}` : "—"} sub={v ? `${v.reserveHealthPct.toFixed(2)}% water level` : undefined} />
            <Tile k="Instant-exit fee" v={v ? `${(v.exitFeeBps / 100).toFixed(2)}%` : "—"} sub="1% → 4% → 15% with utilisation" />
            <Tile k="Volume" v={v ? `$${formatUsdc(v.vault.totalVolume)}` : "—"} sub={v ? `${v.vault.totalBets.toString()} bets` : undefined} />
            <Tile
              k="House realised P&L"
              v={v ? `${v.vault.realizedPnl >= 0n ? "+" : "−"}$${formatUsdc(v.vault.realizedPnl < 0n ? -v.vault.realizedPnl : v.vault.realizedPnl)}` : "—"}
              sub={v ? `${v.vault.settledMarkets} settlements` : undefined}
            />
          </div>
        </div>

        {/* Waterfall */}
        {v && (
          <div className={card}>
            <h3 className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">Loss waterfall</h3>
            <p className="mt-1 font-oxanium text-[12px] text-[#9FBAD4]">
              Applied on-chain at every settlement. Profit: {v.vault.reserveShareBps / 100}% is retained in the Platform Reserve.
            </p>
            <ol className="mt-3 space-y-2 font-oxanium text-[12px]">
              <Step n={1} title="LP first loss" body={`LPs absorb the first 3% of equity: up to $${formatUsdc((v.lpEquity * 300n) / 10_000n)}`} />
              <Step
                n={2}
                title="Platform Reserve"
                body={`Covers the next ${(v.reserveCapBps / 100).toFixed(1)}% of TVL (tier by water level): up to $${formatUsdc(
                  [(v.tvl * BigInt(v.reserveCapBps)) / 10_000n, v.vault.reserve].reduce((a, b) => (a < b ? a : b)),
                )}`}
              />
              <Step n={3} title="Shared" body="Anything beyond falls back on LPs pro-rata" />
            </ol>
            {v.vault.reserveCovered > 0n && (
              <p className="mt-2 font-oxanium text-[12px] text-[#00E676]">Reserve has absorbed ${formatUsdc(v.vault.reserveCovered)} of LP losses so far.</p>
            )}
          </div>
        )}

        <LpPanel />

        {/* Risk engine */}
        <div className={card}>
          <h3 className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">Risk engine · 39-state matrices</h3>
          <p className="mt-1 font-oxanium text-[12px] leading-snug text-[#9FBAD4]">
            Every match keeps its house P&L across 36 exact scores + 3 tail buckets. Each bet is booked and checked against the red line{" "}
            <span className="text-[#F1F9FF]">TVL × α(TVL) × λ(time to kickoff)</span> inside <code>place_bet</code>. Opposite flow nets out, so
            volume can exceed the limit many times over.
          </p>
          <div className="mt-2 font-oxanium text-[11px] text-[#9FBAD4]">
            {open.length} open markets on-chain · {exposed.length} with exposure
          </div>
          <div className="mt-3 space-y-2">
            {exposed.length === 0 && <p className="font-oxanium text-[12px] text-[#9FBAD4]">No open exposure yet. Place a bet from the Match tab.</p>}
            {exposed.map((m) => (
              <MarketRiskRow key={m.address} market={m.data} tvl={v?.tvl ?? 0n} />
            ))}
          </div>
          {settled.length > 0 && (
            <>
              <div className="mt-4 font-oxanium text-[12px] uppercase tracking-wider text-[#9FBAD4]">Settled</div>
              <div className="mt-2 space-y-2">
                {settled.slice(0, 5).map((m) => (
                  <MarketRiskRow key={m.address} market={m.data} tvl={v?.tvl ?? 0n} />
                ))}
              </div>
            </>
          )}
        </div>

        <DataSourcesPanel sampleMatchId={sampleMatchId} onchainMarkets={markets?.length ?? 0} />

        {/* Addresses */}
        <div className={card}>
          <h3 className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">On-chain</h3>
          <div className="mt-2 space-y-1 font-oxanium text-[12px]">
            <AddrRow k="Program" a={PROGRAM_ID} />
            {vaultAddr && <AddrRow k="Vault" a={vaultAddr} />}
            <AddrRow k="USDC (test)" a={USDC_MINT} />
          </div>
        </div>
      </div>
    </div>
  );
};

function MarketRiskRow({ market, tvl }: { market: Market; tvl: bigint }) {
  const [expanded, setExpanded] = useState(false);
  const matches = useAppStore((s) => s.matches);
  const id = String(market.matchId);
  const fromStore = matches.find((m) => m.id === id);
  const { data: fetched } = useQuery({
    queryKey: ["match-info", id],
    enabled: !fromStore,
    staleTime: 5 * 60_000,
    queryFn: () => getMatchData(id).catch(() => null),
  });
  const info = fromStore ?? fetched;
  const home = info?.homeTeam ?? "Home";
  const away = info?.awayTeam ?? "Away";
  const secs = Number(market.kickoff) - Math.floor(Date.now() / 1000);
  const limit = market.status <= 1 ? redLine(tvl, secs) : 0n;
  const pct = limit > 0n ? Math.min(100, Number((market.maxLoss * 10_000n) / limit) / 100) : 0;
  const final = market.status === 2 ? stateIndex(market.homeScore, market.awayScore) : null;
  const statusLabel = ["Open", "Suspended", `FT ${market.homeScore}-${market.awayScore}`, "Void"][market.status];

  return (
    <div className="rounded-[10px] bg-white/[0.03] p-3">
      <button className="w-full text-left" onClick={() => setExpanded((x) => !x)}>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-oxanium text-[13px] font-semibold text-[#F1F9FF]">
            {home} vs {away}
          </span>
          <span className="shrink-0 font-oxanium text-[11px] text-[#9FBAD4]">{statusLabel}</span>
        </div>
        {market.status <= 1 ? (
          <>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct > 80 ? "#FF6B6B" : pct > 50 ? "#FFB020" : "#00E676" }} />
            </div>
            <div className="mt-1 flex justify-between font-oxanium text-[11px] text-[#9FBAD4]">
              <span>Worst case −${formatUsdc(market.maxLoss)}</span>
              <span>Red line ${formatUsdc(limit)}</span>
            </div>
          </>
        ) : (
          <div className="mt-1 font-oxanium text-[11px] text-[#9FBAD4]">
            House P&L {market.housePnl >= 0n ? "+" : "−"}${formatUsdc(market.housePnl < 0n ? -market.housePnl : market.housePnl)}
          </div>
        )}
        <div className="mt-1 font-oxanium text-[11px] text-[#9FBAD4]">
          {market.betCount} bets · ${formatUsdc(market.totalStake)} singles stake{market.parlayStake > 0n ? ` · parlay legs booked` : ""} ·{" "}
          <span className="text-[#00E676]">{expanded ? "hide matrix" : "show matrix"}</span>
        </div>
      </button>
      {expanded && (
        <div className="mt-3">
          <RiskMatrixHeatmap matrix={market.matrix} finalState={final} homeTeam={home} awayTeam={away} />
        </div>
      )}
    </div>
  );
}

const Tile = ({ k, v, sub }: { k: string; v: string; sub?: string }) => (
  <div className="rounded-[10px] bg-white/[0.04] px-3 py-2.5 font-oxanium">
    <div className="text-[11px] text-[#9FBAD4]">{k}</div>
    <div className="text-[17px] font-bold text-[#F1F9FF]">{v}</div>
    {sub && <div className="text-[10px] text-[#9FBAD4]">{sub}</div>}
  </div>
);

const Step = ({ n, title, body }: { n: number; title: string; body: string }) => (
  <li className="flex gap-2">
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#00E676]/15 text-[11px] font-bold text-[#00E676]">{n}</span>
    <span>
      <span className="font-semibold text-[#F1F9FF]">{title}</span> <span className="text-[#9FBAD4]">· {body}</span>
    </span>
  </li>
);

const AddrRow = ({ k, a }: { k: string; a: string }) => (
  <div className="flex justify-between gap-2">
    <span className="text-[#9FBAD4]">{k}</span>
    <a href={explorerAddress(a)} target="_blank" rel="noreferrer" className="truncate text-[#00E676]">
      {a.slice(0, 6)}…{a.slice(-6)} ↗
    </a>
  </div>
);

export default VaultPage;
