import { useQuery } from "@tanstack/react-query";
import { API_ORIGIN } from "@/config/constants";

/**
 * GoalFi's data moat, live. Every row is probed against the GoalFi API right now, and every
 * probe maps to the upstream providers the GoalFi data platform aggregates.
 */
const PROVIDERS = [
  { name: "API-Football (api-sports.io)", feeds: "Fixtures · live events every 20s · stats every 30s · lineups · player ratings · H2H · standings · injuries · squads · transfers · ~20 endpoints" },
  { name: "Pinnacle (via API-Football)", feeds: "Sharp reference prices, de-vigged into fair probabilities" },
  { name: "Betfair Exchange (via Odds-API.io)", feeds: "Lay prices: the 'lay shield' caps every quote at the exchange" },
  { name: "OpenAI", feeds: "5D model briefings · AI picks · transfer-rumour extraction · highlight picking" },
  { name: "OpenWeather", feeds: "Kick-off weather → 5D 'Context' score" },
  { name: "Highlightly + YouTube Data API", feeds: "Match highlight clips" },
  { name: "TheSportsDB", feeds: "Venue fallback" },
  { name: "10 newsroom RSS feeds", feeds: "BBC Sport · Guardian · Sky Sports · MARCA · Evening Standard · Mirror · football.london · …" },
];

type Probe = { label: string; source: string; path: string; count?: (j: unknown) => number | null };

const arr = (j: unknown, key?: string): number | null => {
  const v = key && j && typeof j === "object" ? (j as Record<string, unknown>)[key] : j;
  return Array.isArray(v) ? v.length : null;
};

function probes(sampleMatchId: string | null): Probe[] {
  const today = new Date().toISOString().slice(0, 10);
  const list: Probe[] = [
    { label: "Fixtures + priced markets", source: "API-Football · Pinnacle · Betfair", path: `/matches?date=${today}&timezone=UTC`, count: (j) => arr(j, "matches") },
    { label: "Newsroom", source: "RSS ×10", path: "/feed/news", count: (j) => arr(j) },
    { label: "Highlights", source: "Highlightly · YouTube", path: "/feed/highlights", count: (j) => arr(j) ?? arr(j, "items") },
    { label: "Transfer rumours", source: "RSS + OpenAI", path: "/feed/transfers", count: (j) => arr(j) ?? arr(j, "items") },
  ];
  if (sampleMatchId) {
    list.push(
      { label: "Match statistics", source: "API-Football", path: `/matches/${sampleMatchId}/stats` },
      { label: "Lineups + ratings", source: "API-Football", path: `/matches/${sampleMatchId}/lineup` },
      { label: "Momentum series", source: "API-Football", path: `/matches/${sampleMatchId}/momentum` },
      { label: "Head-to-head", source: "API-Football", path: `/matches/${sampleMatchId}/h2h` },
      { label: "Standings", source: "API-Football", path: `/matches/${sampleMatchId}/standings` },
      { label: "AI pick (5D model)", source: "GoalFi 5D · OpenAI", path: `/matches/${sampleMatchId}/ai-recommend` },
    );
  }
  return list;
}

async function runProbe(p: Probe) {
  const t0 = performance.now();
  try {
    const res = await fetch(`${API_ORIGIN}/api/v1${p.path}`, { headers: { accept: "application/json" } });
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) return { ok: false, ms, count: null as number | null };
    const json = await res.json().catch(() => null);
    return { ok: true, ms, count: p.count ? p.count(json) : null };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - t0), count: null };
  }
}

export function DataSourcesPanel({ sampleMatchId, onchainMarkets }: { sampleMatchId: string | null; onchainMarkets: number }) {
  const list = probes(sampleMatchId);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["data-source-probes", sampleMatchId],
    queryFn: () => Promise.all(list.map(runProbe)),
    staleTime: 60_000,
  });
  const live = data?.filter((r) => r.ok).length ?? 0;

  return (
    <details className="group rounded-[14px] border border-white/10 bg-risk-surface font-oxanium">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 lg:px-5 [&::-webkit-details-marker]:hidden">
        <h3 className="text-[14px] font-bold text-foreground">Data sources</h3>
        <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
          8 providers + 10 newsrooms feed {onchainMarkets} on-chain price boards{data ? ` · ${live}/${list.length} endpoints live` : ""}
        </span>
        <span className="shrink-0 text-[12px] font-semibold text-risk-profit group-open:hidden">Show</span>
        <span className="hidden shrink-0 text-[12px] font-semibold text-risk-profit group-open:inline">Hide</span>
      </summary>

      <div className="border-t border-white/5 p-4 lg:px-5">
        <div className="flex items-center justify-between">
          <p className="text-[12px] text-muted-foreground">Every row is probed against the GoalFi API right now.</p>
          <button onClick={() => void refetch()} className="text-[12px] text-risk-profit">
            {isFetching ? "Probing…" : "Re-probe"}
          </button>
        </div>

        <div className="mt-3 grid gap-1.5 lg:grid-cols-2">
          {list.map((p, i) => {
            const r = data?.[i];
            return (
              <div key={p.path} className="flex items-center gap-2 rounded-[8px] bg-risk-raised px-2.5 py-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${!r ? "bg-white/20" : r.ok ? "bg-risk-profit" : "bg-risk-loss"}`} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-foreground">{p.label}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{p.source}</div>
                </div>
                <div className="text-right text-[11px] text-muted-foreground">
                  {r?.count != null && <div className="text-foreground">{r.count} items</div>}
                  {r && <div>{r.ms} ms</div>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Upstream providers</div>
        <div className="mt-2 grid gap-x-6 gap-y-2 lg:grid-cols-2">
          {PROVIDERS.map((p) => (
            <div key={p.name}>
              <div className="text-[12px] font-semibold text-foreground">{p.name}</div>
              <div className="text-[11px] leading-snug text-muted-foreground">{p.feeds}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 rounded-[10px] border border-risk-profit/30 bg-risk-profit/5 p-3 text-[11px] leading-relaxed text-foreground/80">
          <span className="font-bold text-risk-profit">Price pipeline · </span>
          Pinnacle de-vig → re-vig with house edge (2.5% 1X2, 3% lines) → capped at Betfair lay → quantised ×1000 → keeper pushes to the
          match's Solana price board → <code>place_bet</code> books the 39-state matrix and enforces the red line in the same instruction.
        </div>
      </div>
    </details>
  );
}
