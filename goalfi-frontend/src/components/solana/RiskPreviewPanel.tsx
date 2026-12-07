import { useState } from "react";
import { CheckCircle, ShieldCheck, WarningOctagon, Gauge as GaugeIcon } from "@phosphor-icons/react";
import { RiskMatrixHeatmap } from "@/components/solana/RiskMatrixHeatmap";
import { usd } from "@/components/risk/format";
import type { RiskPreviewState, SimState } from "@/hooks/useRiskPreview";
import { ERROR_NAMES } from "@/solana/sdk";
import { ERR, MIN_STAKE, alphaBps, lambdaBps, type LegRisk, type RiskVerdictKind } from "@/solana/risk";

const ERROR_NAME: Record<number, string> = {
  [ERR.RedLineExceeded]: "RedLineExceeded",
  [ERR.InsufficientFreeLiquidity]: "InsufficientFreeLiquidity",
  [ERR.PayoutCapped]: "PayoutCapped",
  [ERR.AmountTooSmall]: "AmountTooSmall",
  [ERR.InvalidOdds]: "InvalidOdds",
  [ERR.InvalidLegCount]: "InvalidLegCount",
};

const pct = (n: number) => `${n >= 999 ? ">999" : n.toFixed(n >= 10 ? 0 : 1)}%`;
const mulPct = (bps: bigint) => `${Number(bps) / 100}%`;

function Chip({ kind, usedPct, error }: { kind: RiskVerdictKind; usedPct: number; error: number | null }) {
  if (kind === "refused") {
    const name = error !== null ? `${ERROR_NAME[error] ?? ERROR_NAMES[error - 6000] ?? "Error"} ${error}` : "refused";
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-risk-loss/15 px-2 py-[3px] font-oxanium text-[11px] font-semibold text-risk-loss ring-1 ring-inset ring-risk-loss/40">
        <WarningOctagon size={13} weight="fill" aria-hidden />
        Will be refused on-chain ({name})
      </span>
    );
  }
  if (kind === "reduces" || kind === "neutral") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-[3px] font-oxanium text-[11px] font-semibold text-primary ring-1 ring-inset ring-primary/40">
        <ShieldCheck size={13} weight="fill" aria-hidden />
        {kind === "reduces" ? "Reduces house risk — always accepted" : "Doesn't raise house risk — always accepted"}
      </span>
    );
  }
  const hot = usedPct >= 80;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-[3px] font-oxanium text-[11px] font-semibold ring-1 ring-inset ${
        hot ? "bg-risk-line/15 text-risk-line ring-risk-line/40" : "bg-risk-live/15 text-risk-live ring-risk-live/40"
      }`}
    >
      <CheckCircle size={13} weight="fill" aria-hidden />
      Within red line ({Math.round(usedPct)}% used)
    </span>
  );
}

/** Worst case before/after against the red line. The track runs to whichever is largest so a breach is visible. */
function RedLineGauge({ leg, refused }: { leg: LegRisk; refused: boolean }) {
  const top = [leg.limit, leg.newLoss, leg.oldLoss].reduce((m, v) => (v > m ? v : m), 1n);
  const at = (v: bigint) => `${Math.min(100, Number((v * 10_000n) / top) / 100)}%`;
  const over = leg.newLoss > leg.limit;
  const fill = refused || over ? "bg-risk-loss" : leg.usedPct >= 80 ? "bg-risk-line" : "bg-primary";
  return (
    <div>
      <div className="relative h-2 w-full rounded-full bg-risk-raised" role="meter" aria-valuemin={0} aria-valuemax={Number(top)} aria-valuenow={Number(leg.newLoss)} aria-label="Worst case against the red line">
        <div className={`absolute inset-y-0 left-0 rounded-full ${fill} transition-[width] duration-300`} style={{ width: at(leg.newLoss) }} />
        <div className="absolute -inset-y-[2px] w-[2px] -translate-x-1/2 rounded-full bg-foreground" style={{ left: at(leg.oldLoss) }} title="Worst case now" />
        <div className="absolute -inset-y-[3px] w-[2px] rounded-full bg-risk-line" style={{ left: at(leg.limit) }} title="Red line" />
      </div>
      <div className="mt-1 flex justify-between font-oxanium text-[10px] text-muted-foreground">
        <span>0</span>
        <span className="text-risk-line">Red line {usd(leg.limit)}</span>
      </div>
    </div>
  );
}

/**
 * The program's own answer: the exact transaction simulated against the live chain (no signature).
 * Shown under the instant TS estimate; when they disagree the simulation wins.
 */
function ProgramCheck({ sim, mirrorAccepted }: { sim: SimState | null; mirrorAccepted: boolean }) {
  const base = "mt-2 flex items-start gap-1.5 rounded-[8px] px-2 py-1.5 font-oxanium text-[11px] leading-[16px]";
  if (!sim) {
    return (
      <p className={`${base} bg-risk-raised/60 text-muted-foreground`} data-testid="program-check" data-state="no-wallet">
        Connect a wallet to also simulate this exact transaction against the program.
      </p>
    );
  }
  if (sim.status === "pending") {
    return (
      <p className={`${base} bg-risk-raised/60 text-muted-foreground`} data-testid="program-check" data-state="pending" aria-busy="true">
        Simulating this transaction against the program…
      </p>
    );
  }
  const r = sim.result;
  const dim = sim.stale ? " opacity-60" : "";
  if (r.ok) {
    return (
      <p className={`${base} bg-primary/10 text-foreground${dim}`} data-testid="program-check" data-state="accepted" role="status">
        <CheckCircle size={13} weight="fill" className="mt-[1px] shrink-0 text-primary" aria-hidden />
        <span>
          <span className="font-semibold text-primary">Program check: accepted.</span> Simulated on-chain just now: payout {usd(r.payout)} USDC
          {r.rebateBps > 0 ? ` (rebate +${(r.rebateBps / 100).toFixed(2)}%)` : ""}, worst case {usd(r.maxLossBefore)} → {usd(r.maxLossAfter)}.
          {!mirrorAccepted && " The estimate above used an older read; the program has the final say."}
        </span>
      </p>
    );
  }
  if (r.code !== null) {
    return (
      <p className={`${base} bg-risk-loss/10 text-foreground${dim}`} data-testid="program-check" data-state="refused" data-code={r.code} role="alert">
        <WarningOctagon size={13} weight="fill" className="mt-[1px] shrink-0 text-risk-loss" aria-hidden />
        <span>
          <span className="font-semibold text-risk-loss">
            Program check: refused ({ERROR_NAMES[r.code - 6000] ?? "error"} {r.code}).
          </span>{" "}
          {r.message}.
        </span>
      </p>
    );
  }
  return (
    <p className={`${base} bg-risk-raised/60 text-muted-foreground${dim}`} data-testid="program-check" data-state="unavailable">
      Couldn't simulate ({r.message}). The estimate above still applies; the program checks again when you sign.
    </p>
  );
}

export function RiskPreviewPanel({
  state,
  isParlay,
  onUseStake,
  disabled,
}: {
  state: RiskPreviewState;
  isParlay: boolean;
  onUseStake: (stake: bigint) => void;
  disabled?: boolean;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const shell = "mb-4 rounded-[10px] border border-foreground/[0.07] bg-risk-surface p-3";
  const title = (
    <div className="mb-2 flex items-center gap-1.5 font-oxanium text-[12px] font-semibold uppercase tracking-[0.6px] text-foreground">
      <GaugeIcon size={14} className="text-risk-live" aria-hidden />
      Risk preview
    </div>
  );

  if (state.status === "idle") return null;
  if (state.status === "loading") {
    return (
      <div className={shell} aria-busy="true" data-testid="risk-preview-loading">
        {title}
        <div className="h-[92px] animate-pulse rounded-[8px] bg-risk-raised" />
      </div>
    );
  }
  if (state.status === "offline" || state.status === "unavailable") {
    return (
      <div className={shell} data-testid="risk-preview-unavailable">
        {title}
        <p className="font-oxanium text-[12px] text-muted-foreground">
          Risk preview unavailable — {state.status === "offline" ? "chain offline" : state.reason}. You can still place the bet; the program checks it again on-chain.
        </p>
      </div>
    );
  }

  const { decision, legs, vault, maxStake, stake, sim } = state;
  const fresh = sim?.status === "done" && !sim.stale ? sim.result : null;
  // a fresh simulated refusal overrides an accepting estimate (the chip shows the program's code)
  const simRefusal = fresh && !fresh.ok && fresh.code !== null ? fresh.code : null;
  const refused = !decision.accepted || simRefusal !== null;
  // Which leg the grid shows: the one the player tapped, else the first refused leg, else the first.
  const firstRefused = decision.legs.findIndex((l) => !l.accepted);
  const f = Math.min(picked ?? Math.max(0, firstRefused), decision.legs.length - 1);
  const leg = decision.legs[f];
  const info = legs[f];
  const wins = leg.mask.filter(Boolean).length;
  const scale = [...leg.matrixBefore, ...leg.matrixAfter].reduce((m, v) => {
    const a = v < 0n ? -v : v;
    return a > m ? a : m;
  }, 1n);
  const secs = Number(info.market.kickoff) - Math.floor(Date.now() / 1000);
  const alpha = alphaBps(vault.tvl);
  const lambda = lambdaBps(secs);
  const headline = decision.legs.reduce((a, b) => (b.usedPct > a.usedPct ? b : a));
  const subject = isParlay ? `Leg ${f + 1}` : "Your bet";
  const money = (v: bigint) => `$${usd(v, v >= 10_000_000n ? 0 : 2)}`;
  const worst = isParlay ? "This match's house worst case" : "House worst case";
  const worstSentence =
    leg.newLoss === leg.oldLoss
      ? `${worst} stays at ${money(leg.oldLoss)}`
      : `${worst} ${leg.newLoss < leg.oldLoss ? "falls" : "rises"} from ${money(leg.oldLoss)} to ${money(leg.newLoss)}`;
  const sentence = `${subject} wins in ${wins} of 39 score states.`;

  return (
    <div className={shell} data-testid="risk-preview" data-verdict={decision.kind}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {title}
        <Chip kind={refused ? "refused" : decision.kind} usedPct={headline.usedPct} error={decision.error ?? simRefusal} />
      </div>
      <ProgramCheck sim={sim} mirrorAccepted={decision.accepted} />

      {isParlay && (
        <ul className="mb-3 flex flex-col gap-1" aria-label="Per-leg red-line checks">
          {decision.legs.map((l, i) => (
            <li key={legs[i].matchId}>
              <button
                type="button"
                onClick={() => setPicked(i)}
                aria-pressed={i === f}
                className={`flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left font-oxanium text-[11px] transition-colors ${
                  i === f ? "bg-risk-raised ring-1 ring-inset ring-risk-live/40" : "hover:bg-risk-raised/60"
                }`}
              >
                <span className="w-4 shrink-0 text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-foreground">{legs[i].label}</span>
                <span className="shrink-0 text-muted-foreground">{usd(l.newLoss, 0)} / {usd(l.limit, 0)}</span>
                <span className={`w-9 shrink-0 text-right font-semibold ${l.accepted ? (l.usedPct >= 80 ? "text-risk-line" : "text-primary") : "text-risk-loss"}`}>
                  {l.accepted ? pct(l.usedPct) : "Refused"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <figure className="m-0 w-full max-w-[150px] justify-self-center">
          <RiskMatrixHeatmap variant="mini" matrix={leg.matrixBefore} scaleMax={scale} />
          <figcaption className="mt-1.5 text-center font-oxanium text-[10px] uppercase tracking-[0.6px] text-muted-foreground">Now</figcaption>
        </figure>
        <span aria-hidden className="font-oxanium text-[14px] text-muted-foreground">→</span>
        <figure className="m-0 w-full max-w-[150px] justify-self-center">
          <RiskMatrixHeatmap variant="mini" matrix={leg.matrixBefore} preview={leg.matrixAfter} scaleMax={scale} highlight={leg.mask} />
          <figcaption className="mt-1.5 text-center font-oxanium text-[10px] uppercase tracking-[0.6px] text-risk-live">After your bet</figcaption>
        </figure>
      </div>
      <div className="mt-1 flex items-center justify-between font-oxanium text-[10px] text-muted-foreground">
        <span>Rows: home goals · cols: away goals · tail row: 6+</span>
        <span className="flex items-center gap-1">
          <span className="inline-block size-2 rounded-[2px] ring-1 ring-inset ring-risk-live" aria-hidden />
          your bet wins
        </span>
      </div>

      <div className="mt-3 flex items-baseline justify-between font-oxanium">
        <span className={`text-[14px] font-semibold ${refused ? "text-risk-loss" : leg.newLoss > leg.oldLoss ? "text-risk-line" : "text-primary"}`}>{worstSentence}</span>
      </div>
      <div className="mt-2">
        <RedLineGauge leg={leg} refused={refused && decision.error === ERR.RedLineExceeded} />
      </div>
      <p className="mt-1 font-oxanium text-[10px] leading-[14px] text-muted-foreground">
        Red line = TVL {usd(vault.tvl, 0)} × α {mulPct(alpha)} × λ {mulPct(lambda)} = {usd(leg.limit)} USDC
      </p>

      <p className="mt-2 font-oxanium text-[12px] leading-[18px] text-foreground">{sentence}</p>

      {!refused && !isParlay && decision.rebateBps > 0n && (
        <div className="mt-2 rounded-[8px] bg-risk-live/10 p-2.5 ring-1 ring-inset ring-risk-live/30" data-testid="netting-rebate">
          <p className="font-oxanium text-[12px] font-semibold leading-[18px] text-primary">
            Netting rebate +{(Number(decision.rebateBps) / 100).toFixed(2)}%
          </p>
          <p className="font-oxanium text-[11px] leading-[16px] text-muted-foreground">
            The program pays you better odds because your bet reduces house risk
            {stake > 0n ? <> ({(Number((decision.basePayout * 1000n) / stake) / 1000).toFixed(3)} → {(Number((decision.payout * 1000n) / stake) / 1000).toFixed(3)} odds)</> : null}. Payout {usd(decision.basePayout)} →{" "}
            <span className="font-semibold text-foreground">{usd(decision.payout)} USDC</span>.
          </p>
        </div>
      )}

      {!decision.accepted && (
        <div className="mt-3 rounded-[8px] bg-risk-loss/10 p-2.5 ring-1 ring-inset ring-risk-loss/30" role="alert">
          <p className="font-oxanium text-[12px] leading-[18px] text-foreground">
            {refusalText(decision.error, leg, decision.payout)}
          </p>
          {maxStake !== null && maxStake >= MIN_STAKE && maxStake < stake ? (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-oxanium text-[12px] text-muted-foreground">
                Largest stake accepted now: <span className="font-semibold text-foreground">{usd(maxStake)} USDC</span>
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onUseStake(maxStake)}
                className="h-8 shrink-0 rounded-[8px] bg-primary px-3 font-oxanium text-[12px] font-bold text-primary-foreground disabled:opacity-50"
              >
                Use {usd(maxStake)}
              </button>
            </div>
          ) : (
            maxStake !== null && (
              <p className="mt-2 font-oxanium text-[12px] text-muted-foreground">No stake on this selection is accepted right now. Bets on the other side reduce the house's risk and are always accepted.</p>
            )
          )}
        </div>
      )}
    </div>
  );
}

function refusalText(error: number | null, leg: LegRisk, payout: bigint): string {
  if (error === ERR.PayoutCapped) return `The payout (${usd(payout)} USDC) is above the parlay cap, min(5% of TVL, 50,000 USDC).`;
  if (error === ERR.InsufficientFreeLiquidity) return "The House Pool does not have enough free (unlocked) capital to back this bet right now.";
  if (error === ERR.RedLineExceeded) {
    return `This would take the match's worst-case house loss to ${usd(leg.newLoss)} USDC, above its red line of ${usd(leg.limit)}. Bets that reduce the house's risk are always accepted.`;
  }
  return "The program would refuse this bet.";
}

