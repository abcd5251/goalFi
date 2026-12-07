import type { RiskPreviewState } from "@/hooks/useRiskPreview";
import { ERR, MIN_STAKE } from "@/solana/risk";
import { usd } from "@/components/risk/format";

const money = (v: bigint) => `$${usd(v, v >= 10_000_000n ? 0 : 2)}`;

/** One line on the stake step: what the house's own acceptance check says about this stake. */
export function StakeRiskLine({ state }: { state: RiskPreviewState }) {
  if (state.status !== "ready") return null;
  const { decision, maxStake, stake } = state;
  const leg = decision.legs[0];
  if (!leg) return null;

  let tone = "text-[#00E676]";
  let text: string;
  const fresh = state.sim?.status === "done" && !state.sim.stale ? state.sim.result : null;
  if (decision.accepted && fresh && !fresh.ok && fresh.code !== null) {
    // the program refuses for a reason the instant estimate cannot see (stale odds, closed market, pause)
    return (
      <p className="font-oxanium text-[12px] font-semibold leading-[18px] text-[#EA1955]" role="status" aria-live="polite" data-testid="stake-risk-line">
        ✕ {fresh.message}
      </p>
    );
  }
  if (!decision.accepted) {
    if (decision.error === ERR.AmountTooSmall || decision.error === ERR.InvalidOdds) return null;
    tone = "text-[#EA1955]";
    if (decision.error === ERR.RedLineExceeded) {
      text =
        maxStake !== null && maxStake >= MIN_STAKE && maxStake < stake
          ? `✕ Over this match's limit — max ${money(maxStake)}`
          : "✕ Over this match's limit — bet the other side";
    } else if (decision.error === ERR.InsufficientFreeLiquidity) text = "✕ House pool is short of free capital for this stake";
    else if (decision.error === ERR.PayoutCapped) text = "✕ Payout is above the cap for this ticket";
    else text = "✕ The house would refuse this bet";
  } else if (decision.kind === "reduces" || decision.kind === "neutral") {
    text = `↓ Reduces house risk · ${
      decision.rebateBps > 0n ? `netting rebate +${(Number(decision.rebateBps) / 100).toFixed(2)}%` : "always accepted"
    }`;
  } else {
    text = `✓ House can take this · worst case ${money(leg.oldLoss)} → ${money(leg.newLoss)}`;
    if (leg.usedPct >= 80) tone = "text-[#FFC107]";
  }
  return (
    <p className={`font-oxanium text-[12px] font-semibold leading-[18px] ${tone}`} role="status" aria-live="polite" data-testid="stake-risk-line">
      {text}
    </p>
  );
}
