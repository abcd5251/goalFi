import { ArrowSquareOut, ChartLineUp } from "@phosphor-icons/react";
import { useRouter } from "@tanstack/react-router";
import { usd } from "@/components/risk/format";
import { explorerTx } from "@/solana/sdk";

/** What the receipt adds on-chain: the confirmed transaction and a way into the Risk Room. */
export const OnChainConfirmation = ({
  signature,
  matchId,
  worstCase,
  onNavigate,
}: {
  signature: string | undefined;
  matchId: string;
  /** House worst case on the match before and after this ticket, in USDC base units. */
  worstCase?: { before: bigint; after: bigint };
  /** Runs before navigating, e.g. to close the receipt overlay. */
  onNavigate?: () => void;
}) => {
  const router = useRouter({ warn: false });
  const href = `/risk?market=${encodeURIComponent(matchId)}`;
  return (
    <div className="flex w-full flex-col gap-2.5" data-testid="onchain-confirmation">
      <a
        href={href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !router) return;
          e.preventDefault();
          onNavigate?.();
          router.history.push(href);
        }}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#00E676] font-oxanium text-[15px] font-bold text-[#04130b] shadow-[0_0_24px_rgba(0,230,118,0.25)]"
      >
        <ChartLineUp size={18} weight="bold" aria-hidden />
        Watch it in the Risk Room →
      </a>
      {worstCase && (
        <p className="text-center font-oxanium text-[12px] text-[#9FBAD4]" data-testid="placed-worst-case">
          House worst case on this match:{" "}
          <span className="font-semibold text-[#F1F9FF]">
            ${usd(worstCase.before, 0)} → ${usd(worstCase.after, 0)}
          </span>
        </p>
      )}
      <div className="flex items-center justify-center gap-2 font-oxanium text-[11px] text-[#9FBAD4]">
        <span>Confirmed on Solana</span>
        {signature ? (
          <a href={explorerTx(signature)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#00CFFF]">
            {signature.slice(0, 6)}…{signature.slice(-6)}
            <ArrowSquareOut size={12} aria-hidden />
          </a>
        ) : (
          <span>…</span>
        )}
      </div>
    </div>
  );
};
