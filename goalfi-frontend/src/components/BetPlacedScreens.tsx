import { Fragment, type ReactNode } from "react";
import { useAppStore } from "@/store/useAppStore";
import { formatBaseUnitsTruncated, formatScaledOdds, type ScaledOdds } from "@/lib/odds";
import {
  parlaySettlementNote,
  summarizeParlaySettlement,
  type ParlayLegResult,
} from "@/lib/parlaySettlement";
import {
  CaretLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CopyIcon,
  CubeIcon,
  InfoIcon,
  ProhibitIcon,
  TicketIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import ParlayLegRow from "./ParlayLegRow";
import { SINGLE_BG_STYLE } from "@/lib/betScreenBackground";
import stackIcon from "@/assets/parlay/stack.svg";
import hourglassIcon from "@/assets/parlay/hourglass-high.svg";

// The two "placed" tickets: Figma 3282:5472 (single) and 3282:5530 (parlay). Also what the
// bet-details flow opens for an existing ticket, which is why they take a plain ticket id.

const PARLAY_BG_STYLE: React.CSSProperties = {
  background: "linear-gradient(156.37deg, #13283f 0%, #070f18 54.709%)",
};

const hairline = "border-b border-[rgba(241,249,255,0.07)]";

const BackButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="absolute left-[15.82px] top-[14.24px] flex h-[19.5px] items-center gap-[4px] font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]"
  >
    <CaretLeftIcon size={18} weight="bold" aria-hidden />
    Back
  </button>
);

const RulesButton = () => {
  const setRulesModalOpen = useAppStore((s) => s.setRulesModalOpen);
  return (
    <button
      type="button"
      onClick={() => setRulesModalOpen(true)}
      className="absolute right-4 top-4 flex size-6 items-center justify-center text-[#00E676]"
      aria-label="View Rules"
    >
      <InfoIcon size={24} />
    </button>
  );
};

const TicketIdRow = ({ ticketId }: { ticketId: string }) => {
  const copy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(ticketId).catch(() => {
        /* ignore */
      });
    }
  };
  return (
    <div className="flex items-center gap-[11px]">
      <p className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#9FBAD4]">Ticket ID: {ticketId}</p>
      <button
        type="button"
        onClick={copy}
        className="flex size-5 items-center justify-center text-[#9FBAD4]"
        aria-label="Copy ticket ID"
      >
        <CopyIcon size={20} />
      </button>
    </div>
  );
};

type PillTone = "neutral" | "green" | "lime" | "red";

const PILL_TONE: Record<PillTone, string> = {
  neutral: "bg-[rgba(241,249,255,0.07)] text-[#9FBAD4]",
  green: "bg-[rgba(0,230,118,0.1)] text-[#00E676]",
  lime: "bg-[rgba(212,255,0,0.1)] text-[#D4FF00]",
  red: "bg-[rgba(234,25,85,0.1)] text-[#EA1955]",
};

/** "MATCH STATUS | NOT STARTED YET" — pre-match only, so a just-placed ticket is always here. */
const StatusPill = ({
  label,
  value = "Not started yet",
  tone = "neutral",
}: {
  label: string;
  value?: string;
  tone?: PillTone;
}) => (
  <div className="flex w-[270px] items-center justify-between rounded-[8px] bg-[rgba(0,207,255,0.1)] px-2 py-[6px]">
    <span className="px-2 font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#9FBAD4]">
      {label}
    </span>
    <span
      className={`flex h-5 items-center rounded-[4px] px-2 py-px font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] ${PILL_TONE[tone]}`}
    >
      {value}
    </span>
  </div>
);

const SummaryHeader = ({
  title,
  status = "Pending",
  statusTone = "pending",
}: {
  title: string;
  status?: string;
  statusTone?: "pending" | PillTone;
}) => (
  <div className="flex w-full items-center justify-between px-4">
    <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
      {title}
    </p>
    <span
      className={`flex h-5 items-center rounded-[4px] px-2 font-oxanium text-[12px] font-semibold uppercase leading-[12px] tracking-[0.6px] ${
        statusTone === "pending" ? "bg-[rgba(241,249,255,0.07)] text-[#D4FF00]" : PILL_TONE[statusTone]
      }`}
    >
      {status}
    </span>
  </div>
);

type RowTone = "primary" | "green";

const Row = ({
  label,
  value,
  tone = "primary",
  last = false,
}: {
  label: string;
  value: React.ReactNode;
  tone?: RowTone;
  last?: boolean;
}) => (
  <div className={`flex h-9 w-full items-center justify-between py-[6px] ${last ? "" : hairline}`}>
    <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">{label}</span>
    <span
      className={`font-oxanium text-[16px] font-semibold leading-[24px] ${
        tone === "green" ? "text-[#00E676]" : "text-[#F1F9FF]"
      }`}
    >
      {value}
    </span>
  </div>
);

/** What a settled ticket actually returned: the payout if won, the stake if refunded, nothing if lost. */
const settledKind = (status?: string | null): "won" | "lost" | "refunded" | null =>
  status === "won" || status === "lost" || status === "refunded" ? status : null;

const SETTLED_TITLE: Record<"won" | "lost" | "refunded", string> = { won: "Won", lost: "Lost", refunded: "Refunded" };

const PayoutRow = ({
  payout,
  stake,
  status,
  tone = "primary",
}: {
  payout: bigint;
  stake: bigint;
  status?: string | null;
  tone?: RowTone;
}) => {
  const settled = settledKind(status);
  const valueClass = `font-oxanium text-[20px] font-bold leading-[36px] ${
    tone === "green" ? "text-[#00E676]" : "text-[#F1F9FF]"
  }`;
  // Refunded: the stake came back and nothing was ever going to be won, so no "potential" figure.
  if (settled === "refunded") {
    return (
      <div className="flex w-full items-center justify-between py-[6px]">
        <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">Refund</span>
        <span className={valueClass}>${formatBaseUnitsTruncated(stake)} returned</span>
      </div>
    );
  }
  const label = settled ? "Paid out" : "Potential Payout";
  const shown = settled === "lost" ? 0n : payout;
  return (
    <div className="flex w-full items-center justify-between py-[6px]">
      <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">{label}</span>
      <span className={valueClass}>${formatBaseUnitsTruncated(shown)}</span>
    </div>
  );
};

const ShareButton = ({ onShare }: { onShare: () => void }) => (
  <button
    type="button"
    onClick={onShare}
    className="flex w-full max-w-[330px] items-center justify-center gap-[10px] rounded-[10px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] py-[15px] font-oxanium text-[16px] font-bold leading-[24px] text-[#00E676]"
  >
    <TicketIcon size={24} aria-hidden />
    Share Your Bet
  </button>
);

const ViewMatchLink = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-[44px] items-center gap-1 font-oxanium text-[14px] font-semibold leading-[22px] text-[#00E676]"
  >
    View match
    <CaretRightIcon size={15} aria-hidden />
  </button>
);

const Shell = ({
  style,
  onBack,
  children,
  topPadding = 75,
  showBack = true,
}: {
  style: React.CSSProperties;
  onBack: () => void;
  children: React.ReactNode;
  /** Distance from the top to the first block; the minted screen starts higher and has no Back. */
  topPadding?: number;
  showBack?: boolean;
}) => (
  <>
    {/* Opaque floor: the gradient frame stops above the bottom nav, so the page underneath would show there. */}
    <div className="fixed inset-0 z-[54] bg-[#071019]" aria-hidden />
    <div
      className="fixed left-0 right-0 top-0 bottom-[calc(70px+env(safe-area-inset-bottom,0px))] z-[55] flex flex-col items-center overflow-y-auto"
      style={style}
    >
      <div className="relative flex w-full max-w-[430px] flex-col items-center px-4 pb-8" style={{ paddingTop: topPadding }}>
        {showBack && <BackButton onClick={onBack} />}
        <RulesButton />
        {children}
      </div>
    </div>
  </>
);

// ── Single ───────────────────────────────────────────────────
export const BetSubmitted = ({
  ticketId,
  matchLabel,
  selection,
  odds,
  stake,
  payout,
  onDone,
  onShare,
  onViewMatch,
  matchStatus,
  status,
  confirmation,
}: {
  /** On-chain confirmation (tx link, Risk Room link), shown under the summary of a fresh ticket. */
  confirmation?: ReactNode;
  ticketId?: string | null;
  /** The ticket's own status off `/profile/bets`; settled tickets stop reading "Bet Placed". */
  status?: string | null;
  matchLabel: string;
  selection: string;
  odds: ScaledOdds;
  /** The fixture's live state. Omitted when the match is not in the store: reads "Not started yet". */
  matchStatus?: { label: string; tone: PillTone };
  /** Stake in USDC base units — displayed truncated to 2dp, never rounded up. */
  stake: bigint;
  payout: bigint;
  onDone: () => void;
  onShare: () => void;
  /** Order Detail's "View match →" link — GOA-487. Absent when the ticket carries no fixture id. */
  onViewMatch?: () => void;
}) => {
  const matchTitle = (
    <span className="truncate font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF] underline decoration-solid [text-underline-position:from-font]">
      {matchLabel}
    </span>
  );
  const matchCaret = <CaretRightIcon size={15} className="shrink-0 text-[#00E676]" aria-hidden />;
  const settled = settledKind(status);
  const summaryPill: { label: string; tone: "pending" | PillTone } = settled
    ? { label: SETTLED_TITLE[settled], tone: settled === "won" ? "green" : settled === "lost" ? "red" : "neutral" }
    : { label: "Pending", tone: "pending" };
  return (
  <Shell style={SINGLE_BG_STYLE} onBack={onDone}>
    <div className="flex w-full flex-col items-center gap-12">
      <div className="flex w-[336px] max-w-full flex-col items-center">
        <div className="h-[44px] w-full pt-px text-center">
          <h2 className="font-oxanium text-[24px] font-bold leading-[36px] text-[#F1F9FF]">
            {settled ? `Bet ${SETTLED_TITLE[settled]}` : "Bet Placed"}
          </h2>
        </div>
        <TicketIdRow ticketId={ticketId ?? ""} />
      </div>

      <div className="flex w-full flex-col items-center gap-2">
        {matchStatus?.label && matchStatus.label !== "—" && (
          <StatusPill label="Match Status" value={matchStatus.label} tone={matchStatus.tone} />
        )}
        <div className="flex w-full flex-col items-center gap-5 rounded-[10px] border-[0.5px] border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] pb-0 pt-4">
          <SummaryHeader title="Bet Summary" status={summaryPill.label} statusTone={summaryPill.tone} />
          <div className="flex w-full flex-col gap-8">
            <div className="flex w-full flex-col px-4">
              <Row label="Selection" value={selection} tone="green" />
              <div className={`flex h-9 w-full items-center justify-between py-[6px] ${hairline}`}>
                <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">Match</span>
                {/* Figma 3563:5491: the match title is the link to Match Detail, not a bottom link. */}
                {onViewMatch ? (
                  <button
                    type="button"
                    onClick={onViewMatch}
                    aria-label={`Open ${matchLabel}`}
                    className="flex min-w-0 items-center justify-end gap-2"
                  >
                    {matchTitle}
                    {matchCaret}
                  </button>
                ) : (
                  <span className="flex min-w-0 items-center justify-end gap-2">
                    {matchTitle}
                    {matchCaret}
                  </span>
                )}
              </div>
            </div>
            <div className="flex w-full flex-col px-4">
              <Row label="Odds" value={`${formatScaledOdds(odds)}x`} tone="green" />
              <Row label="Stake" value={`$${formatBaseUnitsTruncated(stake)} USDC`} />
              <PayoutRow payout={payout} stake={stake} status={status} />
            </div>
          </div>
        </div>
      </div>

      {confirmation}
      <ShareButton onShare={onShare} />
    </div>
  </Shell>
  );
};

// ── Parlay ───────────────────────────────────────────────────
// A knob per leg joined by a groove: the same timeline the Active Parlays card draws. The
// knob carries the leg's own state once results are served (Figma 3376:3544): a ring while
// it is open, a check when won, a cross when lost, a barred circle when it was dropped.
const GROOVE_COLOR: Record<ParlayLegResult, string> = {
  pending: "rgba(212,255,0,0.5)",
  won: "#00E676",
  lost: "rgba(234,25,85,0.5)",
  void: "#9FBAD4",
};

/** Row geometry the knob has to line up with: 2px padding + half of the 18px title line. */
const ROW_TITLE_CENTER = 11;
const RING = 16;

const LegKnob = ({ result, size }: { result?: ParlayLegResult; size: number }) => {
  const top = ROW_TITLE_CENTER - size / 2;
  if (result === "won" || result === "lost" || result === "void") {
    const Icon = result === "won" ? CheckCircleIcon : result === "lost" ? XCircleIcon : ProhibitIcon;
    const color = result === "won" ? "#00E676" : result === "lost" ? "#EA1955" : "#9FBAD4";
    return (
      <span
        className="absolute left-0 z-10 flex items-center justify-center rounded-full bg-[#0B151F]"
        style={{ top, width: size, height: size, color }}
      >
        <Icon size={size} aria-hidden />
      </span>
    );
  }
  return (
    <span
      className="absolute z-10 rounded-full border-2 border-[#D4FF00] bg-[rgba(212,255,0,0.1)]"
      style={{ top: ROW_TITLE_CENTER - RING / 2, left: (size - RING) / 2, width: RING, height: RING }}
    />
  );
};

type ParlayLegView = {
  matchLabel: string;
  selection: string;
  odds: ScaledOdds;
  result?: ParlayLegResult;
  /** Details only: makes the leg's match title a link to that match. */
  onOpenMatch?: () => void;
};

const LegTimeline = ({ legs, knob }: { legs: ParlayLegView[]; knob: number }) => (
  <div className="flex w-full flex-col px-3 pb-2">
    {legs.map((leg, i) => {
      const last = i === legs.length - 1;
      const next = legs[i + 1];
      const knobBottom = ROW_TITLE_CENTER + (leg.result && leg.result !== "pending" ? knob : RING) / 2;
      return (
        <div key={i} className="flex gap-3">
          <div className="relative shrink-0" style={{ width: knob }}>
            <LegKnob result={leg.result} size={knob} />
            {!last && (
              <span
                className="absolute left-1/2 w-[2px] -translate-x-1/2 rounded-[10px]"
                style={{
                  top: knobBottom,
                  bottom: -(ROW_TITLE_CENTER - (next?.result && next.result !== "pending" ? knob : RING) / 2),
                  background: GROOVE_COLOR[next?.result ?? "pending"],
                }}
              />
            )}
          </div>
          <ParlayLegRow
            index={i}
            matchLabel={leg.matchLabel}
            selection={leg.selection}
            odds={leg.odds}
            result={leg.result}
            onOpenMatch={leg.onOpenMatch}
            divider
            className="flex-1"
            style={{ marginRight: 334 - 290 - knob - 12 }}
          />
        </div>
      );
    })}
  </div>
);

const NftChip = () => (
  <span className="flex items-center justify-center gap-[2px] rounded-[4px] bg-[rgba(212,255,0,0.1)] px-2 py-[3px]">
    <CubeIcon size={16} className="text-[#D4FF00]" aria-hidden />
    <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-white">NFT</span>
  </span>
);

const DIRECTION_ARROW = { down: "▼", up: "▲" } as const;

export const ParlaySubmitted = ({
  ticketId,
  legs,
  combinedOdds,
  stake,
  payout,
  variant = "details",
  status,
  inPlay = false,
  matchStatus,
  onDone,
  onShare,
  onNextBet,
  onViewMatch,
  confirmation,
}: {
  /** On-chain confirmation (tx link, Risk Room link), shown under the summary of a fresh ticket. */
  confirmation?: ReactNode;
  ticketId?: string | null;
  legs: ParlayLegView[];
  combinedOdds: ScaledOdds;
  stake: bigint;
  payout: bigint;
  /**
   * `minted` is the screen right after the ticket is placed (Figma 3375:3397); `details` is an
   * existing ticket opened from Profile or Match (Figma 3376:3544).
   */
  variant?: "minted" | "details";
  /** The ticket's own status off `/profile/bets`; drives the pills when legs carry no result. */
  status?: string | null;
  inPlay?: boolean;
  /** The fixtures' live state off `/profile/bets` `matchStatus`; wins over the derived pill when present. */
  matchStatus?: { label: string; tone: PillTone };
  onDone: () => void;
  onShare: () => void;
  /** Details only: leaves the ticket for Trade. */
  onNextBet?: () => void;
  /** Details only: "View match →" — opens the ticket's match, or a picker when it spans several. */
  onViewMatch?: () => void;
}) => {
  // Per-leg results are not served on every ticket, so for those this is "unknown" and
  // nothing below changes. With them, the knobs, the repriced odds and the note appear.
  const settlement = summarizeParlaySettlement(legs);
  const settlementNote = parlaySettlementNote(settlement);
  const minted = variant === "minted";
  const dropped = settlement.droppedLegIndexes.length;
  // A ticket with every leg cancelled is refunded at 1.00x (V3.2 §1.1): nothing is left to
  // reprice, and the odds combiner's 1.01x floor must not read as a price drop.
  const allVoid = settlement.kind === "all-void";
  const repricedDirection =
    dropped === 0 || allVoid ? null : settlement.repricedOdds < settlement.originalOdds ? "down" : "up";
  const shownOdds = allVoid ? 1000 : dropped > 0 ? settlement.repricedOdds : combinedOdds;

  const betStatus: { label: string; tone: PillTone } = (() => {
    if (minted) return { label: "Not started yet", tone: "neutral" };
    switch (settlement.kind) {
      case "won":
      case "repriced-won":
        return { label: "Won", tone: "green" };
      case "lost":
      case "lost-early":
        return { label: "Lost", tone: "red" };
      case "all-void":
        return { label: "Refunded", tone: "neutral" };
      default:
    }
    if (status === "won") return { label: "Won", tone: "green" };
    if (status === "lost") return { label: "Lost", tone: "red" };
    if (status === "refunded") return { label: "Refunded", tone: "neutral" };
    if (matchStatus) return matchStatus;
    const started = inPlay || legs.some((leg) => leg.result === "won");
    return started ? { label: "In play", tone: "lime" } : { label: "Not started yet", tone: "neutral" };
  })();

  const summaryStatus: { label: string; tone: "pending" | PillTone } = (() => {
    switch (status) {
      case "settling":
        return { label: "Settling", tone: "lime" };
      case "won":
        return { label: "Won", tone: "green" };
      case "lost":
        return { label: "Lost", tone: "red" };
      case "refunded":
        return { label: "Refunded", tone: "neutral" };
      default:
        // V3.2 §7: an open ticket with a leg already won reads "Partially complete".
        return settlement.kind === "pending" && legs.some((leg) => leg.result === "won")
          ? { label: "Partially complete", tone: "lime" }
          : { label: "Pending", tone: "pending" };
    }
  })();

  const rowPad = minted ? "px-3" : "px-4";
  const knob = minted ? 16 : 20;

  const summaryCard = (
    <div className="flex w-full flex-col items-center gap-5 rounded-[10px] border-[0.5px] border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] pb-0 pt-4">
      <SummaryHeader title="Parlay Summary" status={summaryStatus.label} statusTone={summaryStatus.tone} />

      <div className="flex w-full flex-col gap-2">
        <LegTimeline legs={legs} knob={knob} />
        {dropped > 0 && !allVoid ? (
          <p className="w-full px-3 text-center font-oxanium text-[10px] font-normal leading-4 tracking-[0.2px] text-[#FF9500]">
            {dropped} {dropped === 1 ? "Leg" : "Legs"} Cancelled, Odds repriced
          </p>
        ) : (
          settlementNote && (
            <p className="w-full px-4 font-oxanium text-[11px] leading-[16px] text-[#9FBAD4]">{settlementNote}</p>
          )
        )}
      </div>

      <div className={`flex w-full flex-col ${rowPad}`}>
        <Row
          label="Combined Odds"
          tone={repricedDirection ? "primary" : "green"}
          value={
            repricedDirection ? (
              <span className="flex items-center gap-1 text-[#FF9500]">
                <span aria-hidden className="text-[12px] uppercase tracking-[0.6px]">
                  {DIRECTION_ARROW[repricedDirection]}
                </span>
                {formatScaledOdds(shownOdds)}x
              </span>
            ) : (
              `${formatScaledOdds(shownOdds)}x`
            )
          }
        />
        <Row label="Stake" value={`$${formatBaseUnitsTruncated(stake)} USDC`} />
        <PayoutRow payout={payout} stake={stake} status={minted ? null : status} tone="green" />
      </div>
    </div>
  );

  if (minted) {
    return (
      <Shell style={PARLAY_BG_STYLE} onBack={onDone} topPadding={48} showBack={false}>
        <div className="flex w-full flex-col items-center gap-[14px]">
          <div className="flex flex-col items-center gap-3">
            <span className="flex h-14 items-center justify-center rounded-full border-[1.4px] border-[#00E676] bg-[rgba(241,249,255,0.07)] px-[14.5px] shadow-[0_0_6.72px_rgba(0,230,118,0.8),0_0_11.2px_rgba(0,230,118,0.6)]">
              <img src={stackIcon} alt="" width={26.88} height={26.88} className="size-[26.88px]" />
            </span>
            <div className="flex w-[336px] max-w-full flex-col items-center gap-[6px]">
              <div className="flex flex-col items-center">
                <h2 className="h-[37px] pt-px text-center font-oxanium text-[24px] font-bold leading-[36px] text-[#00E676]">
                  Parlay Placed Successfully!
                </h2>
                <TicketIdRow ticketId={ticketId ?? ""} />
              </div>
              <NftChip />
            </div>
          </div>

          <div className="flex w-full flex-col items-center gap-6">
            <div className="flex w-full flex-col items-center gap-2">
              <StatusPill label="Bet Status" value={betStatus.label} tone={betStatus.tone} />
              {summaryCard}
              {confirmation}
            </div>
            <div className="flex w-full max-w-[330px] flex-col gap-3">
              <button
                type="button"
                onClick={onDone}
                className="h-[54px] w-full rounded-[10px] bg-[#00E676] font-oxanium text-[16px] font-bold leading-[24px] text-[#071019]"
              >
                Done
              </button>
              <ShareButton onShare={onShare} />
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell style={PARLAY_BG_STYLE} onBack={onDone}>
      <div className="flex w-full flex-col items-center gap-5">
        <div className="flex w-[336px] max-w-full flex-col items-center gap-3">
          <div className="flex w-full flex-col items-center text-center">
            <h2 className="font-oxanium text-[24px] font-bold leading-[36px] text-[#F1F9FF]">
              {settledKind(status) ? `Parlay ${SETTLED_TITLE[settledKind(status)!]}` : "Parlay Placed"}
            </h2>
            <p className="font-oxanium text-[14px] font-normal uppercase leading-[22px] text-[#D4FF00]">
              {legs.length}-leg parlay
            </p>
          </div>
          <div className="flex flex-col items-center gap-3">
            <TicketIdRow ticketId={ticketId ?? ""} />
            <NftChip />
          </div>
        </div>

        <div className="flex w-full flex-col items-center gap-2">
          <StatusPill label="Bet Status" value={betStatus.label} tone={betStatus.tone} />
          {summaryCard}
          {status === "settling" && (
            <div className="flex w-full flex-col items-center gap-2">
              <div className="flex h-[38px] w-full items-center justify-between rounded-[8px] bg-[rgba(0,207,255,0.1)] px-2 py-[6px]">
                <span className="px-2 font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                  Settling in
                </span>
                <span className="flex items-center px-3">
                  <img src={hourglassIcon} alt="" width={16} height={16} className="size-4" />
                  {/* The engine serves no settlement ETA, so the hourglass stands without a countdown. */}
                </span>
              </div>
              <p className="w-full px-[14px] font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                Your result is being verified. This usually takes less than 10 minutes.
              </p>
            </div>
          )}
        </div>

        <div className="flex w-full max-w-[330px] flex-col gap-5">
          <ShareButton onShare={onShare} />
          {onViewMatch && (
            <div className="flex justify-center">
              <ViewMatchLink onClick={onViewMatch} />
            </div>
          )}
          <button
            type="button"
            onClick={onNextBet ?? onDone}
            className="h-[54px] w-full rounded-[10px] bg-[#00E676] font-oxanium text-[16px] font-bold leading-[24px] text-[#071019]"
          >
            Place your next bet!
          </button>
        </div>
      </div>
    </Shell>
  );
};
