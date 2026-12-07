import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parlayErrorMessage } from "@/lib/parlayErrors";
import { assertBettingSession, BettingSessionError } from "@/lib/bettingSession";
import { buildParlayQuoteRequest } from "@/lib/parlayQuoteRequest";
import {
  RiskEngineHttpError,
  parlayErrorCode,
  postParlayQuote,
  quoteFromOddsChanged,
  type ParlayErrorCode,
  type ParlayQuote,
} from "@/services/riskEngine";
import type { Match, ParlayLeg } from "@/types/domain";

export type LegChange = "up" | "down";

export type ParlayQuoteState =
  /** No stake or no legs yet: nothing to ask. */
  | { status: "idle" }
  /** First answer pending; nothing to show yet. */
  | { status: "loading" }
  | {
      status: "ready";
      quote: ParlayQuote;
      /** Legs whose price moved since the quote the player was looking at, by match id. */
      legChanges: Record<string, LegChange>;
      /**
       * The price fell beyond the tolerance. The player has not agreed to it: the figures
       * above are still the old ones, and betting waits for `acceptPending`.
       */
      pendingQuote: ParlayQuote | null;
    }
  /** The engine refused the cart with a V3.2 error; `message` is for the player. */
  | { status: "error"; message: string; code?: ParlayErrorCode }
  /** No quote endpoint on this engine (404): the caller falls back to its own figures. */
  | { status: "unavailable" }
  /** The request failed (network, 5xx). It is retried on the next refresh. */
  | { status: "failed" };

const DEBOUNCE_MS = 350;
/** A recent `/auth/me` answer is reused across quote polls; /sign-bet always asks afresh. */
const QUOTE_SESSION_MAX_AGE_MS = 30_000;

const scaled = (odds: number) => Math.round(odds * 1000);

function diffLegs(previous: ParlayQuote | null, next: ParlayQuote): Record<string, LegChange> {
  if (!previous) return {};
  const before = new Map(previous.legs.map((leg) => [String(leg.matchId), scaled(leg.odds)]));
  const changes: Record<string, LegChange> = {};
  for (const leg of next.legs) {
    const old = before.get(String(leg.matchId));
    const now = scaled(leg.odds);
    if (old !== undefined && now !== old) changes[String(leg.matchId)] = now > old ? "up" : "down";
  }
  return changes;
}

/**
 * The server quote for a parlay cart (V3.2 §2): odds, payout, cap and max effective stake
 * all come from the engine and are never recomputed here. It asks again whenever the cart
 * or stake changes, and every `refreshSeconds` so a quote does not outlive its TTL.
 *
 * Each ask carries the odds the player last saw (`quotedCombinedOdds`). A price rise is
 * taken silently; a fall beyond the engine's tolerance answers ODDS_CHANGED and waits in
 * `pendingQuote` until the player accepts it.
 */
export function useParlayQuote({
  legs,
  stakeBaseUnits,
  matches,
  enabled,
  refreshSeconds,
  ttlSeconds,
}: {
  legs: readonly ParlayLeg[];
  stakeBaseUnits: bigint;
  matches: Match[];
  enabled: boolean;
  refreshSeconds: number;
  /**
   * How long a quote is good for (`quoteTtlSeconds`, #31), counted from when its response
   * arrived — never from `expiresAt` against the device clock. At 0 the quote is `expired`
   * (Confirm must be disabled) and a new one is requested at once.
   */
  ttlSeconds?: number;
}): ParlayQuoteState & { acceptPending: () => void; expired: boolean; retry: () => void } {
  const [state, setState] = useState<ParlayQuoteState>({ status: "idle" });
  const [tick, setTick] = useState(0);
  // performance.now() when the quote on screen arrived; null while there is none.
  const [receivedAt, setReceivedAt] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  // The quote the player is looking at: the baseline for arrows and `quotedCombinedOdds`.
  const shownRef = useRef<ParlayQuote | null>(null);
  const matchesRef = useRef(matches);
  matchesRef.current = matches;
  const legsRef = useRef(legs);
  legsRef.current = legs;

  const legsKey = useMemo(() => legs.map((leg) => `${leg.matchId}:${leg.selection}`).join("|"), [legs]);

  // A different cart is a different question: start the baseline over.
  useEffect(() => {
    shownRef.current = null;
  }, [legsKey]);

  // The quote's own countdown, from its arrival. Normally the refresh below replaces it first;
  // this is what catches a refresh that failed or is slow.
  useEffect(() => {
    if (!enabled || receivedAt === null || !ttlSeconds || ttlSeconds <= 0) return;
    const leftMs = receivedAt + ttlSeconds * 1000 - performance.now();
    const expire = () => {
      setExpired(true);
      setTick((n) => n + 1);
    };
    if (leftMs <= 0) {
      expire();
      return;
    }
    const id = window.setTimeout(expire, leftMs);
    return () => window.clearTimeout(id);
  }, [enabled, receivedAt, ttlSeconds]);

  // Keep a quote from outliving its TTL.
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setTick((n) => n + 1), Math.max(5, refreshSeconds) * 1000);
    return () => window.clearInterval(id);
  }, [enabled, refreshSeconds]);

  useEffect(() => {
    if (!enabled || legsRef.current.length === 0 || stakeBaseUnits <= 0n) {
      setState({ status: "idle" });
      return;
    }

    const built = buildParlayQuoteRequest(
      legsRef.current,
      stakeBaseUnits,
      matchesRef.current,
      shownRef.current?.combinedOddsScaled,
    );
    if (!built.ok) {
      setState(
        built.reason === "NO_STAKE"
          ? { status: "idle" }
          : {
              status: "error",
              message:
                built.reason === "MARKET_NOT_ALLOWED"
                  ? parlayErrorMessage("MARKET_NOT_ALLOWED")
                  : `Couldn't tell which side "${built.leg?.selection}" is. Remove that leg and pick it again.`,
            },
      );
      return;
    }

    const controller = new AbortController();
    setState((current) => (current.status === "ready" ? current : { status: "loading" }));
    const timer = window.setTimeout(async () => {
      try {
        await assertBettingSession({ maxAgeMs: QUOTE_SESSION_MAX_AGE_MS });
        if (controller.signal.aborted) return;
        const quote = await postParlayQuote(built.request, controller.signal);
        if (controller.signal.aborted) return;
        const legChanges = diffLegs(shownRef.current, quote);
        shownRef.current = quote;
        setReceivedAt(performance.now());
        setExpired(false);
        setState({ status: "ready", quote, legChanges, pendingQuote: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof BettingSessionError) {
          setState({ status: "error", message: error.message });
          return;
        }
        const latest = quoteFromOddsChanged(error);
        if (latest && shownRef.current) {
          const shown = shownRef.current;
          // The engine's latest price is itself a fresh quote: its countdown starts now.
          setReceivedAt(performance.now());
          setExpired(false);
          setState({ status: "ready", quote: shown, legChanges: diffLegs(shown, latest), pendingQuote: latest });
          return;
        }
        const code = parlayErrorCode(error);
        if (code && error instanceof RiskEngineHttpError) {
          setState({ status: "error", message: parlayErrorMessage(code, error.message), code });
        } else if (error instanceof RiskEngineHttpError && error.status === 404) {
          setState({ status: "unavailable" });
        } else {
          setState({ status: "failed" });
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [enabled, legsKey, stakeBaseUnits, tick]);

  const acceptPending = useCallback(() => {
    setState((current) => {
      if (current.status !== "ready" || !current.pendingQuote) return current;
      const accepted = current.pendingQuote;
      const legChanges = diffLegs(current.quote, accepted);
      shownRef.current = accepted;
      return { status: "ready", quote: accepted, legChanges, pendingQuote: null };
    });
  }, []);

  // Ask again now, e.g. after ODDS_STALE ("Odds are updating").
  const retry = useCallback(() => setTick((n) => n + 1), []);

  // A quote that is not on screen cannot be expired.
  const showsQuote = enabled && state.status === "ready";
  return { ...state, acceptPending, expired: showsQuote && expired, retry };
}
