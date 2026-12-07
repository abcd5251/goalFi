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
}: {
  matrix: readonly bigint[];
  /** Optional what-if matrix (after a pending bet); cells that change are outlined. */
  preview?: readonly bigint[];
  finalState?: number | null;
  homeTeam?: string;
  awayTeam?: string;
}) {
  const shown = preview ?? matrix;
  const maxAbs = shown.reduce((m, v) => {
    const a = v < 0n ? -v : v;
    return a > m ? a : m;
  }, 1n);
  const worst = shown.reduce((m, v) => (v < m ? v : m), 0n);

  const cell = (s: number) => {
    const v = shown[s] ?? 0n;
    const intensity = Math.min(1, Number((v < 0n ? -v : v) * 1000n / maxAbs) / 1000);
    const bg =
      v > 0n
        ? `rgba(0,230,118,${0.08 + intensity * 0.55})`
        : v < 0n
          ? `rgba(255,68,68,${0.1 + intensity * 0.65})`
          : "rgba(255,255,255,0.04)";
    const changed = preview && preview[s] !== matrix[s];
    const isWorst = worst < 0n && v === worst;
    const isFinal = finalState === s;
    return (
      <div
        key={s}
        title={`${stateLabel(s)}: house ${fmt(v)} USDC`}
        className="flex flex-col items-center justify-center rounded-[6px] py-1.5"
        style={{
          background: bg,
          outline: isFinal ? "2px solid #D4FF00" : isWorst ? "1.5px solid #FF6B6B" : changed ? "1px dashed rgba(241,249,255,0.6)" : "none",
        }}
      >
        <span className="font-oxanium text-[9px] leading-none text-[#9FBAD4]">{stateLabel(s)}</span>
        <span className="mt-0.5 font-oxanium text-[10px] font-semibold leading-none text-[#F1F9FF]">{fmt(v)}</span>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between font-oxanium text-[10px] text-[#9FBAD4]">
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
