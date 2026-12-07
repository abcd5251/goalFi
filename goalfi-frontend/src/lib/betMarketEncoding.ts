/**
 * Market vocabulary accepted by the risk engine's `POST /sign-bet`.
 *
 * The engine matches these keys exactly and 400s on anything else
 * ("Invalid marketType … Expected one of: MATCH_ODDS_1X2, OVER_UNDER, HANDICAP,
 * CUSTOM (or enum 0–3)"). Earlier engine builds instead signed `marketType: 0`
 * for unrecognised keys, which is how Over/Under stakes ended up on-chain as
 * match-result tickets — so the key sent here must stay in this set.
 * Verified against dev.goalfi.io.
 */
export const KNOWN_SIGN_BET_MARKET_TYPES = [
  "MATCH_ODDS_1X2",
  "OVER_UNDER",
  "HANDICAP",
  "CUSTOM",
] as const;

export type KnownSignBetMarketType = (typeof KNOWN_SIGN_BET_MARKET_TYPES)[number];

/** Vault `MarketType` enum values, as returned in the signed sign-bet message. */
const CONTRACT_MARKET_TYPE_BY_KEY: Record<KnownSignBetMarketType, number> = {
  MATCH_ODDS_1X2: 0,
  OVER_UNDER: 1,
  HANDICAP: 2,
  CUSTOM: 3,
};

export interface BetMarketEncoding {
  /** Vault `MarketType` enum value — on-chain fallback only; the signed message wins. */
  marketType: number;
  /** Key sent to `/sign-bet`. */
  marketTypeKey: KnownSignBetMarketType;
  selectionIndex: number;
  /**
   * Signed human line sent to `/sign-bet` (e.g. "3.5", "-1.5"); the engine scales it by
   * 1000 and signs it as `int256`. Negative handicaps stay negative. For HANDICAP it is
   * always HOME-referenced, whichever side was picked.
   */
  line: string;
  /** Contract-scaled line (human × 1000), signed — on-chain fallback only. */
  lineValue: bigint;
  /**
   * True when the selection text could not be attributed to a side, so
   * `selectionIndex` is a guess. Callers must refuse to place such a bet rather
   * than stake it on the default (home) selection.
   */
  ambiguous: boolean;
}

/** Team names of the match being bet on, used to resolve team-named selections. */
export interface BetMarketContext {
  homeTeam?: string;
  awayTeam?: string;
}

/** The engine scales the line it receives by 1000 before signing it. */
const LINE_SCALE = 1000n;

/**
 * The line a selection names, sign intact: "Over 3.5" → "3.5", "AH Lask Linz -1.5" → "-1.5".
 *
 * The sign is load-bearing. `placeBet.lineValue` and the `BetPlaced` event are `int256`
 * on-chain, and /sign-bet signs the value it is handed, so stripping the minus would
 * settle a -1.5 handicap as +1.5 — a different bet from the one on the confirmation
 * screen. It used to be stripped because the parameter was `uint256`; it no longer is.
 *
 * The line is read from the END of the label, not the first number in it, so a digit in
 * a club name ("AH Schalke 04 -1.5") cannot be mistaken for the line.
 */
function parseLine(selection: string): string {
  const trailing = selection.match(/[+-]?\d+(?:\.\d+)?\s*$/);
  const match = trailing ?? selection.match(/[+-]?\d+(?:\.\d+)?/);
  if (!match) return "0";

  const parsed = Number.parseFloat(match[0]);
  if (!Number.isFinite(parsed)) return "0";

  return String(parsed);
}

/** "3.5" → "-3.5", "-1.5" → "1.5"; zero stays "0" (never "-0"). */
function negateLine(line: string): string {
  const parsed = Number.parseFloat(line);
  if (!Number.isFinite(parsed) || parsed === 0) return "0";
  return String(-parsed);
}

function toContractLine(line: string): bigint {
  const parsed = Number.parseFloat(line);
  if (!Number.isFinite(parsed)) return 0n;
  return BigInt(Math.round(parsed * Number(LINE_SCALE)));
}

function normalizeMarketTypeString(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/g, "_");
}

export function isKnownSignBetMarketType(value: unknown): value is KnownSignBetMarketType {
  if (typeof value !== "string") return false;
  return (KNOWN_SIGN_BET_MARKET_TYPES as readonly string[]).includes(normalizeMarketTypeString(value));
}

export function marketTypeToContractValue(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "bigint") return Number(value);

  if (typeof value === "string") {
    const normalized = normalizeMarketTypeString(value);
    if ((KNOWN_SIGN_BET_MARKET_TYPES as readonly string[]).includes(normalized)) {
      return CONTRACT_MARKET_TYPE_BY_KEY[normalized as KnownSignBetMarketType];
    }

    if (/^-?\d+$/.test(normalized)) {
      const parsed = Number(normalized);
      if (Number.isFinite(parsed)) return Math.trunc(parsed);
    }
  }

  return fallback;
}

function encoding(
  marketTypeKey: KnownSignBetMarketType,
  selectionIndex: number,
  line: string,
  ambiguous = false,
): BetMarketEncoding {
  return {
    marketType: CONTRACT_MARKET_TYPE_BY_KEY[marketTypeKey],
    marketTypeKey,
    selectionIndex,
    line,
    lineValue: toContractLine(line),
    ambiguous,
  };
}

function normalizeTeamName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Which side a team-named selection ("FK Crvena Zvezda Win", "AH Sparta Praha -1.5")
 * refers to: "home", "away", or null when the label matches neither team — or both,
 * which happens when one club name contains the other.
 */
function resolveTeamSide(normalized: string, context?: BetMarketContext): "home" | "away" | null {
  const home = context?.homeTeam ? normalizeTeamName(context.homeTeam) : "";
  const away = context?.awayTeam ? normalizeTeamName(context.awayTeam) : "";

  const homeHit = !!home && normalized.includes(home);
  const awayHit = !!away && normalized.includes(away);

  if (homeHit && awayHit) {
    // One name contains the other (e.g. "Milan" inside "AC Milan") — the label
    // starts with the team that was picked, so prefer that reading.
    if (normalized.startsWith(home) && !normalized.startsWith(away)) return "home";
    if (normalized.startsWith(away) && !normalized.startsWith(home)) return "away";
    return away.length > home.length ? "away" : "home";
  }

  if (homeHit) return "home";
  if (awayHit) return "away";
  return null;
}

export function encodeBetMarket(selection: string, context?: BetMarketContext): BetMarketEncoding {
  const normalized = selection.trim().toLowerCase();

  if (normalized.startsWith("over ")) {
    return encoding("OVER_UNDER", 0, parseLine(selection));
  }

  if (normalized.startsWith("under ")) {
    return encoding("OVER_UNDER", 1, parseLine(selection));
  }

  if (normalized.startsWith("ah ") || /(?:^|\s)[+-]?\d+(?:\.\d+)?$/.test(normalized)) {
    // Prefer the team name; fall back to the line sign, since handicap lines are
    // quoted home-relative and only the away side is offered a positive line.
    const side = resolveTeamSide(normalized, context);
    const signed = normalized.match(/[+-]?\d+(?:\.\d+)?\s*$/);
    const selectionIndex = side
      ? (side === "away" ? 1 : 0)
      : signed && Number.parseFloat(signed[0]) > 0 ? 1 : 0;
    // The label names the line from the picked team's side ("Stuttgart +3.5"), but the engine
    // keys handicap rows by the HOME-referenced line, the same for both selections — only the
    // side differs. So an away pick signs the negation of what its label shows.
    const labelLine = parseLine(selection);
    return encoding("HANDICAP", selectionIndex, selectionIndex === 1 ? negateLine(labelLine) : labelLine);
  }

  if (normalized.includes("draw")) {
    return encoding("MATCH_ODDS_1X2", 1, "0");
  }

  if (normalized.includes("away")) {
    return encoding("MATCH_ODDS_1X2", 2, "0");
  }

  if (normalized.includes("home")) {
    return encoding("MATCH_ODDS_1X2", 0, "0");
  }

  // Team-named 1X2 pick ("FK Crvena Zvezda Win") — resolvable only against the match.
  const side = resolveTeamSide(normalized, context);
  if (side) {
    return encoding("MATCH_ODDS_1X2", side === "away" ? 2 : 0, "0");
  }

  return encoding("MATCH_ODDS_1X2", 0, "0", true);
}

/** One leg of a parlay cart: the selection text plus the match it was picked on. */
export interface ParlayLegMarketInput {
  selection: string;
  context?: BetMarketContext;
  /** The market the server itself named for this leg; wins over reading `selection`. */
  explicit?: ExplicitPick;
}

/** A pick as `/parlay/smart` serves it: `market` "1x2" | "ou" | "handicap", `selection` a side. */
export interface ExplicitPick {
  market: string;
  selection: string;
  line: string | null;
}

const EXPLICIT_SELECTIONS: Record<string, { key: KnownSignBetMarketType; sides: readonly string[] }> = {
  "1x2": { key: "MATCH_ODDS_1X2", sides: ["home", "draw", "away"] },
  ou: { key: "OVER_UNDER", sides: ["over", "under"] },
  handicap: { key: "HANDICAP", sides: ["home", "away"] },
};

/**
 * Encode a server-named pick without reading any text. Null when the market or side is
 * not one we know, so the caller falls back to the label instead of guessing.
 */
export function encodeExplicitPick(pick: ExplicitPick): BetMarketEncoding | null {
  const market = EXPLICIT_SELECTIONS[pick.market.trim().toLowerCase()];
  const selectionIndex = market?.sides.indexOf(pick.selection.trim().toLowerCase()) ?? -1;
  if (!market || selectionIndex < 0) return null;

  const line = market.key === "MATCH_ODDS_1X2" ? "0" : pick.line;
  if (line === null || !Number.isFinite(Number.parseFloat(line))) return null;
  const parsedLine = String(Number.parseFloat(line));
  // The server quotes a handicap line from the picked side's perspective (it flips it for
  // away), but lineValue is HOME-referenced for either side — so undo the flip.
  const isAwayHandicap = market.key === "HANDICAP" && selectionIndex === 1;
  return encoding(market.key, selectionIndex, isAwayHandicap ? negateLine(parsedLine) : parsedLine);
}

export interface ParlayMarketEncoding extends BetMarketEncoding {
  /**
   * Indexes of the legs whose own market is NOT the one this ticket carries — i.e. the
   * legs the on-chain record silently misdescribes. Empty when every leg agrees.
   */
  divergentLegIndexes: number[];
  /**
   * Each leg's own encoding, in cart order — what `/sign-bet` records as `legs[]` and what
   * ADR-006 settles every leg from. The ticket-level fields above stay leg 1's.
   */
  legEncodings: BetMarketEncoding[];
  /**
   * Legs whose side could not be read off the selection text. Any entry here must stop
   * the bet: the signer would record (and settlement would decide) a guessed side.
   */
  ambiguousLegIndexes: number[];
}

/**
 * The single market a parlay ticket is placed with — which is leg 1's, because
 * `placeBet` takes one `marketType`/`selectionIndex`/`lineValue` for the whole ticket
 * and not per-leg arrays. Every other leg's market is therefore dropped: a ticket of
 * "Over 2.5" + "Barcelona Win" + "Under 1.5" is recorded on-chain as three legs of
 * Over 2.5.
 *
 * The on-chain record cannot be fixed from here — the parameter does not exist — so
 * `divergentLegIndexes` names the legs it gets wrong. Two legs agree only when their
 * market type, their side AND their line all match: the ticket carries one `lineValue`,
 * so Over 2.5 and Over 3.5 are as divergent as 1X2 and O/U.
 *
 * What settles is not the chain's copy: since risk-engine #81 the signer records each
 * leg's own pick (`legEncodings`, sent as `legs[]`), and ADR-006 decides every leg from
 * that record. When the vault grows per-leg arrays, `divergentLegIndexes` goes away.
 */
export function encodeParlayMarket(legs: ParlayLegMarketInput[]): ParlayMarketEncoding {
  // An empty cart encodes as an ambiguous 1X2 pick, which the caller already refuses to
  // stake — the same outcome as before, and a message rather than a crash.
  const encodeLeg = (leg: ParlayLegMarketInput) =>
    (leg.explicit && encodeExplicitPick(leg.explicit)) || encodeBetMarket(leg.selection, leg.context);
  const legEncodings = legs.map(encodeLeg);
  const ticket = legs.length > 0 ? legEncodings[0] : encodeBetMarket("", undefined);

  const divergentLegIndexes = legEncodings.reduce<number[]>((divergent, legEncoding, index) => {
    if (index === 0) return divergent;

    const matches =
      legEncoding.marketTypeKey === ticket.marketTypeKey &&
      legEncoding.selectionIndex === ticket.selectionIndex &&
      legEncoding.lineValue === ticket.lineValue;

    if (!matches) divergent.push(index);
    return divergent;
  }, []);

  const ambiguousLegIndexes = legEncodings.reduce<number[]>(
    (ambiguous, legEncoding, index) => (legEncoding.ambiguous ? [...ambiguous, index] : ambiguous),
    [],
  );

  return { ...ticket, divergentLegIndexes, legEncodings, ambiguousLegIndexes };
}
