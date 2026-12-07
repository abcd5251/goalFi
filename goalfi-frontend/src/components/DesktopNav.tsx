import { Link, useRouterState } from "@tanstack/react-router";
import { useAppStore } from "@/store/useAppStore";
import { useVaultState } from "@/hooks/useVaultReads";
import { SOLANA_CLUSTER } from "@/solana/wallet";

/**
 * Desktop (>=1024px) top bar shared by every route that does not bring its own. It mirrors the
 * Risk Room's header so moving between pages does not change the chrome. Below 1024px the bottom
 * nav takes over and this renders nothing.
 */
const NAV = [
  { label: "Risk Room", to: "/risk" },
  { label: "Feed", to: "/feed" },
  { label: "Match", to: "/match" },
  { label: "Trade", to: "/trade" },
  { label: "Vault", to: "/vault" },
  { label: "Profile", to: "/profile" },
] as const;

export function DesktopNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const closeBetFlow = useAppStore((s) => s.closeBetFlow);
  // Shares the Vault page's query, so this costs no extra request.
  const { isError, isSuccess } = useVaultState();
  const conn = isSuccess ? { dot: "bg-risk-profit", text: "chain live" } : isError ? { dot: "bg-risk-loss", text: "chain offline" } : { dot: "bg-risk-line", text: "connecting" };

  return (
    <header className="sticky top-0 z-30 hidden border-b border-white/10 bg-[#060A14]/95 backdrop-blur lg:block">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-8 px-8">
        <span className="font-oxanium text-[18px] font-bold tracking-tight text-[#F1F9FF]">GoalFi</span>
        <nav aria-label="Main" className="flex items-center gap-1">
          {NAV.map((n) => {
            const active = pathname === n.to || pathname === `${n.to}/`;
            return (
              <Link
                key={n.label}
                to={n.to}
                onClick={() => closeBetFlow()}
                aria-current={active ? "page" : undefined}
                className={`rounded-[8px] px-3 py-1.5 font-oxanium text-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${active ? "bg-white/10 font-semibold text-[#F1F9FF]" : "text-[#9FBAD4] hover:text-[#F1F9FF]"}`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <span className="rounded-[4px] border border-[#9945FF]/40 bg-[#9945FF]/15 px-1.5 py-0.5 font-oxanium text-[10px] font-bold text-[#C9A7FF]">SOLANA {SOLANA_CLUSTER.toUpperCase()}</span>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-risk-surface px-3 py-1 font-oxanium text-[12px] text-[#F1F9FF]" role="status">
            <span className={`h-2 w-2 rounded-full ${conn.dot}`} aria-hidden />
            {conn.text}
          </span>
        </div>
      </div>
    </header>
  );
}
