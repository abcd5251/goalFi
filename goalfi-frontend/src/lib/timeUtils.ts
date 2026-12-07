import { format, parseISO, isValid } from "date-fns";
import {
  resolveEarliestKickoff,
  getMsUntilBettingClose,
  isBettingLocked,
  isBettingWarning,
  isKickoffPast,
  type KickoffSource,
} from "@/lib/matchTiming";
import type { MatchFixtureStatus } from "@/types/domain";

/**
 * Canonical classification of every API-Football fixture status short code.
 * See https://www.api-football.com/documentation-v3#tag/Fixtures for the full list.
 */
export type FixtureStatusCategory =
  | "scheduled" // NS, TBD — not yet started
  | "live" // 1H, HT, 2H, ET, BT, P, SUSP, INT, LIVE — in play (incl. paused/suspended)
  | "finished" // FT, AET, PEN — played to a full result
  | "cancelled" // CANC — will not be played
  | "postponed" // PST — rescheduled to an unknown date
  | "abandoned" // ABD — stopped early, may or may not be replayed
  | "notplayed"; // AWD, WO — decided without being played

const STATUS_CATEGORY: Record<string, FixtureStatusCategory> = {
  TBD: "scheduled",
  NS: "scheduled",
  "1H": "live",
  HT: "live",
  "2H": "live",
  ET: "live",
  BT: "live",
  P: "live",
  SUSP: "live",
  INT: "live",
  LIVE: "live",
  FT: "finished",
  AET: "finished",
  PEN: "finished",
  PST: "postponed",
  CANC: "cancelled",
  ABD: "abandoned",
  AWD: "notplayed",
  WO: "notplayed",
};

/** Resolve the canonical category for a match from its status short code. */
export function getFixtureStatusCategory(
  match: { status?: MatchFixtureStatus },
): FixtureStatusCategory {
  if (!match.status) return "scheduled";
  return STATUS_CATEGORY[match.status.short] ?? "scheduled";
}

export interface MatchStatusInfo {
  category: FixtureStatusCategory;
  /** In play (kickoff started, including paused/suspended). */
  isLive: boolean;
  /** Betting is unavailable / locked for this match. */
  isClosed: boolean;
  /** Render the numeric home/away score (finished or live only). */
  showScore: boolean;
  /** Short badge text shown in headers/lists (e.g. "LIVE 67'", "FT", "CANCELLED", "TBD"). */
  badge: string;
  /** State footer / banner text (e.g. "Match Ended", "Match Postponed"). */
  footer: string;
}

function liveBadge(match: { status: MatchFixtureStatus; minute?: number }): string {
  const { short, elapsed } = match.status;
  const mins = elapsed ?? match.minute ?? 0;
  switch (short) {
    case "1H":
      return `1H ${mins}'`;
    case "2H":
      return `2H ${mins}'`;
    case "HT":
      return "HT";
    case "ET":
      return `ET ${mins}'`;
    case "BT":
      return "Break";
    case "P":
      return "Pens";
    case "SUSP":
      return "Suspended";
    case "INT":
      return "Interrupted";
    case "LIVE":
      return "LIVE";
    default:
      return "LIVE";
  }
}

const NOT_PLAYED_FOOTER: Record<string, string> = {
  AWD: "Awarded (Technical Loss)",
  WO: "Walkover",
};

const NOT_PLAYED_BADGE: Record<string, string> = {
  AWD: "AWARDED",
  WO: "WALKOVER",
};

/**
 * Single source of truth for how a fixture's status should be presented in the UI.
 * Handles every possible status short code so callers never branch on raw strings.
 */
export function getMatchStatusInfo(
  match: { status?: MatchFixtureStatus; minute?: number; kickoffUtc: number; earliestKickoff?: number; isLive?: boolean },
): MatchStatusInfo {
  const category = getFixtureStatusCategory(match);
  const isLive = category === "live";

  let isClosed: boolean;
  if (isLive) {
    isClosed = true; // in play → bets locked
  } else if (category !== "scheduled") {
    isClosed = true; // any terminal status → no betting
  } else if (match.status?.short === "TBD") {
    isClosed = true; // scheduled but no kickoff known yet
  } else {
    isClosed = isBettingClosed(match); // NS: locked once kickoff passes T-60
  }

  const showScore = category === "finished" || isLive;

  let badge: string;
  let footer: string;
  switch (category) {
    case "live":
      badge = liveBadge(match as { status: MatchFixtureStatus; minute?: number });
      footer = "Match in Progress";
      break;
    case "finished":
      badge = "FT";
      footer = "Match Ended";
      break;
    case "cancelled":
      badge = "CANCELLED";
      footer = "Match Cancelled";
      break;
    case "postponed":
      badge = "POSTPONED";
      footer = "Match Postponed";
      break;
    case "abandoned":
      badge = "ABANDONED";
      footer = "Match Abandoned";
      break;
    case "notplayed":
      badge = NOT_PLAYED_BADGE[match.status?.short ?? ""] ?? "AWARDED";
      footer = NOT_PLAYED_FOOTER[match.status?.short ?? ""] ?? "Match Awarded";
      break;
    case "scheduled":
    default:
      badge = match.status?.short === "TBD" ? "TBD" : "";
      footer = match.status?.short === "TBD" ? "Time to be confirmed" : isClosed ? "Bets Closed" : "Betting Open";
      break;
  }

  return { category, isLive, isClosed, showScore, badge, footer };
}

/**
 * Parse API timestamps (Unix seconds/ms or ISO-8601 UTC strings) to a Date in local runtime.
 */
export function parseUtcTimestamp(value: string | number): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 1e12 ? value * 1000 : value);
  }
  if (typeof value === "string" && value.trim()) {
    const asNum = Number(value);
    if (Number.isFinite(asNum) && /^\d+(\.\d+)?$/.test(value.trim())) {
      return new Date(asNum < 1e12 ? asNum * 1000 : asNum);
    }
    const parsed = parseISO(value);
    return isValid(parsed) ? parsed : null;
  }
  return null;
}

/** Format a UTC API timestamp for display in the user's device local timezone. */
export function formatUtcToLocal(
  value: string | number,
  pattern = "HH:mm",
  timezone?: string,
): string {
  const date = parseUtcTimestamp(value);
  if (!date) return "—";
  if (timezone && timezone !== "auto" && timezone !== "Local") {
    return formatInTimezone(date, timezone, pattern);
  }
  return format(date, pattern);
}

/**
 * Constructing an `Intl.DateTimeFormat` resolves the locale and the timezone database,
 * roughly an order of magnitude dearer than `.format()` on an existing instance, and
 * the formatters below are reached once per list item per render. The instances are
 * stateless, so they are cached on their full option set and reused.
 */
const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormat(
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${JSON.stringify(options)}`;
  const cached = dateTimeFormatters.get(key);
  if (cached) return cached;

  // Throws on an invalid IANA name — callers rely on that, so nothing is cached here.
  const formatter = new Intl.DateTimeFormat(locale, options);
  dateTimeFormatters.set(key, formatter);
  return formatter;
}

/** Short timezone label for the device (e.g. UTC+8, PST). */
export function getDeviceTimezoneShort(): string {
  try {
    const parts = getDateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(new Date());
    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "Local";
    // Replace any "GMT" prefix with "UTC" so the user never sees "GMT"
    return raw.replace(/^GMT/, "UTC");
  } catch {
    return "Local";
  }
}

function normalizeTimezoneOffsetLabel(label: string): string {
  const utcLabel = label.replace(/^GMT/i, "UTC");
  if (utcLabel === "UTC") return utcLabel;
  return utcLabel.replace(/^UTC([+-])/, "UTC $1");
}

/** UTC offset label for a timestamp in the selected timezone, DST-aware. */
export function formatTimezoneOffsetLabel(
  source: KickoffSource | number,
  timezone?: string,
): string {
  const kickoff = typeof source === "number" ? source : resolveEarliestKickoff(source);
  if (!Number.isFinite(kickoff)) return getDeviceTimezoneShort();
  const date = new Date(kickoff * 1000);
  const effectiveTimezone =
    timezone && timezone !== "auto" && timezone !== "Local"
      ? timezone
      : getDateTimeFormat(undefined, {}).resolvedOptions().timeZone;

  try {
    const parts = getDateTimeFormat("en-US", {
      timeZone: effectiveTimezone,
      timeZoneName: "shortOffset",
    }).formatToParts(date);
    const raw = parts.find((p) => p.type === "timeZoneName")?.value;
    if (raw) return normalizeTimezoneOffsetLabel(raw);
  } catch {
    // Fall through to a stable local/device label.
  }

  return normalizeTimezoneOffsetLabel(getDeviceTimezoneShort());
}

function formatInTimezone(date: Date, timezone: string, pattern = "HH:mm"): string {
  // Try IANA timezone first (e.g. "Asia/Bangkok", "America/New_York", "UTC")
  try {
    const options: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    };
    if (pattern.includes("MMM")) options.month = "short";
    if (pattern.includes("d")) options.day = "numeric";
    
    return getDateTimeFormat("en-US", options).format(date);
  } catch {
    // not a valid IANA name
  }

  // Parse UTC offset strings like "UTC+8", "UTC-5", "UTC+5:30"
  const utcMatch = timezone.match(
    /^UTC([+-])(\d{1,2})(?::(\d{2}))?$/i,
  );
  if (utcMatch) {
    const sign = utcMatch[1] === "+" ? 1 : -1;
    const hours = Number(utcMatch[2]);
    const minutes = Number(utcMatch[3] ?? "0");
    const totalOffsetMs = sign * (hours * 3600000 + minutes * 60000);
    const shifted = new Date(date.getTime() + totalOffsetMs);
    if (pattern.includes("MMM")) {
      return format(shifted, pattern);
    }
    const hh = String(shifted.getUTCHours()).padStart(2, "0");
    const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  // fallback: format in local timezone
  return format(date, pattern);
}

/**
 * Format earliest kickoff to HH:mm in the given timezone.
 * Pass `timezone` as an IANA name (e.g. "Asia/Bangkok", "UTC") or
 * UTC-offset string (e.g. "UTC+8", "UTC-5"). When omitted or "auto",
 * uses the device local timezone.
 */
export function formatKickoffTime(
  source: KickoffSource | number,
  timezone?: string,
): string {
  const kickoff = typeof source === "number" ? source : resolveEarliestKickoff(source);
  if (!Number.isFinite(kickoff)) return "--:--";
  const date = new Date(kickoff * 1000);
  if (timezone && timezone !== "auto" && timezone !== "Local") {
    return formatInTimezone(date, timezone);
  }
  return format(date, "HH:mm");
}

/** Match has started (kickoff in the past). */
export function isMatchPast(source: KickoffSource | number): boolean {
  const kickoff = typeof source === "number" ? source : resolveEarliestKickoff(source);
  if (!Number.isFinite(kickoff)) return false;
  return isKickoffPast(kickoff);
}

export function isActuallyLive(match: { isLive: boolean; status?: MatchFixtureStatus; kickoffUtc: number; earliestKickoff?: number; minute?: number }): boolean {
  if (match.status) {
    return getFixtureStatusCategory(match) === "live";
  }
  if (!match.isLive) return false;
  const kickoff = resolveEarliestKickoff(match);
  if (!Number.isFinite(kickoff)) return false;
  if ((match.minute ?? 0) >= 100) return false;
  const MAX_MATCH_DURATION_MS = 120 * 60 * 1000;
  return Date.now() - kickoff * 1000 < MAX_MATCH_DURATION_MS;
}

export function isBettingClosed(match: { kickoffUtc: number; earliestKickoff?: number; isLive?: boolean }): boolean {
  const kickoff = resolveEarliestKickoff(match);
  if (!Number.isFinite(kickoff)) return true;
  return isBettingLocked(kickoff, match.isLive ?? false);
}

export type MatchState = "prematch" | "live" | "ended";

export function getMatchState(match: { isLive: boolean; status?: MatchFixtureStatus; kickoffUtc: number; earliestKickoff?: number; minute?: number; homeScore?: number; awayScore?: number }): MatchState {
  if (match.status) {
    const category = getFixtureStatusCategory(match);
    if (category === "live") return "live";
    if (category !== "scheduled") return "ended";
    return "prematch";
  }
  if (isActuallyLive(match)) return "live";
  const kickoff = resolveEarliestKickoff(match);
  if (Number.isFinite(kickoff) && isKickoffPast(kickoff)) return "ended";
  if (!match.isLive && (match.minute ?? 0) >= 90) return "ended";
  if (!match.isLive && (match.homeScore ?? 0) + (match.awayScore ?? 0) > 0) return "ended";
  return "prematch";
}

/** Match has a final played result (FT / AET / PEN) and should show a score. */
export function isMatchFinished(match: { status?: MatchFixtureStatus }): boolean {
  return getFixtureStatusCategory(match) === "finished";
}

/** Any terminal status (finished, cancelled, postponed, abandoned, not played). */
export function isMatchEnded(match: { isLive: boolean; status?: MatchFixtureStatus; kickoffUtc: number; earliestKickoff?: number }): boolean {
  if (match.status) {
    const category = getFixtureStatusCategory(match);
    return category !== "scheduled" && category !== "live";
  }
  return getMatchState(match) === "ended";
}

/** A match that was cancelled and will not be played (status.short === "CANC"). */
export function isMatchCancelled(match: { status?: MatchFixtureStatus }): boolean {
  return getFixtureStatusCategory(match) === "cancelled";
}

/** YYYY-MM-DD for a given Date, optionally in a specific timezone. */
export function toDateParam(d: Date, timezone?: string): string {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };
  if (timezone && timezone !== "auto" && timezone !== "Local") {
    options.timeZone = timezone;
  }
  const parts = getDateTimeFormat("en-US", options).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function formatCountdownClock(msRemaining: number): string {
  if (msRemaining <= 0) return "00:00:00";
  const h = Math.floor(msRemaining / 3_600_000);
  const m = Math.floor((msRemaining % 3_600_000) / 60_000);
  const s = Math.floor((msRemaining % 60_000) / 1_000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatCountdownVerbose(msRemaining: number): string | null {
  if (!Number.isFinite(msRemaining) || msRemaining <= 0) return null;
  const h = Math.floor(msRemaining / 3_600_000);
  const m = Math.floor((msRemaining % 3_600_000) / 60_000);
  const s = Math.floor((msRemaining % 60_000) / 1_000);
  if (h >= 24) {
    return `${Math.floor(h / 24)}d ${h % 24}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }
  if (h > 0) {
    return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }
  return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

/** Countdown until betting closes (T-60), from earliestKickoff. */
export function getBettingCloseCountdown(earliestKickoff: number): string | null {
  return formatCountdownVerbose(getMsUntilBettingClose(earliestKickoff));
}

/** True during T-120 warning window (within 2 min of kickoff, before T-60 lockdown). */
export function isUrgent(earliestKickoff: number): boolean {
  return isBettingWarning(earliestKickoff);
}

export function getCountdown(earliestKickoff: number): string | null {
  return getBettingCloseCountdown(earliestKickoff);
}

export function getCountdownWithTimezone(earliestKickoff: number, _timezone: string): string | null {
  return getBettingCloseCountdown(earliestKickoff);
}

/**
 * Transfer-card timestamp: one rule for both statuses.
 *
 * Under 24h old reads as relative age, anything older reads as a date. Nothing keys off
 * `status` — in practice a confirmed card carries the deal date and lands on the date
 * branch, while a rumor carries the newest article's publish time and lands on the
 * relative branch, but the age is what decides.
 *
 * The date branch is rendered in UTC, and deliberately so: a confirmed `timestamp` is a
 * calendar deal date served as midnight UTC, so formatting it in a timezone behind UTC
 * would report the transfer as having happened the previous day. `en-US` is pinned for
 * the same reason the design pins it — the card reads "Aug 28", not "28 Aug".
 *
 * Returns "" when there is no usable timestamp (a rumor's `lastReportedAt` can be
 * absent), and the caller hides the slot rather than filling it.
 */
export function formatTransferTimestamp(
  timestamp: string | number | null | undefined,
  now: number = Date.now(),
): string {
  if (timestamp === null || timestamp === undefined) return "";
  const date = parseUtcTimestamp(timestamp);
  if (!date) return "";

  // Clamped at zero: an article timestamped a few seconds ahead of us is clock skew,
  // not news from the future, and must never render as "-1m ago".
  const ageMs = Math.max(0, now - date.getTime());
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return getDateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}
