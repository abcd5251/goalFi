import { stateLabel } from "@/solana/risk";

const fmt = (base: bigint) => {
  const v = Number(base) / 1e6;
  const a = Math.abs(v);
  const s = a >= 1000 ? `${(a / 1000).toFixed(1)}k` : a >= 10 ? a.toFixed(0) : a.toFixed(1);
  return `${v < 0 ? "−" : v > 0 ? "+" : ""}${s}`;
};

/**
 * The match's 39-state exposure matrix: house P&L if the match ends at each score.
 * Rows = home goals 0-5, columns = away goals 0-5, plus the three tail buckets.
 * Green = the house wins in that state, red = the house pays. The worst cell is the match's
 * MaxLoss, which `place_bet` keeps under the red line on-chain.
 */
export function RiskMatrixHeatmap({
  matrix,
  preview,
  finalState,
  homeTeam = "Home",
  awayTeam = "Away",
  variant = "full",
  highlight,
  scaleMax,
}: {
  /** `mini`: label-free thumbnail for the bet slip (cells keep their tooltips). */
  variant?: "full" | "mini";
  /** `mini`: the states a pending bet wins in; those cells get a ring. */
  highlight?: readonly boolean[];
  /** `mini`: shared colour scale so a before/after pair is comparable. */
  scaleMax?: bigint;
  matrix: readonly bigint[];
  /** Optional what-if matrix (after a pending bet); cells that change are outlined. */
  preview?: readonly bigint[];
  finalState?: number | null;
  homeTeam?: string;
  awayTeam?: string;
}) {
  const shown = preview ?? matrix;
  const maxAbs =
    scaleMax ??
    shown.reduce((m, v) => {
      const a = v < 0n ? -v : v;
      return a > m ? a : m;
    }, 1n);
  const worst = shown.reduce((m, v) => (v < m ? v : m), 0n);

  const mini = variant === "mini";
  const cell = (s: number) => {
    const v = shown[s] ?? 0n;
    const intensity = Math.min(1, Number((v < 0n ? -v : v) * 1000n / maxAbs) / 1000);
    const bg =
      v > 0n
        ? `rgb(var(--risk-profit) / ${0.08 + intensity * 0.55})`
        : v < 0n
          ? `rgb(var(--risk-loss) / ${0.1 + intensity * 0.65})`
          : "rgb(255 255 255 / 0.04)";
    const changed = preview && preview[s] !== matrix[s];
    const isWorst = worst < 0n && v === worst;
    const isFinal = finalState === s;
    if (mini) {
      const wins = highlight?.[s] === true;
      return (
        <div
          key={s}
          title={`${stateLabel(s)}: house ${fmt(v)} USDC${wins ? " (your bet wins)" : ""}`}
          className={`${s >= 36 ? "h-3" : "aspect-square"} rounded-[3px] ${wins ? "ring-1 ring-inset ring-risk-live" : ""}`}
          style={{ background: bg }}
        />
      );
    }
    return (
      <div
        key={s}
        title={`${stateLabel(s)}: house ${fmt(v)} USDC`}
        className="flex flex-col items-center justify-center rounded-[6px] py-1.5"
        style={{
          background: bg,
          outline: isFinal ? "2px solid hsl(var(--accent))" : isWorst ? "1.5px solid rgb(var(--risk-loss))" : changed ? "1px dashed hsl(var(--foreground) / 0.6)" : "none",
        }}
      >
        <span className="font-oxanium text-[9px] leading-none text-muted-foreground">{stateLabel(s)}</span>
        <span className="mt-0.5 font-oxanium text-[10px] font-semibold leading-none text-foreground">{fmt(v)}</span>
      </div>
    );
  };

  if (mini) {
    return (
      <div className="flex flex-col gap-[3px]" role="img" aria-label={`House P&L across 39 score states, worst case ${fmt(worst)} USDC`}>
        <div className="grid grid-cols-6 gap-[3px]">{Array.from({ length: 36 }, (_, s) => cell(s))}</div>
        <div className="grid grid-cols-3 gap-[3px]">{[36, 38, 37].map(cell)}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between font-oxanium text-[10px] text-muted-foreground">
        <span>
          ↓ {homeTeam} goals · → {awayTeam} goals
        </span>
        <span>USDC, house P&L</span>
      </div>
      <div className="grid grid-cols-6 gap-1">{Array.from({ length: 36 }, (_, s) => cell(s))}</div>
      <div className="mt-1 grid grid-cols-3 gap-1">{[36, 37, 38].map(cell)}</div>
    </div>
  );
}
