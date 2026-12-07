import { reserveTier, simulateSettlement } from "@/solana/risk";
import type { Market, VaultState } from "@/solana/sdk";
import { cellName, signedUsd, usd } from "./format";

const SEG = [
  { key: "lp", label: "LP first loss", note: "3% of LP equity", cls: "bg-risk-loss" },
  { key: "reserve", label: "Platform Reserve", note: "", cls: "bg-risk-line" },
  { key: "pro", label: "Remaining LPs, pro rata", note: "", cls: "bg-[#9945FF]" },
] as const;

export function WhatIf({ market, vault, selected, home, away }: { market: Market; vault: VaultState | null; selected: number | null; home: string; away: string }) {
  const pnl = selected != null ? market.matrix[selected] ?? 0n : null;
  const sim = pnl != null && vault ? simulateSettlement(pnl, { lpEquity: vault.lpEquity, reserve: vault.vault.reserve, tvl: vault.tvl, reserveShareBps: BigInt(vault.vault.reserveShareBps) }) : null;
  const tier = vault ? reserveTier(vault.vault.reserve, vault.tvl) : null;
  const w = sim?.waterfall;
  const loss = pnl != null && pnl < 0n ? -pnl : 0n;
  const parts = w ? [w.lpFirst, w.reserveCover, w.shortfall] : [0n, 0n, 0n];
  const pct = (x: bigint) => (loss === 0n ? 0 : Number((x * 10_000n) / loss) / 100);

  return (
    <section aria-label="What-if settlement" className="rounded-[14px] border border-white/10 bg-risk-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-oxanium text-[15px] font-bold text-[#F1F9FF]">What if it ends…</h2>
        <span className="shrink-0 rounded-full border border-risk-live/40 px-2 py-0.5 font-oxanium text-[10px] font-semibold uppercase tracking-wide text-risk-live">Simulation on live state</span>
      </div>

      {selected == null || pnl == null ? (
        <p className="mt-3 font-oxanium text-[13px] text-[#9FBAD4]">Click a score in the grid to see what the house and the loss waterfall would do if the match ended there.</p>
      ) : (
        <>
          <p className="mt-2 font-oxanium text-[13px] text-[#9FBAD4]">{cellName(selected, home, away)}</p>
          <p className={`mt-0.5 font-oxanium text-[30px] font-bold leading-tight tabular-nums ${pnl < 0n ? "text-risk-loss" : pnl > 0n ? "text-risk-profit" : "text-[#F1F9FF]"}`}>{signedUsd(pnl)}</p>
          <p className="font-oxanium text-[11px] text-[#9FBAD4]">house P&L, from the matrix cell the program keeps on-chain</p>

          {sim && pnl < 0n && w && (
            <div className="mt-4">
              <div className="flex h-3 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`Loss split: LP first loss ${usd(w.lpFirst)}, reserve ${usd(w.reserveCover)}, remaining LPs ${usd(w.shortfall)} USDC`}>
                {SEG.map((s, i) => (
                  <div key={s.key} className={s.cls} style={{ width: `${pct(parts[i])}%` }} />
                ))}
              </div>
              <ol className="mt-3 space-y-2 font-oxanium text-[12px]">
                {SEG.map((s, i) => (
                  <li key={s.key} className="flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-2 text-[#F1F9FF]">
                      <i className={`inline-block h-2.5 w-2.5 rounded-[3px] ${s.cls}`} aria-hidden />
                      {i + 1}. {s.label}
                      <span className="hidden text-[#9FBAD4] xl:inline">{i === 1 && tier ? `cap ${tier.capBps / 100}% of TVL` : s.note}</span>
                    </span>
                    <span className="tabular-nums text-[#F1F9FF]">${usd(parts[i])}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 font-oxanium text-[11px] leading-snug text-[#9FBAD4]">
                Reserve tier {tier?.tier} ({tier?.healthPct.toFixed(1)}% water level). LPs bear ${usd(w.lpFirst + w.shortfall)} in total ({vault && vault.lpEquity > 0n ? (Number(((w.lpFirst + w.shortfall) * 1_000_000n) / vault.lpEquity) / 10_000).toFixed(2) : "0.00"}% of equity).
              </p>
            </div>
          )}
          {sim && pnl > 0n && (
            <ol className="mt-4 space-y-2 font-oxanium text-[12px]">
              <li className="flex justify-between"><span className="text-[#F1F9FF]">Platform Reserve keeps {vault ? vault.vault.reserveShareBps / 100 : 0}%</span><span className="tabular-nums text-risk-profit">+${usd(sim.toReserve)}</span></li>
              <li className="flex justify-between"><span className="text-[#F1F9FF]">LPs share the rest</span><span className="tabular-nums text-risk-profit">+${usd(sim.toLps)}</span></li>
            </ol>
          )}
          {sim && pnl === 0n && <p className="mt-3 font-oxanium text-[12px] text-[#9FBAD4]">The house breaks even here. Nothing moves in the waterfall.</p>}
          {!vault && <p className="mt-3 font-oxanium text-[12px] text-[#9FBAD4]">Vault state unavailable.</p>}
        </>
      )}
    </section>
  );
}
