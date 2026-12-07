import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useShallow } from "zustand/react/shallow";
import { UserIcon } from "@phosphor-icons/react";
import { Copy, LogOut, ExternalLink, Zap } from "lucide-react";
import type { Address } from "@solana/kit";
import { PageHeader, PAGE_HEADER_ICON_CLASS } from "@/components/PageHeader";
import { BetCard } from "@/components/BetCard";
import { LpPanel } from "@/components/solana/LpPanel";
import { MatchPickerDrawer, uniquePickableMatches, type PickableMatch } from "@/components/MatchPickerDrawer";
import { useAppStore } from "@/store/useAppStore";
import { useWeb3Auth } from "@/hooks/useWeb3Auth";
import { useClaimBet, useEffectiveUser, useFaucet } from "@/hooks/useVaultWrites";
import { useUsdcBalance } from "@/hooks/useVaultReads";
import { useConnectModal } from "@/components/auth/SolanaConnectModal";
import { fetchProfileBets, profileBetsQueryKey } from "@/lib/profileBetsQuery";
import { parlayDetailLegs } from "@/lib/parlayLegDetails";
import { parlayDisplayPayout } from "@/lib/parlaySettlement";
import type { ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import { rpc, useSolanaWallet, SOLANA_CLUSTER } from "@/solana/wallet";
import { explorerAddress, fetchAllMarkets, fetchBetsByOwner, formatUsdc, friendlyError } from "@/solana/sdk";

const BET_FILTERS = ["All", "Singles", "Parlays"] as const;
type BetFilter = (typeof BET_FILTERS)[number];
const card = "rounded-[14px] border border-white/10 bg-[#0A121D] p-4";

/**
 * Profile on Solana: the wallet (Wallet Standard or Demo Wallet), test-USDC faucet, the House Pool
 * position, and every bet straight from the wallet's on-chain `Bet` accounts.
 */
const Profile = () => {
  const { address } = useEffectiveUser();
  const walletName = useSolanaWallet((s) => s.walletName);
  const kind = useSolanaWallet((s) => s.kind);
  const openConnect = useConnectModal((s) => s.open);
  const { signOut } = useWeb3Auth({ runEffects: false });
  const { showToast, openBetDetails, matches, openBetsValue, pnl, requestMatchDetail } = useAppStore(
    useShallow((s) => ({
    showToast: s.showToast,
    openBetDetails: s.openBetDetails,
    matches: s.matches,
    openBetsValue: s.openBetsValue,
    pnl: (s as unknown as { pnl?: number }).pnl ?? 0,
    requestMatchDetail: s.requestMatchDetail,
  })),
  );
  const { data: usdc } = useUsdcBalance(address);
  const { data: sol } = useQuery({
    queryKey: ["solana-sol-balance", address],
    enabled: !!address,
    refetchInterval: 20_000,
    queryFn: async () => (await rpc.getBalance(address as Address).send()).value,
  });
  const faucet = useFaucet();
  const [betFilter, setBetFilter] = useState<BetFilter>("All");
  const [pickerMatches, setPickerMatches] = useState<PickableMatch[] | null>(null);

  const { data: bets, isLoading } = useQuery({
    queryKey: profileBetsQueryKey(address),
    enabled: !!address,
    queryFn: () => fetchProfileBets(address as string),
    staleTime: 10_000,
    refetchInterval: 20_000,
  });

  if (!address) {
    return (
      <div className="pb-28">
        <PageHeader icon={<UserIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />} title="Profile" />
        <div className="px-4 pt-6">
          <div className={`${card} text-center`}>
            <h2 className="font-oxanium text-[20px] font-bold text-[#F1F9FF]">Bet on football, settled on Solana</h2>
            <p className="mt-2 font-oxanium text-[13px] text-[#9FBAD4]">
              Connect Phantom or Solflare, or start instantly with a Demo Wallet. Test USDC comes from the in-app faucet.
            </p>
            <button
              onClick={openConnect}
              className="mt-5 h-[50px] w-full rounded-[10px] bg-[#00E676] font-oxanium text-[16px] font-bold text-[#071019]"
            >
              Connect wallet
            </button>
          </div>
        </div>
      </div>
    );
  }

  const openTicketMatch = (matchId: string) => {
    setPickerMatches(null);
    requestMatchDetail(matchId, "Market");
  };

  const section = (group: { singles: ProfileSingleBet[]; parlays: ProfileParlayBet[] } | undefined) => {
    const singles = betFilter === "Parlays" ? [] : group?.singles ?? [];
    const parlays = betFilter === "Singles" ? [] : group?.parlays ?? [];
    return [
      ...singles.map((bet) => (
        <BetCard
          key={`s-${bet.ticketId}`}
          type="single"
          match={bet.match}
          selection={bet.selection}
          odds={bet.odds}
          stake={bet.stake}
          potentialPayout={bet.potentialPayout}
          status={bet.status}
          onViewDetails={() =>
            openBetDetails("single", {
              ticketId: bet.ticketId,
              matchLabel: bet.match,
              matchId: bet.matchId,
              selection: bet.selection,
              odds: bet.odds,
              stake: bet.stake,
              potentialPayout: bet.potentialPayout,
              status: bet.status,
            })
          }
          onOpenMatch={bet.matchId ? () => openTicketMatch(bet.matchId!) : undefined}
        />
      )),
      ...parlays.map((bet) => (
        <BetCard
          key={`p-${bet.ticketId}`}
          type="parlay"
          match={bet.match}
          legs={bet.legs}
          legsWon={bet.legsWon}
          legDetails={bet.legDetails}
          odds={bet.odds}
          stake={bet.stake}
          potentialPayout={parlayDisplayPayout(bet)}
          status={bet.status}
          onViewDetails={() =>
            openBetDetails("parlay", {
              ticketId: bet.ticketId,
              odds: bet.odds,
              stake: bet.stake,
              potentialPayout: parlayDisplayPayout(bet),
              status: bet.status,
              legs: parlayDetailLegs(bet, matches),
            })
          }
          onOpenMatch={() => {
            const options = uniquePickableMatches(parlayDetailLegs(bet, matches));
            if (options.length === 1) openTicketMatch(options[0].matchId);
            else if (options.length > 1) setPickerMatches(options);
          }}
        />
      )),
    ];
  };

  const active = section(bets?.active);
  const finished = section(bets?.finished);

  return (
    <div className="pb-28">
      <PageHeader icon={<UserIcon size={24} weight="bold" className={PAGE_HEADER_ICON_CLASS} />} title="Profile" />
      <div className="space-y-3 px-4 pt-3">
        {/* Wallet */}
        <div className={card}>
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-oxanium text-[12px] text-[#9FBAD4]">
                {kind === "demo" && <Zap className="h-3.5 w-3.5 text-[#00E676]" />}
                {walletName ?? "Wallet"} · Solana {SOLANA_CLUSTER}
              </div>
              <div className="mt-0.5 flex items-center gap-2 font-oxanium text-[15px] font-semibold text-[#F1F9FF]">
                {address.slice(0, 6)}…{address.slice(-6)}
                <button
                  aria-label="Copy address"
                  onClick={() => {
                    void navigator.clipboard?.writeText(address);
                    showToast("Address copied");
                  }}
                >
                  <Copy className="h-3.5 w-3.5 text-[#9FBAD4]" />
                </button>
                <a href={explorerAddress(address)} target="_blank" rel="noreferrer" aria-label="Explorer">
                  <ExternalLink className="h-3.5 w-3.5 text-[#9FBAD4]" />
                </a>
              </div>
            </div>
            <button onClick={() => void signOut()} className="flex items-center gap-1 font-oxanium text-[12px] text-[#9FBAD4]" aria-label="Disconnect">
              <LogOut className="h-4 w-4" /> Disconnect
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 font-oxanium">
            <Stat label="USDC" value={usdc != null ? `$${formatUsdc(usdc)}` : "—"} />
            <Stat label="SOL (fees)" value={sol != null ? (Number(sol) / 1e9).toFixed(3) : "—"} />
            <Stat label="In open bets" value={`$${openBetsValue.toFixed(2)}`} />
            <Stat label="Realised P&L" value={`${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)}`} tone={pnl >= 0 ? "#00E676" : "#FF6B6B"} />
          </div>
          <button
            className="mt-3 h-[44px] w-full rounded-[10px] border border-[#00E676]/50 bg-[#00E676]/10 font-oxanium text-[14px] font-bold text-[#F1F9FF] disabled:opacity-50"
            disabled={faucet.isPending}
            onClick={() =>
              faucet
                .claim()
                .then(() => showToast("+1,000 test USDC"))
                .catch((e) => showToast(friendlyError(e), { variant: "warning" }))
            }
          >
            {faucet.isPending ? "Minting…" : "Get 1,000 test USDC"}
          </button>
        </div>

        <UnclaimedBets owner={address} />

        {/* Bets */}
        <div className={card}>
          <div className="flex items-center justify-between">
            <h3 className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">My bets</h3>
            <div className="flex gap-1">
              {BET_FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setBetFilter(f)}
                  className={`rounded-full px-2.5 py-1 font-oxanium text-[11px] ${betFilter === f ? "bg-[#00E676] text-[#071019]" : "bg-white/5 text-[#9FBAD4]"}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <SectionTitle title="Active" count={active.length} />
          <div className="space-y-2">{active.length ? active : <Empty text={isLoading ? "Loading from chain…" : "No open bets. Pick a match on the Match tab."} />}</div>
          <SectionTitle title="Settled" count={finished.length} />
          <div className="space-y-2">{finished.length ? finished : <Empty text="Settled bets are paid automatically by the keeper." />}</div>
        </div>

        <LpPanel />
      </div>
      <MatchPickerDrawer open={!!pickerMatches} matches={pickerMatches ?? []} onOpenChange={(o) => !o && setPickerMatches(null)} onSelect={openTicketMatch} />
    </div>
  );
};

/** Settled-but-unpaid tickets: the keeper pays these within a minute; the owner can also claim now. */
function UnclaimedBets({ owner }: { owner: string }) {
  const showToast = useAppStore((s) => s.showToast);
  const claim = useClaimBet();
  const { data } = useQuery({
    queryKey: ["solana-unclaimed", owner],
    refetchInterval: 20_000,
    queryFn: async () => {
      const [bets, markets] = await Promise.all([fetchBetsByOwner(rpc, owner as Address), fetchAllMarkets(rpc)]);
      const final = new Set(markets.filter((m) => m.data.status >= 2).map((m) => m.address));
      return bets.filter((b) => b.data.status === 0 && b.data.legs.slice(0, b.data.legCount).every((l) => final.has(l.market)));
    },
  });
  const list = useMemo(() => data ?? [], [data]);
  if (!list.length) return null;
  return (
    <div className="rounded-[14px] border border-[#D4FF00]/40 bg-[#D4FF00]/5 p-4">
      <h3 className="font-oxanium text-[15px] font-bold text-[#F1F9FF]">{list.length} settled ticket{list.length > 1 ? "s" : ""} awaiting payout</h3>
      <p className="mt-1 font-oxanium text-[12px] text-[#9FBAD4]">The keeper pays these automatically. You can also settle them yourself now.</p>
      <button
        className="mt-3 h-[42px] w-full rounded-[10px] bg-[#D4FF00] font-oxanium text-[14px] font-bold text-[#071019] disabled:opacity-50"
        disabled={claim.isPending}
        onClick={async () => {
          try {
            for (const b of list) await claim.claim(b.address, b.data);
            showToast("Tickets settled");
          } catch (e) {
            showToast(friendlyError(e), { variant: "warning" });
          }
        }}
      >
        {claim.isPending ? "Settling…" : "Settle & collect"}
      </button>
    </div>
  );
}

const Stat = ({ label, value, tone }: { label: string; value: string; tone?: string }) => (
  <div className="rounded-[10px] bg-white/[0.04] px-3 py-2">
    <div className="text-[11px] text-[#9FBAD4]">{label}</div>
    <div className="text-[16px] font-bold" style={{ color: tone ?? "#F1F9FF" }}>
      {value}
    </div>
  </div>
);

const SectionTitle = ({ title, count }: { title: string; count: number }) => (
  <div className="mb-2 mt-4 flex items-center gap-2 font-oxanium text-[12px] uppercase tracking-wider text-[#9FBAD4]">
    {title} <span className="rounded-full bg-white/10 px-1.5 text-[10px] text-[#F1F9FF]">{count}</span>
  </div>
);

const Empty = ({ text }: { text: string }) => <p className="py-2 font-oxanium text-[12px] text-[#9FBAD4]">{text}</p>;

export default Profile;
