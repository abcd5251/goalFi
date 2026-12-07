import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, PlugsConnected, Vault as VaultIcon } from "@phosphor-icons/react";
import { PageHeader, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { DataSourcesPanel } from "@/components/solana/DataSourcesPanel";
import { LpPanel } from "@/components/solana/LpPanel";
import { chainRefetchInterval, useShareBalance, useVaultState } from "@/hooks/useVaultReads";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { RPC_URL } from "@/hooks/useRiskBook";
import { useMatchInfo } from "@/components/risk/useMatchInfo";
import { usd } from "@/components/risk/format";
import { rpc, SOLANA_CLUSTER } from "@/solana/wallet";
import {
  PROGRAM_ID,
  USDC_MINT,
  explorerAddress,
  fetchAllMarkets,
  isSandboxMarket,
  shareMintAddress,
  vaultAddress,
  type Market,
  type VaultState,
} from "@/solana/sdk";
import { redLine } from "@/solana/risk";

/** Neutral pills: a low reserve is a state to explain, not an alarm. */
const TIER_LABEL = {
  maximum: { label: "Reserve: maximum", tip: "The reserve is above 20% of the pool, so LP first-loss exposure is at its lowest." },
  standard: { label: "Reserve: standard", tip: "The reserve is 10-20% of the pool: a healthy buffer ahead of most LP capital." },
  reduced: { label: "Reserve: reduced", tip: "The reserve is 5-10% of the pool. It keeps filling from house profit." },
  shared: { label: "Reserve: building", tip: "The reserve is under 5% of the pool, so losses beyond the first 3% LP layer are shared by LPs pro rata. It fills automatically from 40% of house profit." },
} as const;

const card = "rounded-[14px] border border-white/10 bg-risk-surface p-4 lg:p-5";
const h3 = "font-oxanium text-[16px] font-bold text-foreground";
const eyebrow = "font-oxanium text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground";

function useMarkets() {
  return useQuery({
    queryKey: ["solana-markets"],
    retry: 1,
    refetchInterval: chainRefetchInterval(15_000),
    queryFn: async () => (await fetchAllMarkets(rpc)).filter((m) => !isSandboxMarket(m.data.matchId)),
  });
}

const Bone = ({ className }: { className: string }) => <div className={`rounded-[8px] bg-white/[0.06] motion-safe:animate-pulse ${className}`} aria-hidden />;

const pctOf = (part: bigint, whole: bigint) => (whole > 0n ? Number((part * 10_000n) / whole) / 100 : 0);

const VaultPage = () => {
  const vault = useVaultState();
  const { data: v } = vault;
  const marketsQ = useMarkets();
  const markets = marketsQ.data;
  const { address } = useEffectiveUser();
  const { data: shares } = useShareBalance(address);
  const { data: vaultAddr } = useQuery({ queryKey: ["vault-address"], queryFn: vaultAddress, staleTime: Infinity });
  const { data: mintAddr } = useQuery({ queryKey: ["share-mint-address"], queryFn: shareMintAddress, staleTime: Infinity });

  const open = useMemo(
    () =>
      [...(markets ?? [])]
        .filter((m) => m.data.status <= 1)
        // Exposed markets first (worst case descending), then the rest by kickoff.
        .sort((a, b) => Number(b.data.maxLoss - a.data.maxLoss) || Number(a.data.kickoff - b.data.kickoff)),
    [markets],
  );
  const sampleMatchId = open[0] ? String(open[0].data.matchId) : null;

  const offline = vault.isError && !v;
  const loading = vault.isLoading;
  const uninitialised = vault.isSuccess && v === null;
  const position = v && shares != null && v.shareSupply > 0n ? (shares * v.lpEquity) / v.shareSupply : null;

  return (
    <div className="pb-28 lg:pb-16">
      <div className="lg:hidden">
        <PageHeader
          icon={<VaultIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />}
          title="House Pool"
          titleAdornment={
            <span className="shrink-0 rounded-[4px] border border-[#9945FF]/40 bg-[#9945FF]/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#C9A7FF]">
              SOLANA {SOLANA_CLUSTER.toUpperCase()}
            </span>
          }
        />
      </div>

      <div className="space-y-4 px-4 pt-4 lg:px-8 lg:pt-8">
        {/* Hero */}
        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div>
            <p className="font-oxanium text-[12px] font-semibold uppercase tracking-[0.14em] text-risk-profit">House Pool</p>
            <h1 className="mt-1 font-oxanium text-[30px] font-bold leading-tight tracking-tight text-foreground">
              Back the house. <span className="text-risk-profit">Earn the edge.</span>
            </h1>
            <p className="mt-1 max-w-[62ch] font-oxanium text-[14px] text-muted-foreground">
              LP capital is the only counterparty to every bet. Losses hit three tiers in a fixed order, enforced on-chain at settlement.
            </p>
          </div>
          <TierPill v={v} />
        </div>

        <div className="flex lg:hidden"><TierPill v={v} /></div>

        {/* Segmented switch Pool | Risk Room (phones; desktop has the top bar) */}
        <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-white/5 p-1 font-oxanium text-[13px] font-semibold lg:hidden">
          <span className="rounded-[8px] bg-risk-profit py-2 text-center text-primary-foreground" aria-current="page">Pool</span>
          <Link to="/risk" className="rounded-[8px] py-2 text-center text-muted-foreground">Risk Room</Link>
        </div>

        {offline && <OfflineBanner onRetry={() => void vault.refetch()} retrying={vault.isFetching} />}
        {uninitialised && (
          <div className={`${card} font-oxanium text-[13px] text-muted-foreground`}>
            The vault account is not initialised on this cluster yet. Run the program's <code>initialize</code> instruction and reload.
          </div>
        )}

        {/* KPIs */}
        <section aria-label="Vault KPIs" className="grid grid-cols-2 gap-2.5 lg:grid-cols-5 lg:gap-3 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
          <Kpi loading={loading} label="Vault TVL" value={v ? `$${usd(v.tvl, 0)}` : null} sub={v ? `$${usd(v.free, 0)} free` : undefined} />
          <Kpi loading={loading} label="NAV / share" value={v ? v.nav.toFixed(4) : null} sub="gUSDC · 1.0000 at launch" />
          <Kpi
            loading={loading || (!!address && shares === undefined && !offline)}
            label="Your position"
            value={!address ? "Not connected" : position != null ? `$${usd(position)}` : null}
            sub={!address ? "Connect to deposit" : shares != null ? `${usd(shares)} gUSDC` : undefined}
            small={!address}
            tone={position != null && position > 0n ? "profit" : undefined}
          />
          <Kpi
            loading={loading}
            label="Utilisation"
            value={v ? `${v.utilizationPct.toFixed(1)}%` : null}
            sub={v ? `$${usd(v.vault.locked, 0)} locked` : undefined}
            bar={v ? v.utilizationPct : undefined}
          />
          <Kpi loading={loading} label="Exit fee now" value={v ? `${(v.exitFeeBps / 100).toFixed(2)}%` : null} sub="1% to 15% with utilisation" />
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-6">
          {/* LP panel first on phones (it is the call to action), right-hand sticky column on desktop */}
          <div className="space-y-4 lg:order-2 lg:sticky lg:top-[72px]">
            <LpPanel />
            <div className="hidden lg:block">
              <VerifyCard vaultAddr={vaultAddr} mintAddr={mintAddr} />
            </div>
          </div>

          <div className="space-y-4 lg:order-1">
            <WhyLiquidity v={v} />
            <WaterfallCard v={v} loading={loading} />
            <RedLineCard markets={open} v={v} loading={marketsQ.isLoading} />
            <PoolStats v={v} />
            <div className="lg:hidden">
              <VerifyCard vaultAddr={vaultAddr} mintAddr={mintAddr} />
            </div>
          </div>
        </div>

        <DataSourcesPanel sampleMatchId={sampleMatchId} onchainMarkets={markets?.length ?? 0} />
      </div>
    </div>
  );
};

function TierPill({ v }: { v: VaultState | null | undefined }) {
  if (!v) return null;
  const t = TIER_LABEL[v.protectionTier];
  return (
    <span className="group relative shrink-0">
      <span
        tabIndex={0}
        title={t.tip}
        aria-label={`${t.label}. ${t.tip}`}
        className="inline-flex cursor-help items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-oxanium text-[12px] font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        {t.label}
        <span className="flex size-3.5 items-center justify-center rounded-full border border-white/30 text-[9px] text-muted-foreground" aria-hidden>?</span>
      </span>
      <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-20 mt-2 hidden w-[260px] rounded-[10px] border border-white/15 bg-[#0b151f] p-3 font-oxanium text-[12px] leading-snug text-muted-foreground shadow-lg group-focus-within:block group-hover:block">
        {t.tip}
      </span>
    </span>
  );
}

function WhyLiquidity({ v }: { v: VaultState | null | undefined }) {
  const sinceLaunch = v ? (v.nav - 1) * 100 : null;
  const points = [
    ["You are the house.", "LP capital is the counterparty to every bet, and you earn the house edge built into the odds: 2.5-3% of the money wagered."],
    ["Your downside is bounded.", "Per match by the red line, and across the whole book by the TVL cap. The program refuses any bet that would break either."],
    ["Exit when you like.", "Instant exit costs 1-15% depending on utilisation. The fee stays in the pool, so it goes to the LPs who remain."],
  ] as const;
  return (
    <section className={card} aria-label="Why provide liquidity">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className={h3}>Why provide liquidity</h3>
        {sinceLaunch != null && (
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-oxanium text-[12px] tabular-nums text-muted-foreground" title="Share price (NAV) against 1.0000 at launch. Not a forecast.">
            Share price since launch{" "}
            <span className={`font-bold ${sinceLaunch >= 0 ? "text-risk-profit" : "text-foreground"}`}>
              {sinceLaunch >= 0 ? "+" : "−"}
              {Math.abs(sinceLaunch).toFixed(2)}%
            </span>
          </span>
        )}
      </div>
      <ul className="mt-3 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {points.map(([t, d]) => (
          <li key={t} className="rounded-[10px] bg-risk-raised p-3 font-oxanium">
            <div className="text-[13px] font-semibold text-foreground">{t}</div>
            <p className="mt-1 text-[12px] leading-snug text-muted-foreground">{d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function OfflineBanner({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-risk-loss/40 bg-risk-loss/10 p-4 font-oxanium">
      <PlugsConnected size={22} weight="bold" className="shrink-0 text-risk-loss" />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold text-foreground">Chain offline</div>
        <div className="text-[12px] text-muted-foreground">
          Can't reach the validator at <span className="text-foreground">{RPC_URL}</span>. Retrying with back-off; figures below are unavailable, not zero.
        </div>
      </div>
      <button onClick={onRetry} disabled={retrying} className="h-9 rounded-[8px] bg-white/10 px-4 text-[13px] font-semibold text-foreground disabled:opacity-60">
        {retrying ? "Retrying…" : "Retry now"}
      </button>
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  loading,
  bar,
  small,
  tone,
}: {
  label: string;
  value: string | null;
  sub?: string;
  loading?: boolean;
  bar?: number;
  small?: boolean;
  tone?: "profit";
}) {
  return (
    <div className="rounded-[14px] border border-white/10 bg-risk-surface px-4 py-3.5 font-oxanium">
      <div className={eyebrow}>{label}</div>
      {loading ? (
        <>
          <Bone className="mt-2 h-8 w-24" />
          <Bone className="mt-2 h-3 w-20" />
        </>
      ) : (
        <>
          <div className={`mt-1 font-bold leading-tight tabular-nums ${small ? "py-1 text-[16px] text-muted-foreground" : "text-[26px]"} ${tone === "profit" ? "text-risk-profit" : value ? "text-foreground" : "text-muted-foreground"}`}>
            {value ?? "—"}
          </div>
          {bar != null && (
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${bar > 80 ? "bg-risk-loss" : bar > 50 ? "bg-risk-line" : "bg-risk-profit"}`} style={{ width: `${Math.min(100, bar)}%` }} />
            </div>
          )}
          {sub && <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>}
        </>
      )}
    </div>
  );
}

/** Three tiers, widths proportional to the capital each can absorb. */
function WaterfallCard({ v, loading }: { v: VaultState | null | undefined; loading: boolean }) {
  const tiers = useMemo(() => {
    if (!v) return null;
    const t1 = (v.lpEquity * 300n) / 10_000n;
    const capped = (v.tvl * BigInt(v.reserveCapBps)) / 10_000n;
    const t2 = v.vault.reserve < capped ? v.vault.reserve : capped;
    const t3 = v.lpEquity > t1 ? v.lpEquity - t1 : 0n;
    return [
      { n: 1, name: "LP first loss", amount: t1, who: "LPs", rule: "First 3% of LP equity", bar: "bg-risk-line", dot: "bg-risk-line" },
      { n: 2, name: "Platform Reserve", amount: t2, who: "Reserve", rule: `Next ${(v.reserveCapBps / 100).toFixed(1)}% of TVL`, bar: "bg-risk-live", dot: "bg-risk-live" },
      { n: 3, name: "Remaining LPs", amount: t3, who: "LPs, pro rata", rule: "Anything beyond tiers 1 and 2", bar: "bg-[#9945FF]", dot: "bg-[#9945FF]" },
    ];
  }, [v]);
  const total = tiers ? tiers.reduce((a, t) => a + t.amount, 0n) : 0n;

  return (
    <section className={card} aria-label="Loss waterfall">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className={h3}>Loss waterfall</h3>
          <p className="mt-1 font-oxanium text-[12px] text-muted-foreground">If the house loses on a match, losses are absorbed top to bottom. Applied on-chain at every settlement.</p>
        </div>
        {v && <span className="hidden shrink-0 font-oxanium text-[12px] text-muted-foreground sm:block">{v.vault.reserveShareBps / 100}% of profit feeds the Reserve</span>}
      </div>

      {!loading && !tiers ? (
        <p className="mt-4 font-oxanium text-[12px] text-muted-foreground">Unavailable until the vault can be read.</p>
      ) : loading || !tiers ? (
        <Bone className="mt-4 h-10 w-full" />
      ) : (
        <>
          <div className="mt-4 flex h-10 gap-0.5 overflow-hidden rounded-[10px]" role="img" aria-label="Loss absorption by tier">
            {tiers.map((t) => (
              <div
                key={t.n}
                className={`flex min-w-[28px] items-center justify-center font-oxanium text-[12px] font-bold text-primary-foreground ${t.bar}`}
                style={{ flexGrow: Math.max(Number(pctOf(t.amount, total)), 6), flexBasis: 0 }}
              >
                {t.n}
              </div>
            ))}
          </div>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            {tiers.map((t) => (
              <li key={t.n} className="rounded-[10px] bg-risk-raised p-3 font-oxanium">
                <div className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
                  <span className={`size-2.5 rounded-full ${t.dot}`} aria-hidden />
                  {t.n}. {t.name}
                </div>
                <div className="mt-1 text-[20px] font-bold tabular-nums text-foreground">${usd(t.amount, 0)}</div>
                <div className="text-[11px] text-muted-foreground">
                  {t.rule} · {t.who}
                </div>
              </li>
            ))}
          </ol>
          {v && v.vault.reserveCovered > 0n && (
            <p className="mt-3 font-oxanium text-[12px] text-risk-profit">The Reserve has already absorbed ${usd(v.vault.reserveCovered)} of LP losses.</p>
          )}
        </>
      )}
    </section>
  );
}

function RedLineRow({ market, tvl }: { market: Market; tvl: bigint }) {
  const id = String(market.matchId);
  const info = useMatchInfo(market.matchId);
  const secs = Number(market.kickoff) - Math.floor(Date.now() / 1000);
  const limit = redLine(tvl, secs);
  const pct = limit > 0n ? Math.min(100, pctOf(market.maxLoss, limit)) : 0;
  const tone = pct > 80 ? "bg-risk-loss" : pct > 50 ? "bg-risk-line" : "bg-risk-profit";
  const name = info.title;

  return (
    <Link
      to="/risk"
      search={{ market: id } as never}
      className="group block rounded-[10px] bg-risk-raised p-3 font-oxanium transition hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[14px] font-semibold text-foreground">{name}</span>
        <span className="flex shrink-0 items-center gap-1 text-[12px] tabular-nums text-muted-foreground">
          {pct.toFixed(0)}% of line
          <ArrowUpRight size={12} weight="bold" className="text-risk-profit opacity-0 transition group-hover:opacity-100" aria-hidden />
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(pct, market.betCount > 0 ? 2 : 0)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{market.betCount > 0 ? `Worst case −$${usd(market.maxLoss)} · ${market.betCount === 1 ? "1 bet" : `${market.betCount} bets`}` : "No exposure yet"}</span>
        <span>Red line ${usd(limit, 0)}</span>
      </div>
    </Link>
  );
}

function RedLineCard({ markets, v, loading }: { markets: { address: string; data: Market }[]; v: VaultState | null | undefined; loading: boolean }) {
  const [all, setAll] = useState(false);
  const exposed = markets.filter((m) => m.data.betCount > 0);
  const shown = all ? markets : exposed.length > 0 ? exposed.slice(0, 8) : markets.slice(0, 3);
  return (
    <section className={card} aria-label="Red line per match">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className={h3}>Red line per match</h3>
          <p className="mt-1 font-oxanium text-[12px] text-muted-foreground">
            Each bet is checked in <code>place_bet</code> against <span className="text-foreground">TVL × α × λ(time to kickoff)</span>. Opposite flow nets out inside the 39-state matrix.
          </p>
        </div>
        <Link to="/risk" className="shrink-0 font-oxanium text-[12px] font-semibold text-risk-profit">
          Risk Room →
        </Link>
      </div>
      <div className="mt-3 space-y-2">
        {loading && (
          <>
            <Bone className="h-[74px] w-full" />
            <Bone className="h-[74px] w-full" />
          </>
        )}
        {!loading && !v && <p className="font-oxanium text-[12px] text-muted-foreground">Unavailable until the vault can be read.</p>}
        {!loading && !!v && markets.length === 0 && <p className="font-oxanium text-[12px] text-muted-foreground">No open markets on-chain.</p>}
        {v && shown.map((m) => <RedLineRow key={m.address} market={m.data} tvl={v.tvl} />)}
        {markets.length > shown.length && (
          <p className="pt-1 font-oxanium text-[12px] text-muted-foreground">
            +{markets.length - shown.length} more open markets with no exposure.{" "}
            <button className="font-semibold text-risk-profit" onClick={() => setAll(true)}>
              Show all
            </button>
          </p>
        )}
      </div>
    </section>
  );
}

function PoolStats({ v }: { v: VaultState | null | undefined }) {
  if (!v) return null;
  const pnl = v.vault.realizedPnl;
  const items: [string, ReactNode][] = [
    ["Platform Reserve", `$${usd(v.vault.reserve)}`],
    ["Reserve level", v.vault.reserve > 0n ? `${v.reserveHealthPct.toFixed(1)}% of pool` : "Empty, fills from house profit"],
    ["Volume", `$${usd(v.vault.totalVolume, 0)} · ${v.vault.totalBets.toString()} bets`],
    ["House realised P&L", <span key="p" className={pnl > 0n ? "text-risk-profit" : "text-foreground"}>{`${pnl >= 0n ? "+" : "−"}$${usd(pnl < 0n ? -pnl : pnl)}`}</span>],
  ];
  return (
    <section className={card} aria-label="Pool stats">
      <h3 className={h3}>Pool stats</h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 font-oxanium sm:grid-cols-4">
        {items.map(([k, val]) => (
          <div key={k}>
            <dt className="text-[11px] text-muted-foreground">{k}</dt>
            <dd className="text-[14px] font-semibold tabular-nums text-foreground">{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function VerifyCard({ vaultAddr, mintAddr }: { vaultAddr?: string; mintAddr?: string }) {
  const rows: [string, string | undefined][] = [
    ["Program", PROGRAM_ID],
    ["Vault", vaultAddr],
    ["gUSDC share mint", mintAddr],
    ["USDC (test)", USDC_MINT],
  ];
  return (
    <section className={`${card} !p-4`} aria-label="Verify on-chain">
      <div className="flex items-center gap-2">
        <h3 className="font-oxanium text-[14px] font-bold text-foreground">Verify on-chain</h3>
        <span className="ml-auto font-oxanium text-[11px] text-muted-foreground">{SOLANA_CLUSTER}</span>
      </div>
      <ul className="mt-2 divide-y divide-white/5 font-oxanium text-[12px]">
        {rows.map(([k, a]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-1.5">
            <span className="text-muted-foreground">{k}</span>
            {a ? (
              <a href={explorerAddress(a)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-risk-profit hover:underline">
                {a.slice(0, 5)}…{a.slice(-5)}
                <ArrowUpRight size={11} weight="bold" aria-hidden />
              </a>
            ) : (
              <Bone className="h-3 w-24" />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default VaultPage;
