import { useState, useEffect, useCallback, useRef } from "react";
import type { Match } from "@/types/domain";
import { getMatchesData } from "@/lib/api";
import { isMatchEnded, isActuallyLive, isBettingClosed, toDateParam } from "@/lib/timeUtils";
import { resolveEarliestKickoff } from "@/lib/matchTiming";
import { useAppStore } from "@/store/useAppStore";

const FORTY_EIGHT_HOURS_SEC = 48 * 60 * 60;

/**
 * Fetches matches for today and tomorrow, merges & deduplicates them,
 * then returns only those that are:
 *   - pre-match (not ended, not live)
 *   - within the T-48h → T-60s betting window
 *   - sorted by soonest kickoff first
 */
export function useTradeMatches() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const preferredTimezone = useAppStore((s) => s.preferredTimezone);

  // Each request takes a ticket; only the newest one may write state. A slow response from a
  // previous timezone (or from before unmount) must not overwrite what a newer request showed.
  const latestRequestRef = useRef(0);
  useEffect(
    () => () => {
      latestRequestRef.current = -1;
    },
    [],
  );

  const fetch = useCallback(async (isRefresh = false) => {
    const ticket = ++latestRequestRef.current;
    const isCurrent = () => latestRequestRef.current === ticket;
    if (!isRefresh) {
      setLoading(true);
      setError(null);
    }

    const now = new Date();
    const today = toDateParam(now, preferredTimezone);
    const tomorrow = toDateParam(new Date(now.getTime() + 86_400_000), preferredTimezone);

    try {
      const [todayRes, tomorrowRes] = await Promise.all([
        getMatchesData(today),
        getMatchesData(tomorrow),
      ]);

      if (!isCurrent()) return;

      // Merge & deduplicate by id
      const seen = new Set<string>();
      const all: Match[] = [];
      for (const m of [...todayRes.matches, ...tomorrowRes.matches]) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          all.push(m);
        }
      }

      const nowSec = Date.now() / 1000;

      const filtered = all.filter((m) => {
        // No finished matches
        if (isMatchEnded(m)) return false;
        // No live matches
        if (isActuallyLive(m)) return false;
        // Betting must still be open (i.e. not past T-60s lockdown)
        if (isBettingClosed(m)) return false;

        // Must be within 48 hours from now
        const kickoff = resolveEarliestKickoff(m);
        if (!Number.isFinite(kickoff)) return false;
        const msUntilKickoff = kickoff - nowSec;
        if (msUntilKickoff > FORTY_EIGHT_HOURS_SEC) return false;
        // Must be in the future (not past kickoff)
        if (msUntilKickoff <= 0) return false;

        return true;
      });

      // Sort soonest first
      filtered.sort(
        (a, b) =>
          resolveEarliestKickoff(a) - resolveEarliestKickoff(b)
      );

      // Every 30s poll deserialises brand-new match objects. Reusing the previous object
      // for entries whose payload is unchanged keeps prop identity stable, which is what
      // lets the memoised match cards skip re-rendering (~100 cards on a busy slate).
      setMatches((previous) => {
        const previousById = new Map(previous.map((m) => [m.id, m]));
        const merged = filtered.map((match) => {
          const existing = previousById.get(match.id);
          return existing && JSON.stringify(existing) === JSON.stringify(match) ? existing : match;
        });
        const identical = merged.length === previous.length && merged.every((m, i) => m === previous[i]);
        return identical ? previous : merged;
      });
      setError(null);
    } catch (err) {
      console.error("useTradeMatches fetch error:", err);
      // A failed background refresh must not wipe a list the user is looking at: the next
      // poll (or a Retry) recovers, and stale odds are guarded at bet time by the engine.
      if (isRefresh || !isCurrent()) return;
      setError(
        err instanceof Error ? err.message : "Failed to load trade matches"
      );
      setMatches([]);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [preferredTimezone]);

  useEffect(() => {
    void fetch();

    // Re-fetch every 30s to keep the list fresh (skip loading state on refresh)
    const interval = window.setInterval(() => void fetch(true), 30_000);
    return () => window.clearInterval(interval);
  }, [fetch]);

  return { matches, loading, error, refetch: fetch };
}
