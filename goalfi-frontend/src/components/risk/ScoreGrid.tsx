import { useMemo, useRef, useState } from "react";
import { Eye, EyeSlash, Warning } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { redLine, stateLabel } from "@/solana/risk";
import type { Market } from "@/solana/sdk";
import { abbrTeam, cellName, compact, kickoffLabel, plural, shortTeam, signedUsd, usd } from "./format";

export type CellChange = { delta: bigint; at: number };

const STATUS = ["Open", "Suspended", "Settled", "Void"] as const;
/** Display order of the tail row: home win, draw, away win. */
const TAILS = [36, 38, 37] as const;

const lossBg = (a: number) => `rgb(var(--risk-loss) / ${a.toFixed(3)})`;
const profitBg = (a: number) => `rgb(var(--risk-profit) / ${a.toFixed(3)})`;

function cellColour(v: bigint, maxAbs: bigint): string {
  if (v === 0n) return "rgb(255 255 255 / 0.04)";
  const k = Math.min(1, Number(((v < 0n ? -v : v) * 1000n) / maxAbs) / 1000);
  // sqrt keeps small positions visible next to one dominant cell
  const a = 0.14 + Math.sqrt(k) * 0.56;
  return v < 0n ? lossBg(a) : profitBg(a * 0.9);
}

/** Row/column step for arrow keys over the 6x6 grid plus the 3-cell tail row. */
function neighbour(i: number, key: string): number {
  const tailPos = TAILS.indexOf(i as 36);
  if (i >= 36) {
    if (key === "ArrowLeft") return TAILS[Math.max(0, tailPos - 1)];
    if (key === "ArrowRight") return TAILS[Math.min(2, tailPos + 1)];
    if (key === "ArrowUp") return 30 + tailPos * 2;
    return i;
  }
  const r = Math.floor(i / 6);
  const c = i % 6;
  if (key === "ArrowLeft") return r * 6 + Math.max(0, c - 1);
  if (key === "ArrowRight") return r * 6 + Math.min(5, c + 1);
  if (key === "ArrowUp") return Math.max(0, r - 1) * 6 + c;
  if (key === "ArrowDown") return r === 5 ? TAILS[Math.floor(c / 2)] : (r + 1) * 6 + c;
  return i;
}

export function ScoreGrid({
  market,
  tvl,
  nowMs,
  changes,
  selected,
  onSelect,
  home,
  away,
  title,
  initialShowValues,
}: {
  market: Market;
  tvl: bigint;
  nowMs: number;
  changes: Record<number, CellChange> | undefined;
  selected: number | null;
  onSelect: (s: number) => void;
  home: string;
  away: string;
  title: string;
  initialShowValues: boolean;
}) {
  const [showValues, setShowValues] = useState(initialShowValues);
  const [hover, setHover] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const m = market.matrix;
  const live = market.status <= 1;

  const { maxAbs, worstIdx, worst } = useMemo(() => {
    let ma = 1n;
    let w = 0n;
    for (const v of m) {
      const a = v < 0n ? -v : v;
      if (a > ma) ma = a;
      if (v < w) w = v;
    }
    return { maxAbs: ma, worstIdx: w < 0n ? m.findIndex((v) => v === w) : -1, worst: w };
  }, [m]);

  const secs = Number(market.kickoff) - Math.floor(nowMs / 1000);
  const limit = live ? redLine(tvl, secs) : 0n;
  const worstLoss = worst < 0n ? -worst : 0n;
  const util = limit > 0n ? Number((worstLoss * 10_000n) / limit) / 100 : 0;
  const final = market.status === 2 ? (market.homeScore <= 5 && market.awayScore <= 5 ? market.homeScore * 6 + market.awayScore : market.homeScore > market.awayScore ? 36 : market.awayScore > market.homeScore ? 37 : 38) : -1;
  const empty = market.betCount === 0;
  const changedCount = changes ? Object.keys(changes).length : 0;
  // A bet nudges many cells; flash and label only the ~8 that moved most so the grid stays calm.
  const topChanged = useMemo(() => {
    const abs = (v: bigint) => (v < 0n ? -v : v);
    const entries = Object.entries(changes ?? {}).map(([k, c]) => [Number(k), c] as const);
    entries.sort((a, b) => (abs(b[1].delta) > abs(a[1].delta) ? 1 : abs(b[1].delta) < abs(a[1].delta) ? -1 : 0));
    return new Set(entries.slice(0, 8).map(([k]) => k));
  }, [changes]);

  const [rovingIdx, setRovingIdx] = useState<number>(selected ?? Math.max(0, worstIdx));
  const readout = hover ?? selected;

  const renderCell = (s: number, tail = false) => {
    const v = m[s] ?? 0n;
    const ch = topChanged.has(s) ? changes?.[s] : undefined;
    const isWorst = s === worstIdx;
    const isSel = selected === s;
    const label = `${cellName(s, home, away)}: house ${v < 0n ? "loses" : v > 0n ? "wins" : "breaks even"} ${usd(v < 0n ? -v : v)} USDC${isWorst ? ", worst case" : ""}${ch ? `, just changed by ${signedUsd(ch.delta)}` : ""}`;
    return (
      <button
        key={s}
        ref={(el) => (refs.current[s] = el)}
        type="button"
        aria-label={label}
        aria-pressed={isSel}
        tabIndex={rovingIdx === s ? 0 : -1}
        onClick={() => {
          onSelect(s);
          setRovingIdx(s);
        }}
        onMouseEnter={() => setHover(s)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => {
          setHover(s);
          setRovingIdx(s);
        }}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (!e.key.startsWith("Arrow")) return;
          e.preventDefault();
          const n = neighbour(s, e.key);
          refs.current[n]?.focus();
        }}
        className={`relative flex min-w-0 items-center justify-center rounded-[6px] font-oxanium text-[11px] font-semibold tabular-nums text-[#F1F9FF] outline-none transition-[transform,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-white motion-safe:hover:scale-[1.04] sm:text-[13px] ${
          tail ? "h-10 sm:h-10" : "aspect-square sm:aspect-[9/4]"
        } ${isSel ? "ring-2 ring-white" : isWorst ? "ring-2 ring-risk-loss" : final === s ? "ring-2 ring-[#D4FF00]" : ""} ${ch ? "motion-safe:animate-cell-pulse" : ""}`}
        style={{ background: cellColour(v, maxAbs) }}
      >
        {tail && <span className="mr-2 hidden text-[10px] font-medium text-[#9FBAD4] sm:inline">{s === 36 ? "Home 6+" : s === 37 ? "Away 6+" : "Draw 6+"}</span>}
        {showValues ? compact(v) : null}
        {isWorst && (
          <Warning size={11} weight="fill" className="absolute left-1 top-1 text-risk-loss" aria-hidden />
        )}
        {final === s && <span className="absolute right-1 top-0.5 text-[9px] text-[#D4FF00]">FT</span>}
        {ch && (
          <span aria-hidden className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-[#060A14] px-1 text-[10px] font-bold text-[#F1F9FF] motion-safe:animate-delta-rise">
            {compact(ch.delta)}
          </span>
        )}
      </button>
    );
  };

  const readoutV = readout != null ? m[readout] ?? 0n : null;

  return (
    <section aria-label="Score grid" className="rounded-[14px] border border-white/10 bg-risk-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="truncate font-oxanium text-[20px] font-bold leading-tight text-[#F1F9FF] sm:text-[24px]">{title}</h2>
          <p className="mt-0.5 font-oxanium text-[12px] text-[#9FBAD4]">
            {STATUS[market.status]} · {market.status === 2 ? `FT ${market.homeScore}–${market.awayScore}` : kickoffLabel(Number(market.kickoff), nowMs)} · {plural(market.betCount, "bet")} · ${usd(market.totalStake)} staked
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowValues((x) => !x)}
          aria-pressed={showValues}
          title="Show the house profit or loss, in dollars, inside each score cell"
          className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 font-oxanium text-[12px] text-[#F1F9FF] hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          {showValues ? <Eye size={14} aria-hidden /> : <EyeSlash size={14} aria-hidden />}
          {showValues ? "Hide $" : "Show $"}
        </button>
      </div>

      {/* Red line */}
      {live && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between font-oxanium text-[12px]">
            <span className="text-[#9FBAD4]">
              Worst case <span className="font-bold text-risk-loss">{worstLoss > 0n ? `−$${usd(worstLoss)}` : "$0.00"}</span>
            </span>
            <span className="text-[#9FBAD4]">
              Red line <span className="font-bold text-risk-line">${usd(limit)}</span>
              <span className="hidden sm:inline"> · TVL × α × λ(kickoff)</span>
            </span>
          </div>
          <div className="relative mt-1.5 h-2 rounded-full bg-white/10" role="meter" aria-label="Worst case as share of red line" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(util)}>
            <div className={`h-full rounded-full ${util > 80 ? "bg-risk-loss" : util > 50 ? "bg-risk-line" : "bg-risk-profit"}`} style={{ width: `${Math.min(100, util)}%` }} />
            <div className="absolute -top-1 right-0 h-4 w-[2px] rounded bg-risk-line" aria-hidden />
          </div>
          <p className="mt-1 text-right font-oxanium text-[11px] text-[#9FBAD4]">{util.toFixed(1)}% of the limit used<span className="hidden sm:inline">. place_bet refuses any bet that would cross it.</span></p>
        </div>
      )}

      <p className={`mt-2 hidden h-4 font-oxanium text-[12px] sm:block text-[#9FBAD4] transition-opacity duration-300 ${changedCount > 0 ? "opacity-100" : "opacity-0"}`} role="status">
        {changedCount > 0 ? `A bet just landed: ${changedCount} of 39 states moved, biggest shown.` : ""}
      </p>
      {/* Readout */}
      <div className="mt-3 flex h-9 items-center justify-between rounded-[8px] bg-risk-raised px-3 font-oxanium text-[12px] sm:text-[13px]" aria-live="polite">
        {readout != null && readoutV != null ? (
          <>
            <span className="truncate text-[#F1F9FF]">{cellName(readout, home, away)}</span>
            <span className={`shrink-0 pl-2 font-bold tabular-nums ${readoutV < 0n ? "text-risk-loss" : readoutV > 0n ? "text-risk-profit" : "text-[#9FBAD4]"}`}>House {signedUsd(readoutV)}</span>
          </>
        ) : (
          <span className="text-[#9FBAD4]">Hover or tap a score to read the house P&L</span>
        )}
      </div>

      {/* Grid */}
      <div className="mt-3">
        <div className="mb-1 grid grid-cols-[34px_repeat(6,minmax(0,1fr))] gap-1 sm:grid-cols-[64px_repeat(6,minmax(0,1fr))] sm:gap-1.5">
          <span className="truncate text-right font-oxanium text-[10px] text-[#9FBAD4]" title={`${home} goals (rows)`}>
            <span className="sm:hidden">{abbrTeam(home)}</span>
            <span className="hidden sm:inline">{shortTeam(home)}</span> ↓
          </span>
          <span className="col-span-6 truncate text-center font-oxanium text-[11px] text-[#9FBAD4]" title={`${away} goals (columns)`}>{shortTeam(away)} goals →</span>
        </div>
        <div className="relative grid grid-cols-[34px_repeat(6,minmax(0,1fr))] gap-1 sm:grid-cols-[64px_repeat(6,minmax(0,1fr))] sm:gap-1.5" role="group" aria-label={`House P&L by final score, ${home} goals down, ${away} goals across`}>
          <span />
          {[0, 1, 2, 3, 4, 5].map((c) => (
            <span key={c} className="text-center font-oxanium text-[11px] text-[#9FBAD4]" aria-hidden>
              {c}
            </span>
          ))}
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <div key={r} className="contents">
              <span className="flex items-center justify-end pr-1.5 font-oxanium text-[11px] text-[#9FBAD4]" aria-hidden>
                {r}
              </span>
              {[0, 1, 2, 3, 4, 5].map((c) => renderCell(r * 6 + c))}
            </div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1 pl-[34px] sm:gap-1.5 sm:pl-[64px]">
          {TAILS.map((s) => renderCell(s, true))}
        </div>
        <div className="mt-1 grid grid-cols-3 gap-1 pl-[34px] text-center font-oxanium text-[10px] text-[#9FBAD4] sm:hidden">
          <span>Home 6+</span>
          <span>Draw 6+</span>
          <span>Away 6+</span>
        </div>

        {empty && (
          <div className="mt-4 rounded-[10px] border border-dashed border-white/15 px-4 py-3 text-center font-oxanium text-[13px] text-[#9FBAD4]">
            No bets on this match yet, so the book is flat.{" "}
            <Link to="/match" className="font-semibold text-risk-profit underline-offset-2 hover:underline">
              Place the first bet and watch these cells move
            </Link>
            .
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-oxanium text-[11px] text-[#9FBAD4]" aria-label="Legend">
        <span>House pays</span>
        <span className="flex items-center gap-0.5" aria-hidden>
          {[1, 0.5, 0.2].map((k) => (
            <i key={k} className="h-3 w-5 rounded-[3px]" style={{ background: lossBg(0.14 + Math.sqrt(k) * 0.56) }} />
          ))}
          <i className="mx-0.5 h-3 w-5 rounded-[3px]" style={{ background: "rgb(255 255 255 / 0.04)" }} />
          {[0.2, 0.5, 1].map((k) => (
            <i key={k} className="h-3 w-5 rounded-[3px]" style={{ background: profitBg((0.14 + Math.sqrt(k) * 0.56) * 0.9) }} />
          ))}
        </span>
        <span>House keeps</span>
        <span className="tabular-nums">
          (±${usd(maxAbs, 0)} full scale, USDC)
        </span>
        <span className="flex items-center gap-1">
          <Warning size={11} weight="fill" className="text-risk-loss" aria-hidden /> worst case
        </span>
      </div>
    </section>
  );
}
