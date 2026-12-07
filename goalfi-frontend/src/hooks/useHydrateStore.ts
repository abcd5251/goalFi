import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/store/useAppStore";
import { getMatchesData } from "@/lib/api";

/**
 * Runs on mount to populate the global matches slice from the API.
 *
 * It also used to seed the parlay cart from `GET /trade/parlay/default-legs`. That route was
 * never built — matches-api only ever exposed `parlay/smart` — so the call 404'd on every
 * mount, logged through `.catch(console.error)`, and seeded nothing. Found by walking the
 * deployed app: it was the loudest thing in the console, once per route change, forever.
 *
 * The parlay cart is built by the user adding legs, so nothing was lost with it.
 */
export function useHydrateStore() {
  const {
    matchesDate,
    matchesFilter,
    matchesReloadNonce,
    isAuthenticated,
    setMatches,
    setMatchesLoading,
    setMatchesError,
  } = useAppStore(
    useShallow((s) => ({
      matchesDate: s.matchesDate,
      matchesFilter: s.matchesFilter,
      matchesReloadNonce: s.matchesReloadNonce,
      isAuthenticated: s.isAuthenticated,
      setMatches: s.setMatches,
      setMatchesLoading: s.setMatchesLoading,
      setMatchesError: s.setMatchesError,
    })),
  );

  useEffect(() => {
    let cancelled = false;

    const loadMatches = async (showLoadingState: boolean) => {
      if (showLoadingState) setMatchesLoading(true);
      setMatchesError(null);

      // Favorites requires auth — skip API call and show empty state
      if (matchesFilter === "favorites" && !isAuthenticated) {
        setMatches([]);
        if (showLoadingState) setMatchesLoading(false);
        return;
      }

      try {
        const { matches } = await getMatchesData(matchesDate, {
          isLive: matchesFilter === "live" || undefined,
          isFavorited: matchesFilter === "favorites" || undefined,
          isHot: matchesFilter === "hot" || undefined,
        });
        if (!cancelled) {
          setMatches(matches);
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          // A failed background poll must not blank a list the user is reading: only a failure
          // with nothing on screen (first load, or a poll after a failed first load) is an error.
          if (showLoadingState || useAppStore.getState().matches.length === 0) {
            const message = error instanceof Error ? error.message : "Unknown matches API error";
            setMatchesError(message);
          }
          if (showLoadingState) setMatches([]);
        }
      } finally {
        if (!cancelled && showLoadingState) setMatchesLoading(false);
      }
    };

    void loadMatches(true);

    const interval = window.setInterval(() => {
      void loadMatches(false);
    }, 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
    // `matchesReloadNonce` changes when the user hits Retry on the error state, which
    // re-runs this effect immediately instead of waiting out the 30s poll.
  }, [matchesDate, matchesFilter, matchesReloadNonce, isAuthenticated, setMatches, setMatchesLoading, setMatchesError]);
}
