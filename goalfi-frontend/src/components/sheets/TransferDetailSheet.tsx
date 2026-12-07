import { useEffect, useState } from "react";
import { X, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { getFeedTransferDetail } from "@/lib/api";
import { ApiHttpError } from "@/lib/apiHttpError";
import { formatTransferTimestamp, formatUtcToLocal, parseUtcTimestamp } from "@/lib/timeUtils";
import type { FeedTransferDetail, RumorStage } from "@/types/domain";

/**
 * GET /feed/transfers/:id, rendered as the reporting behind a card.
 *
 * This is the only place a rumor's confidence number is allowed to appear. On the card a
 * bare percentage invites "percent of what?" with no room to answer; here the source list
 * that produced it sits directly underneath, so the number is accountable.
 */

const STAGE_LABEL: Record<RumorStage, string> = {
  interest: "RUMOUR",
  talks: "IN TALKS",
  advanced: "CLOSING IN",
  agreed: "AGREED",
  medical: "MEDICAL",
  completed: "DONE DEAL",
};

/** Absolute date for the timeline — a source's own publish moment, not its age. */
function publishedLabel(publishedAt: string | null): string {
  if (!publishedAt || !parseUtcTimestamp(publishedAt)) return "";
  return formatUtcToLocal(publishedAt, "MMM d, HH:mm");
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; detail: FeedTransferDetail }
  /** 404 here means this card is gone, not that the endpoint is missing. */
  | { kind: "gone" }
  | { kind: "error" };

export const TransferDetailSheet = ({
  id,
  onClose,
}: {
  /** Opaque card id, `c_…` or `r_…`; doubles as the path param. */
  id: string;
  onClose: () => void;
}) => {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  useScrollLock(true);

  useEffect(() => {
    let live = true;
    setState({ kind: "loading" });

    getFeedTransferDetail(id)
      .then((detail) => {
        if (live) setState({ kind: "ready", detail });
      })
      .catch((error: unknown) => {
        if (!live) return;
        /*
         * Deliberately not `isEndpointUnavailable`: on every other route in this app a
         * 404 means the feature is absent from the deployment, but this route serves one
         * card by id. A rumor that gets confirmed is replaced by a confirmed card with a
         * different id, so a 404 here is a card that has moved on — a normal outcome,
         * not a broken backend.
         */
        setState(
          error instanceof ApiHttpError && error.status === 404
            ? { kind: "gone" }
            : { kind: "error" },
        );
      });

    return () => {
      live = false;
    };
  }, [id]);

  const detail = state.kind === "ready" ? state.detail : null;
  const isRumor = detail?.status === "rumor";
  const sources = detail?.sources ?? [];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative max-h-[85vh] w-full max-w-[430px] overflow-y-auto rounded-t-[14px] border-t-2 border-[#00E676] bg-[#071019] animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-[2px]">
              <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
                {detail?.playerName ?? "Transfer report"}
              </h2>
              <p className="font-oxanium text-[14px] font-normal leading-[22px] text-[#9FBAD4]">
                {detail
                  ? isRumor
                    ? "Reported by the press — not yet confirmed"
                    : "Confirmed transfer"
                  : "Loading the reporting behind this card"}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="relative flex size-7 shrink-0 items-center justify-center rounded-[14px] bg-[rgba(241,249,255,0.07)] before:absolute before:-inset-2 before:content-['']"
            >
              <X className="size-3.5 text-[#9FBAD4]" />
            </button>
          </div>

          <div className="my-4 h-px bg-[rgba(241,249,255,0.07)]" />

          {state.kind === "loading" && (
            <div className="flex items-center justify-center gap-2 py-10">
              <Loader2 className="size-4 animate-spin text-[#9FBAD4]" />
              <span className="font-oxanium text-[12px] font-normal leading-4 text-[#9FBAD4]">
                Loading report…
              </span>
            </div>
          )}

          {state.kind === "gone" && (
            <p className="py-10 text-center font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
              This report is no longer in the feed. Rumors are replaced by the confirmed
              transfer once the deal is official.
            </p>
          )}

          {state.kind === "error" && (
            <div className="flex items-start gap-2 py-10">
              <AlertTriangle className="mt-[2px] size-4 shrink-0 text-[#FF9500]" />
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
                Couldn&apos;t load this report. Close and try again.
              </p>
            </div>
          )}

          {detail && (
            <div className="flex flex-col gap-4">
              {/* The deal, in one line each */}
              <div className="flex flex-col gap-1.5">
                <Row label="Move" value={dealLine(detail)} />
                {detail.fee && (
                  <Row label={isRumor ? "Reported fee" : "Transfer fee"} value={detail.fee} />
                )}
                {isRumor && detail.stage && (
                  <Row label="Stage" value={STAGE_LABEL[detail.stage]} />
                )}
                {detail.timestamp && (
                  <Row
                    label={isRumor ? "Last reported" : "Deal date"}
                    value={formatTransferTimestamp(detail.timestamp)}
                  />
                )}
              </div>

              {/*
                The "we called it" moment: this rumor was still a report when we published
                it, and real transfer data has since caught up with it.
              */}
              {detail.resolvedAt && (
                <div className="flex items-start gap-2 rounded-[10px] border border-[rgba(0,230,118,0.3)] bg-[rgba(0,230,118,0.08)] p-3">
                  <CheckCircle2 className="mt-[1px] size-4 shrink-0 text-[#00E676]" />
                  <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                    We reported this before it was official — confirmed by transfer data on{" "}
                    <span className="font-semibold text-[#00E676]">
                      {formatUtcToLocal(detail.resolvedAt, "MMM d")}
                    </span>
                    .
                  </p>
                </div>
              )}

              {/*
                Confidence, and only here. The basis note is not decoration: without it the
                number is a percentage of nothing in particular.
              */}
              {isRumor && typeof detail.confidence === "number" && (
                <div className="flex flex-col gap-1.5 rounded-[10px] border border-[rgba(241,249,255,0.07)] bg-[rgba(241,249,255,0.04)] p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                      Report confidence
                    </span>
                    <span className="font-oxanium text-[20px] font-bold leading-[24px] text-[#D4FF00]">
                      {detail.confidence}
                      <span className="text-[12px] font-semibold text-[#9FBAD4]">/100</span>
                    </span>
                  </div>
                  <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#8A9BB0]">
                    Scored from how many outlets carry the deal, how they rate as sources,
                    and how far along they say it is. It is not a probability that the
                    transfer completes.
                  </p>
                </div>
              )}

              {/* The reporting timeline that justifies all of the above */}
              {sources.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                    {sources.length === 1 ? "Source" : `${sources.length} sources`}
                  </span>
                  <ol className="flex flex-col">
                    {sources.map((source, index) => (
                      <li key={`${source.url}-${index}`} className="flex gap-3">
                        {/* Spine: a dot per report, joined except after the last */}
                        <div className="flex shrink-0 flex-col items-center pt-[5px]">
                          <span className="size-[7px] rounded-full bg-[#00CFFF]" />
                          {index < sources.length - 1 && (
                            <span className="w-px flex-1 bg-[rgba(241,249,255,0.15)]" />
                          )}
                        </div>
                        <div className="flex min-w-0 flex-col gap-[2px] pb-4">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF] underline decoration-[rgba(241,249,255,0.3)]"
                            >
                              {source.sourceName}
                            </a>
                            {source.stage && (
                              <span className="font-oxanium text-[10px] font-semibold uppercase leading-[10px] tracking-[0.2px] text-[#00CFFF]">
                                {STAGE_LABEL[source.stage]}
                              </span>
                            )}
                            {publishedLabel(source.publishedAt) && (
                              <span className="font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#8A9BB0]">
                                {publishedLabel(source.publishedAt)}
                              </span>
                            )}
                          </div>
                          {source.title && (
                            <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
                              {source.title}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/*
                A confirmed card has no sources array — it came from transfer data, not
                from reporting — so say that rather than leaving the sheet looking short.
              */}
              {!isRumor && sources.length === 0 && (
                <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#8A9BB0]">
                  Confirmed from official transfer data, so there is no press timeline to
                  show.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/** "Tottenham → Atlético Madrid", or one-sided when no origin club was named. */
function dealLine(detail: FeedTransferDetail): string {
  const to = detail.toClub ?? "";
  return detail.fromClub ? `${detail.fromClub} → ${to}` : `→ ${to}`;
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3">
    <span className="font-oxanium text-[11px] font-normal leading-4 text-[#9FBAD4]">
      {label}
    </span>
    <span className="min-w-0 text-right font-oxanium text-[12px] font-semibold leading-4 text-[#F1F9FF]">
      {value}
    </span>
  </div>
);
