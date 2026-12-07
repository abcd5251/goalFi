import type { FeedItem, RumorStage } from "@/types/domain";
import { formatTransferTimestamp } from "@/lib/timeUtils";
import { useCrestTone } from "@/lib/crestContrast";
import shareIcon from "@/assets/transfer-card/share.svg";
import transferArrowIcon from "@/assets/transfer-card/transfer-arrow.svg";
import chatsCircleIcon from "@/assets/transfer-card/chats-circle.svg";
import newspaperIcon from "@/assets/transfer-card/newspaper.svg";
import caretRightIcon from "@/assets/transfer-card/caret-right.svg";

/**
 * The transfer feed's one card, in two statuses.
 *
 * Figma: confirmed 2721:4844, rumor 2710:4054. The two designs are the same composition
 * with four substitutions — the status word, the connector glyph between the crests, the
 * fee label, and what fills the footer — so this is one component rather than two.
 *
 * Every field except the player's name and the destination club can be absent, and
 * absence is a normal state rather than an error: only ~25% of confirmed cards name a
 * money amount, ~35% of rumors name no origin club, and rumor crests are missing while
 * the club cache warms up. Each slot is therefore its own small component that renders
 * nothing (or a text fallback) rather than a placeholder, a dash or an empty label.
 *
 * There is no player image. An earlier revision of the design carried a 108px headshot,
 * but `playerPhoto` is null whenever upstream omitted the player id, always null on
 * rumors, and — worse, because it is undetectable — serves a generic silhouette at HTTP
 * 200 for obscure and youth players. A slot that is empty or wrong that often was cut
 * from the design rather than propped up with a fallback.
 *
 * There is deliberately no confidence bar. `credibility` used to drive one, hardcoded to
 * 100 on every row, so it was always full and said nothing. A rumor's real confidence
 * score lives on the detail sheet, next to the source list that justifies it.
 */

/** Stage wording. `interest` is omitted — the RUMOR chip beside it already says that. */
const STAGE_LABEL: Record<RumorStage, string | null> = {
  interest: null,
  talks: "IN TALKS",
  advanced: "CLOSING IN",
  agreed: "AGREED",
  medical: "MEDICAL",
  completed: "DONE DEAL",
};

/** "Cristian Romero" -> "CR", "C. Romero" -> "CR", "Tottenham" -> "TOT". */
function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/**
 * A club crest in a fixed square box.
 *
 * Crests are not square — Spurs ships 82x150, Man City 150x150 — so the image is
 * contained, never cropped and never stretched, whatever the source dimensions. A null
 * crest (about 1% of confirmed rows, more on rumors early on) falls back to the club's
 * initials so the row keeps its rhythm.
 */
const ClubCrest = ({
  club,
  logo,
  shape,
}: {
  club: string;
  logo?: string | null;
  shape: "circle" | "rounded";
}) => {
  const radius = shape === "circle" ? "rounded-full" : "rounded-[6px]";
  const tone = useCrestTone(logo);

  if (!logo) {
    return (
      <div
        aria-label={club}
        className={`flex size-[36px] shrink-0 items-center justify-center bg-[rgba(241,249,255,0.07)] ${radius}`}
      >
        <span className="font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#9FBAD4]">
          {initialsOf(club)}
        </span>
      </div>
    );
  }

  // Crests ship as transparent PNGs, and a dark one (Spurs' navy cockerel) vanishes against
  // the card. The plate is only for those: the designer's note (Frame 14) is that it was never
  // meant to be persistent, and behind a colourful crest it is just a grey disc. A crest whose
  // pixels can't be read yet gets a faint wash, not nothing, so a dark one is never lost.
  const plate =
    tone === "dark" ? "bg-[#9FBAD4]" : tone === "unknown" ? "bg-[rgba(241,249,255,0.1)]" : "";

  return (
    <div
      className={`flex size-[36px] shrink-0 items-center justify-center overflow-hidden ${radius} ${plate}`}
    >
      <img
        src={logo}
        alt={club}
        loading="lazy"
        decoding="async"
        className="size-[32px] object-contain"
      />
    </div>
  );
};

/** One label/value line. Renders nothing at all when there is no value. */
const DetailLine = ({ label, value }: { label: string; value?: string | null }) => {
  if (!value) return null;
  return (
    <p className="whitespace-nowrap font-oxanium text-[12px] leading-[18px]">
      <span className="font-normal text-[#F1F9FF]">{label}</span>{" "}
      <span className="font-semibold text-[#00E676]">{value}</span>
    </p>
  );
};

export const TransferMarketCard = ({
  item,
  onOpenDetail,
  showTag = true,
}: {
  item: FeedItem;
  /** Opens the detail sheet for this card. `id` is opaque — passed through untouched. */
  onOpenDetail?: (id: string) => void;
  showTag?: boolean;
}) => {
  const isRumor = item.status === "rumor";
  const stageLabel = isRumor && item.stage ? STAGE_LABEL[item.stage] : null;
  const age = formatTransferTimestamp(item.timestamp);
  const sourceCount = item.sourceCount ?? 0;

  return (
    <div className="flex flex-col gap-3 rounded-[10px] border border-[rgba(241,249,255,0.07)] bg-[rgba(0,207,255,0.1)] p-3">
      {/* Header: provenance chips left, age right */}
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {showTag && (
            <div className="flex h-6 shrink-0 items-center gap-[6px] rounded-[4px] bg-[rgba(241,249,255,0.07)] px-[6px] py-[2px]">
              <img src={shareIcon} alt="" className="size-4" />
              <span className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
                Transfer Market
              </span>
            </div>
          )}
          <span
            className={`shrink-0 font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] ${
              isRumor ? "text-[#D4FF00]" : "text-[#00E676]"
            }`}
          >
            {isRumor ? "RUMOR" : "CONFIRMED"}
          </span>
          {/*
            The stage is kept beside the RUMOR chip rather than replacing it. `completed`
            is the most common stage and its label is DONE DEAL — on its own that would
            read as a confirmed transfer, which is exactly what it is not.
          */}
          {stageLabel && (
            <span className="shrink-0 font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#00CFFF]">
              {stageLabel}
            </span>
          )}
        </div>
        {age && (
          <span className="shrink-0 font-oxanium text-[10px] font-semibold leading-[10px] tracking-[0.2px] text-[#9FBAD4]">
            {age}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pl-3">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[6px]">
          {/* Crests. One-sided when no origin club was named — the arrow still points. */}
          <div className="flex items-center gap-4">
            {item.fromClub && (
              <ClubCrest club={item.fromClub} logo={item.fromClubLogo} shape="circle" />
            )}
            {isRumor ? (
              <img src={chatsCircleIcon} alt="" className="size-6 shrink-0" />
            ) : (
              <img
                src={transferArrowIcon}
                alt=""
                className="h-[15px] w-[19.5px] shrink-0"
              />
            )}
            {item.toClub && (
              <ClubCrest club={item.toClub} logo={item.toClubLogo} shape="rounded" />
            )}
          </div>

          <div className="flex min-w-0 flex-col">
            <h3 className="break-words font-oxanium text-[20px] font-bold leading-[36px] text-white">
              {item.playerName}
            </h3>
            {/*
              Destination and fee share a row. `flex-wrap` rather than the design's fixed
              widths: the sample is "Atlético Madrid", but a club like Borussia
              Mönchengladbach beside a fee would otherwise push past the card edge.
            */}
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-9">
              <DetailLine label="To:" value={item.toClub} />
              <DetailLine
                label={isRumor ? "Reported Fee:" : "Transfer Fee:"}
                value={item.fee}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer: what the press said, and the way into the full report */}
      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {/*
            Verbatim from the outlet, so it is set as a quotation and attributed. A
            generated summary here would make an unconfirmed deal our own assertion.
          */}
          {item.quote && (
            <p className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#9FBAD4]">
              {`“${item.quote}”`}
            </p>
          )}
          {item.sourceName && (
            <p className="font-oxanium text-[10px] leading-[12px] tracking-[0.2px]">
              <span className="font-semibold text-[#F1F9FF]">{item.sourceName}</span>
              {sourceCount > 1 && (
                <span className="font-normal text-[#9FBAD4]">{` +${sourceCount - 1} more`}</span>
              )}
            </p>
          )}
        </div>

        <button
          type="button"
          aria-label="Transfer details"
          onClick={() => onOpenDetail?.(item.id)}
          className="flex h-6 shrink-0 items-center justify-center gap-1 rounded-[4px] border-[0.5px] border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] px-[6px] py-[2px]"
        >
          <img src={newspaperIcon} alt="" className="size-4" />
          <img src={caretRightIcon} alt="" className="size-4" />
        </button>
      </div>
    </div>
  );
};
