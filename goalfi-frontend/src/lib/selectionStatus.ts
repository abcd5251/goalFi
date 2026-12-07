import { encodeBetMarket, encodeExplicitPick } from "@/lib/betMarketEncoding";
import { resolveBetMarketContext } from "@/lib/betMarketContext";
import {
  postSelectionStatuses,
  type SelectionStatusInput,
  type SelectionStatusResult,
} from "@/lib/api";
import { isEndpointUnavailable } from "@/lib/apiHttpError";
import type { Match, ParlayLeg } from "@/types/domain";

export const MARKET_SUSPENDED_TEXT = "This market is suspended";
export const BETTING_CLOSED_TEXT = "Betting on this match has closed";

/**
 * The four `/sign-bet` fields for one pick, encoded exactly as the bet will be signed.
 * Null when the pick cannot be encoded unambiguously (the bet flow refuses those itself)
 * or is a market the status endpoint does not cover.
 */
export function selectionStatusInput(
  pick: { matchId: string; matchLabel: string; selection: string; explicitPick?: ParlayLeg["explicitPick"] },
  matches: Match[],
): SelectionStatusInput | null {
  const id = String(pick.matchId ?? "").trim();
  if (!/^\d+$/.test(id)) return null;
  const encoding =
    (pick.explicitPick && encodeExplicitPick(pick.explicitPick)) ||
    encodeBetMarket(pick.selection, resolveBetMarketContext(id, pick.matchLabel, matches));
  if (encoding.ambiguous || encoding.marketTypeKey === "CUSTOM") return null;
  const line = encoding.marketTypeKey === "MATCH_ODDS_1X2" ? 0 : Number.parseFloat(encoding.line);
  if (!Number.isFinite(line)) return null;
  return {
    matchId: Number.isSafeInteger(Number(id)) ? Number(id) : id,
    marketType: encoding.marketTypeKey,
    selectionIndex: encoding.selectionIndex,
    lineValue: line,
  };
}

export function selectionStatusKey(input: SelectionStatusInput | null): string {
  return input ? `${input.matchId}:${input.marketType}:${input.selectionIndex}:${input.lineValue}` : "-";
}

// The endpoint ships with backend PR feat/market-status-qa-56. Until then it 404s; stop
// asking for a while rather than every poll, and check again later in case it was deployed.
const MISSING_BACKOFF_MS = 5 * 60_000;
let missingUntil = 0;

export function selectionStatusEndpointMissing(now = Date.now()): boolean {
  return now < missingUntil;
}

/** Test hook. */
export function resetSelectionStatusEndpoint() {
  missingUntil = 0;
}

/**
 * Status per input, in input order (`undefined` for an input that could not be encoded).
 * Null when there is no answer to act on: endpoint absent, request failed, nothing to ask.
 * A failure is never read as "suspended" — the /sign-bet errors still guard the bet.
 */
export async function fetchSelectionStatuses(
  inputs: readonly (SelectionStatusInput | null)[],
): Promise<(SelectionStatusResult | undefined)[] | null> {
  const asked = inputs.filter((input): input is SelectionStatusInput => input !== null).slice(0, 20);
  if (asked.length === 0 || selectionStatusEndpointMissing()) return null;
  try {
    const results = await postSelectionStatuses(asked);
    let next = 0;
    return inputs.map((input) => (input === null || next >= results.length ? undefined : results[next++]));
  } catch (error) {
    if (isEndpointUnavailable(error)) missingUntil = Date.now() + MISSING_BACKOFF_MS;
    return null;
  }
}
