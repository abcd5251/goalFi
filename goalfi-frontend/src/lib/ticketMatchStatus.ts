/**
 * A ticket's fixture state as `GET /profile/bets` serves it: `matchStatus` on each single and on
 * each parlay leg in `legDetails`. Absent when the fixture isn't on record. The bet's own
 * `status` stays "pending" while the match is live, so it can't answer "is it in play?".
 */
export interface TicketMatchStatus {
  short: string;
  long: string;
  elapsed: number | null;
  isLive: boolean;
  /**
   * `regularTimeResultStatus` (#40), when served. `non_standard`: the match is postponed or
   * suspended and its refund window is still open. `refund`: the window has passed (CANC at
   * once; PST/SUSP/INT/ABD/AWD/WO 24h after kickoff). A single is then refunded by an admin,
   * so the money can arrive a bit later than this flag.
   */
  resultStatus?: string;
}

export type TicketMatchStatusTone = "neutral" | "green" | "lime" | "red";

export interface TicketMatchStatusLabel {
  label: string;
  tone: TicketMatchStatusTone;
}

/** `owner` is the bet or leg the status came on, which may carry `regularTimeResultStatus` itself. */
export function parseTicketMatchStatus(raw: unknown, owner?: unknown): TicketMatchStatus | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  const short = typeof value.short === "string" ? value.short.trim().toUpperCase() : "";
  if (!short) return undefined;
  const elapsed = Number(value.elapsed);
  const ownerResult =
    owner && typeof owner === "object" ? (owner as Record<string, unknown>).regularTimeResultStatus : undefined;
  const rawResult = value.regularTimeResultStatus ?? ownerResult;
  const resultStatus = typeof rawResult === "string" && rawResult.trim() ? rawResult.trim().toLowerCase() : undefined;
  return {
    short,
    long: typeof value.long === "string" ? value.long : "",
    elapsed: value.elapsed != null && value.elapsed !== "" && Number.isFinite(elapsed) ? elapsed : null,
    isLive: value.isLive === true,
    ...(resultStatus ? { resultStatus } : {}),
  };
}

const FINISHED = new Set(["FT", "AET", "PEN"]);
const NOT_STARTED = new Set(["NS", "TBD"]);
const CANCELLED = new Set(["CANC"]);
/**
 * Off-schedule codes the backend waits on for 24h after kickoff before calling a refund (#40).
 * Until then the match may still be played, so none of them reads as cancelled or refunded.
 */
const WAITING_LABEL: Record<string, string> = {
  PST: "Postponed – waiting",
  SUSP: "Suspended – waiting",
  INT: "Interrupted – waiting",
  ABD: "Abandoned – waiting",
  AWD: "Awarded – waiting",
  WO: "Walkover – waiting",
};

export const REFUND_IN_PROGRESS_TEXT = "Refund in progress";

interface TicketMatchStatusOptions {
  /** The ticket's own status. A bet already refunded says so itself; the pill does not repeat it. */
  betStatus?: string;
  /** Parlay legs are dropped and repriced automatically, never refunded one by one. */
  parlayLeg?: boolean;
}

/** The "Match Status" pill for a ticket. `undefined` for a code with no mapping, so callers fall back. */
export function ticketMatchStatusLabel(
  status: TicketMatchStatus | undefined,
  options: TicketMatchStatusOptions = {},
): TicketMatchStatusLabel | undefined {
  if (!status) return undefined;
  if (status.isLive) {
    const minute = status.elapsed != null ? ` ${status.elapsed}'` : "";
    return { label: status.short === "HT" ? "Half time" : `In play${minute}`, tone: "lime" };
  }
  if (NOT_STARTED.has(status.short)) return { label: "Not started yet", tone: "neutral" };
  if (FINISHED.has(status.short)) return { label: "Finished", tone: "neutral" };
  // `refund` is the backend's call that the window has passed. Singles are refunded by an
  // admin for now, so until the bet itself reads refunded the money is still on its way.
  if (status.resultStatus === "refund" && !options.parlayLeg && options.betStatus !== "refunded") {
    return { label: REFUND_IN_PROGRESS_TEXT, tone: "neutral" };
  }
  if (CANCELLED.has(status.short)) return { label: "Cancelled", tone: "red" };
  if (WAITING_LABEL[status.short]) return { label: WAITING_LABEL[status.short], tone: "neutral" };
  if (status.resultStatus === "non_standard") return { label: "Match postponed/suspended – waiting", tone: "neutral" };
  return undefined;
}

/**
 * One pill for a whole parlay: any live leg reads "In play", otherwise the ticket is still
 * "Not started yet" until every leg's fixture is on record and finished or off.
 */
export function parlayMatchStatusLabel(
  legs: readonly (TicketMatchStatus | undefined)[],
): TicketMatchStatusLabel | undefined {
  const known = legs.map((leg) => ticketMatchStatusLabel(leg, { parlayLeg: true }));
  const live = legs.find((leg) => leg?.isLive);
  if (live) return ticketMatchStatusLabel(live, { parlayLeg: true });
  if (known.length === 0 || known.some((label) => !label)) return undefined;
  const labels = known as TicketMatchStatusLabel[];
  if (labels.every((l) => l.label === "Not started yet")) return labels[0];
  if (labels.every((l) => l.label === "Finished")) return labels[0];
  // A mix of finished and not-yet-started legs: the ticket is mid-way.
  if (labels.some((l) => l.label === "Finished")) return { label: "In play", tone: "lime" };
  return labels[0];
}

/**
 * `regularTimeResultStatus` is served on the match (list and GET /matches/:id), not on the bet,
 * so a ticket's status borrows it from the match when the bet did not carry one.
 */
export function withMatchResultStatus(
  status: TicketMatchStatus | undefined,
  match: { regularTimeResultStatus?: string } | undefined,
): TicketMatchStatus | undefined {
  if (!status || status.resultStatus || !match?.regularTimeResultStatus) return status;
  return { ...status, resultStatus: match.regularTimeResultStatus };
}
