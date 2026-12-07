import { useMemo, useState } from "react";
import { CaretDown, Check, Copy, ShieldCheck, ShieldWarning, X } from "@phosphor-icons/react";
import type { VaultState } from "@/solana/sdk";
import { verifySolvency, type SolvencyCheck } from "@/solana/solvency";
import type { BetRow, MarketRow } from "@/hooks/useRiskBook";

const CMD = "bun scripts/verify.ts";

function Chip({ c }: { c: SolvencyCheck }) {
  const tone = !c.pass ? "border-risk-loss/50 bg-risk-loss/15 text-risk-loss" : c.warn ? "border-risk-line/50 bg-risk-line/15 text-risk-line" : "border-risk-profit/40 bg-risk-profit/10 text-risk-profit";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-oxanium text-[10px] font-bold uppercase tracking-[0.06em] ${tone}`}>
      {c.pass ? <Check size={10} weight="bold" aria-hidden /> : <X size={10} weight="bold" aria-hidden />}
      {!c.pass ? "Fail" : c.warn ? "Flag" : "Pass"}
    </span>
  );
}

function CheckRow({ c }: { c: SolvencyCheck }) {
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2">
        <Chip c={c} />
        <div className="min-w-0">
          <div className="font-oxanium text-[12px] font-semibold leading-snug text-[#F1F9FF]">{c.label}</div>
          <p className="mt-0.5 font-oxanium text-[11px] leading-snug text-[#9FBAD4]">{c.explain}</p>
          <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 font-oxanium text-[11px] tabular-nums">
            <dt className="text-[#9FBAD4]">Expected</dt>
            <dd className="break-words text-[#F1F9FF]">{c.expected}</dd>
            <dt className="text-[#9FBAD4]">Actual</dt>
            <dd className={`break-words ${c.pass ? "text-[#F1F9FF]" : "text-risk-loss"}`}>{c.actual}</dd>
          </dl>
        </div>
      </div>
    </li>
  );
}

/** Recomputes the book's invariants in the browser from raw accounts: no trust in the UI or the keeper. */
export function SolvencyPanel({ vault, markets, bets, slot }: { vault: VaultState | null; markets: MarketRow[]; bets: BetRow[]; slot: number | null }) {
  const [open, setOpen] = useState(false);
  const [showMarkets, setShowMarkets] = useState(false);
  const [copied, setCopied] = useState(false);

  // Re-runs whenever the book refreshes (the hook hands us fresh arrays each read).
  const report = useMemo(
    () =>
      vault
        ? verifySolvency({
            vault: vault.vault,
            balance: vault.balance,
            shareSupply: vault.shareSupply,
            markets: markets.map((m) => ({ address: String(m.address), data: m.data })),
            bets: bets.map((b) => ({ address: String(b.address), data: b.data })),
          })
        : null,
    [vault, markets, bets],
  );
  if (!report) return null;

  const book = report.checks.filter((c) => c.group === "book");
  const perMarket = report.checks.filter((c) => c.group !== "book");
  const marketFails = perMarket.filter((c) => !c.pass).length;
  const flags = report.checks.filter((c) => c.pass && c.warn).length;
  const Icon = report.ok ? ShieldCheck : ShieldWarning;

  const copy = () => {
    void navigator.clipboard?.writeText(CMD).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_600);
    }).catch(() => {});
  };

  return (
    <section aria-label="Proof of solvency" className={`rounded-[14px] border bg-risk-surface p-4 ${report.ok ? "border-white/10" : "border-risk-loss/50"}`}>
      <div className="flex items-start gap-2.5">
        <Icon size={22} weight="fill" className={`mt-0.5 shrink-0 ${report.ok ? "text-risk-profit" : "text-risk-loss"}`} aria-hidden />
        <div className="min-w-0">
          <h2 className="font-oxanium text-[15px] font-bold text-[#F1F9FF]">Proof of solvency</h2>
          <p className={`mt-0.5 font-oxanium text-[13px] font-semibold leading-snug ${report.ok ? "text-risk-profit" : "text-risk-loss"}`} role="status">
            {report.passed}/{report.total} invariants {report.ok ? "hold" : "pass. The rest FAILED"}
          </p>
          <p className="mt-0.5 font-oxanium text-[11px] leading-snug text-[#9FBAD4]">
            Recomputed in your browser from {report.accounts.toLocaleString("en-US")} accounts{slot != null ? ` at slot ${slot.toLocaleString("en-US")}` : ""}. Not from our UI or keeper.
            {flags > 0 && ` ${flags} position${flags > 1 ? "s sit" : " sits"} above today's red line (flagged, not a failure).`}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-3 flex w-full items-center justify-between rounded-[8px] border border-white/10 px-3 py-1.5 font-oxanium text-[12px] font-semibold text-[#F1F9FF] hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        {open ? "Hide the checks" : "Show the checks"}
        <CaretDown size={12} weight="bold" className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div className="mt-2">
          <ul className="divide-y divide-white/10">
            {book.map((c) => <CheckRow key={c.id} c={c} />)}
          </ul>
          <button
            type="button"
            onClick={() => setShowMarkets((o) => !o)}
            aria-expanded={showMarkets}
            className="mt-1 flex w-full items-center justify-between border-t border-white/10 pt-2.5 font-oxanium text-[12px] font-semibold text-[#9FBAD4] hover:text-[#F1F9FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <span>Per match · {perMarket.length - marketFails}/{perMarket.length} pass across {markets.length} matches</span>
            <CaretDown size={12} weight="bold" className={`transition-transform ${showMarkets ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {showMarkets && (
            <ul className="max-h-[420px] divide-y divide-white/10 overflow-y-auto pr-1">
              {perMarket.map((c) => <CheckRow key={c.id} c={c} />)}
            </ul>
          )}
        </div>
      )}

      <div className="mt-3 border-t border-white/10 pt-3 font-oxanium text-[11px] text-[#9FBAD4]">
        <span>Verify yourself:</span>
        <div className="mt-1 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-[6px] bg-black/30 px-2 py-1 text-[12px] text-[#F1F9FF]">{CMD}</code>
          <button type="button" onClick={copy} aria-label="Copy verify command" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-[#F1F9FF] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            <Copy size={11} aria-hidden /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </section>
  );
}
