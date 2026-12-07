import { useState } from "react";
import { CaretRightIcon, ListDashesIcon, ShareFatIcon } from "@phosphor-icons/react";
import { useAppStore } from "@/store/useAppStore";
import type { Match } from "@/types/domain";
import type { BetStatus, ProfileParlayBet, ProfileSingleBet } from "@/lib/api";
import { formatBaseUnitsTruncated, formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import { parlayDetailLegs } from "@/lib/parlayLegDetails";
import { parlayDisplayPayout } from "@/lib/parlaySettlement";
import {
  positionMarket,
  positionMarketTag,
  positionPickLabel,
  EMPTY_POSITIONS,
  type MatchPositions,
} from "@/lib/matchPositions";
import ShareBetTrigger, { type ShareBetData } from "@/components/ShareBetTicket";

// "MY POSITIONS" on Match detail → Market — Figma 3374:2889. One card per position the player
// holds on the match: singles and the legs of parlays, each with View Ticket / Share / My Bets.

export const MY_POSITIONS_ANCHOR = "my-positions";

/** The stake reads as a plain amount — "$50", not "$50.00" — but cents are kept when there are some. */
const formatStake = (stake: bigint) => `$${formatBaseUnitsTruncated(stake).replace(/\.00$/, "")}`;

/** A centred title between two green rules: "MY POSITIONS", "AVAILABLE MARKETS" (Figma 3563:4993 / 3563:5126). */
export const SectionDivider = ({ label, className = "" }: { label: string; className?: string }) => (
  <div className={`flex items-center gap-4 ${className}`} role="heading" aria-level={2}>
    <span className="h-px flex-1 bg-[#00E676]" />
    <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[1.1px] text-[#F1F9FF]">
      {label}
    </span>
    <span className="h-px flex-1 bg-[#00E676]" />
  </div>
);

const Stat = ({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) => (
  <div className={`flex flex-col px-2 py-[6px] ${className}`}>
    <span className="flex h-[15px] items-center font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
      {label}
    </span>
    {children}
  </div>
);

const ActionButton = ({
  label,
  icon,
  onClick,
  iconFirst = false,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  iconFirst?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-end justify-end gap-[6px] rounded-[4px] bg-[rgba(241,249,255,0.07)] py-1 pl-2 pr-[6px] font-oxanium text-[12px] font-normal leading-[18px] text-white"
  >
    {iconFirst && icon}
    {label}
    {!iconFirst && icon}
  </button>
);

const SETTLED_LABEL: Partial<Record<BetStatus, string>> = { won: "Won", lost: "Lost", refunded: "Refunded" };

/** What a settled ticket actually returned: the payout if won, the stake if refunded, nothing if lost. */
const settledReturn = (status: BetStatus, stake: bigint, payout: bigint) =>
  status === "won" ? payout : status === "refunded" ? stake : 0n;

interface PositionCardProps {
  tag: string;
  pick: string;
  kind: "single" | "parlay";
  odds: ScaledOdds;
  stake: bigint;
  payout: bigint;
  /** Set on a settled position: the card is read-only and reports the outcome. */
  settled?: BetStatus;
  onViewTicket: () => void;
  onShare: () => void;
  onMyBets: () => void;
}

const PositionCard = ({ tag, pick, kind, odds, stake, payout, settled, onViewTicket, onShare, onMyBets }: PositionCardProps) => {
  const parlay = kind === "parlay";
  return (
    <div className="flex flex-col gap-[6px]">
      <div className="overflow-hidden rounded-[8px] border border-[rgba(241,249,255,0.07)]">
        <div className="flex h-[31px] items-center justify-between bg-[#0b151f] px-3">
          <span className="flex items-center gap-[6px] font-oxanium text-[14px] leading-[22px]">
            {tag && <span className="font-normal text-[#D4FF00]">{tag}</span>}
            <span className="font-semibold text-[#00E676]">{pick}</span>
          </span>
          <span className={`font-oxanium text-[12px] font-normal uppercase leading-[18px] ${parlay ? "text-[#D4FF00]" : "text-[#00E676]"}`}>
            {settled ? SETTLED_LABEL[settled] ?? settled : parlay ? "Parlay leg" : "Single bet"}
          </span>
        </div>
        <div className={`flex gap-1 ${parlay ? "bg-[rgba(212,255,0,0.1)]" : "bg-[rgba(0,207,255,0.1)]"}`}>
          <Stat label="Odds" className="w-[77px] shrink-0">
            <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#00E676]">{formatScaledOdds(odds)}x</span>
          </Stat>
          <Stat label="Stake" className="w-[132px] shrink-0">
            <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">{formatStake(stake)}</span>
          </Stat>
          <Stat label={settled ? "Paid Out" : "Potential Payout"} className="min-w-0 flex-1">
            <span className={`font-oxanium text-[14px] font-semibold leading-[22px] ${settled === "lost" ? "text-[#F1F9FF]" : "text-[#00E676]"}`}>
              ${formatBaseUnitsTruncated(payout)}
            </span>
          </Stat>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <ActionButton
          label="View Ticket"
          onClick={onViewTicket}
          icon={<ListDashesIcon size={16} className="text-[#00E676]" aria-hidden />}
        />
        <div className="flex items-center gap-2">
          {!settled && (
            <ActionButton label="Share" onClick={onShare} icon={<ShareFatIcon size={16} className="text-[#00E676]" aria-hidden />} />
          )}
          <ActionButton label="My Bets" onClick={onMyBets} icon={<CaretRightIcon size={16} className="text-[#00E676]" aria-hidden />} />
        </div>
      </div>
    </div>
  );
};

interface MatchPositionsSectionProps {
  match: Match;
  positions: MatchPositions;
  /** Settled positions on the match, shown read-only below the open ones. */
  settled?: MatchPositions;
  /** Signed in and the positions read succeeded: an empty list is then a real "none". */
  loaded?: boolean;
  /** The positions read failed — say so instead of looking like a match with no bets. */
  failed?: boolean;
  onRetry?: () => void;
}

const MatchPositionsSection = ({ match, positions, settled = EMPTY_POSITIONS, loaded = false, failed = false, onRetry }: MatchPositionsSectionProps) => {
  const matches = useAppStore((s) => s.matches);
  const openBetDetails = useAppStore((s) => s.openBetDetails);
  const requestProfileTab = useAppStore((s) => s.requestProfileTab);
  const [shareData, setShareData] = useState<ShareBetData | null>(null);

  const openCount = positions.singles.length + positions.parlays.length;
  const settledCount = settled.singles.length + settled.parlays.length;

  if (openCount + settledCount === 0) {
    if (failed) {
      return (
        <section id={MY_POSITIONS_ANCHOR} aria-label="My positions" className="flex flex-col gap-4 pt-1">
          <SectionDivider label="My Positions" />
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-[8px] border border-[rgba(241,249,255,0.07)] bg-[#0b151f] px-3 py-3"
          >
            <span className="font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">Couldn't load your positions</span>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-[4px] bg-[rgba(241,249,255,0.07)] px-2 py-1 font-oxanium text-[12px] leading-[18px] text-white"
            >
              Retry
            </button>
          </div>
        </section>
      );
    }
    if (loaded) {
      return (
        <section id={MY_POSITIONS_ANCHOR} aria-label="My positions" className="flex flex-col gap-4 pt-1">
          <SectionDivider label="My Positions" />
          <p className="text-center font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">No position on this match</p>
        </section>
      );
    }
    return null;
  }

  const context = { homeTeam: match.homeTeam, awayTeam: match.awayTeam };
  const matchLabel = `${match.homeTeam} vs ${match.awayTeam}`;

  const viewSingle = (bet: ProfileSingleBet) =>
    openBetDetails("single", {
      ticketId: bet.ticketId,
      matchLabel: bet.match || matchLabel,
      matchId: bet.matchId,
      selection: bet.selection,
      odds: bet.odds,
      stake: bet.stake,
      potentialPayout: bet.potentialPayout,
      status: bet.status,
    });

  const viewParlay = (bet: ProfileParlayBet) =>
    openBetDetails("parlay", {
      ticketId: bet.ticketId,
      odds: bet.odds,
      stake: bet.stake,
      potentialPayout: parlayDisplayPayout(bet),
      status: bet.status,
      legs: parlayDetailLegs(bet, matches),
    });

  const shareSingle = (bet: ProfileSingleBet) =>
    setShareData({
      type: "single",
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      selection: bet.selection,
      odds: bet.odds,
      stake: bet.stake,
      payout: bet.potentialPayout,
      leagueName: match.league,
      leagueBadge: match.leagueBadge,
      status: "pending",
    });

  const shareParlay = (bet: ProfileParlayBet) =>
    setShareData({
      type: "parlay",
      legs: parlayDetailLegs(bet, matches).map((l) => ({ matchLabel: l.matchLabel, selection: l.selection, odds: l.odds })),
      combinedOdds: bet.odds,
      stake: bet.stake,
      payout: parlayDisplayPayout(bet),
      status: "pending",
    });

  // Profile's Bets sub-tab, not the tab's default (Liquidity Provider).
  const myBets = () => requestProfileTab("Bets");

  return (
    <section id={MY_POSITIONS_ANCHOR} aria-label="My positions" className="flex flex-col gap-6 pt-1">
      <SectionDivider label="My Positions" />

      {positions.singles.map((bet) => {
        const market = positionMarket(bet.selection, bet.marketType, context);
        return (
          <PositionCard
            key={`s-${bet.ticketId}`}
            kind="single"
            tag={positionMarketTag(market)}
            pick={positionPickLabel(bet.selection, market)}
            odds={bet.odds}
            stake={bet.stake}
            payout={bet.potentialPayout}
            onViewTicket={() => viewSingle(bet)}
            onShare={() => shareSingle(bet)}
            onMyBets={myBets}
          />
        );
      })}

      {positions.parlays.map(({ ticket, selection, odds }) => {
        const market = selection ? positionMarket(selection, undefined, context) : null;
        return (
          <PositionCard
            key={`p-${ticket.ticketId}`}
            kind="parlay"
            tag={positionMarketTag(market)}
            pick={selection ? positionPickLabel(selection, market) : `${ticket.legs}-leg parlay`}
            odds={odds}
            stake={ticket.stake}
            payout={parlayDisplayPayout(ticket)}
            onViewTicket={() => viewParlay(ticket)}
            onShare={() => shareParlay(ticket)}
            onMyBets={myBets}
          />
        );
      })}

      {settled.singles.map((bet) => {
        const market = positionMarket(bet.selection, bet.marketType, context);
        return (
          <PositionCard
            key={`ss-${bet.ticketId}`}
            kind="single"
            settled={bet.status}
            tag={positionMarketTag(market)}
            pick={positionPickLabel(bet.selection, market)}
            odds={bet.odds}
            stake={bet.stake}
            payout={settledReturn(bet.status, bet.stake, bet.potentialPayout)}
            onViewTicket={() => viewSingle(bet)}
            onShare={() => undefined}
            onMyBets={myBets}
          />
        );
      })}

      {settled.parlays.map(({ ticket, selection, odds }) => {
        const market = selection ? positionMarket(selection, undefined, context) : null;
        return (
          <PositionCard
            key={`sp-${ticket.ticketId}`}
            kind="parlay"
            settled={ticket.status}
            tag={positionMarketTag(market)}
            pick={selection ? positionPickLabel(selection, market) : `${ticket.legs}-leg parlay`}
            odds={odds}
            stake={ticket.stake}
            payout={settledReturn(ticket.status, ticket.stake, parlayDisplayPayout(ticket))}
            onViewTicket={() => viewParlay(ticket)}
            onShare={() => undefined}
            onMyBets={myBets}
          />
        );
      })}

      {shareData && <ShareBetTrigger data={shareData} onDone={() => setShareData(null)} />}
    </section>
  );
};

export default MatchPositionsSection;
