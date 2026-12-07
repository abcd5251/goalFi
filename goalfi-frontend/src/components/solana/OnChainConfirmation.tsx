import { ArrowSquareOut, ChartLineUp } from "@phosphor-icons/react";
import { explorerTx } from "@/solana/sdk";

/** What the receipt adds on-chain: the confirmed transaction and a way into the Risk Room. */
export const OnChainConfirmation = ({ signature, matchId }: { signature: string | undefined; matchId: string }) => (
  <div className="flex w-full flex-col gap-2 rounded-[10px] border border-foreground/[0.07] bg-risk-surface p-3" data-testid="onchain-confirmation">
    <div className="flex items-center justify-between gap-2 font-oxanium text-[12px]">
      <span className="text-muted-foreground">Confirmed on Solana</span>
      {signature ? (
        <a
          href={explorerTx(signature)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-risk-live"
        >
          {signature.slice(0, 6)}…{signature.slice(-6)}
          <ArrowSquareOut size={13} aria-hidden />
        </a>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </div>
    <a
      href={`/risk?market=${encodeURIComponent(matchId)}`}
      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] bg-risk-raised font-oxanium text-[13px] font-semibold text-foreground ring-1 ring-inset ring-risk-live/40"
    >
      <ChartLineUp size={15} className="text-risk-live" aria-hidden />
      See it in the Risk Room →
    </a>
  </div>
);
