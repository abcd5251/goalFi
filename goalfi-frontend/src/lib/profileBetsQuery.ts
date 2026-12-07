import type { QueryClient } from "@tanstack/react-query";
import { getProfileBets } from "@/services/riskEngine";
import { normalizeRiskEngineBets } from "@/lib/profileBets";

/** Shared by every surface that reads bets, so they cost one request between them. */
export const PROFILE_BETS_QUERY_KEY = "profileBets";

export const profileBetsQueryKey = (address: string | undefined) => [PROFILE_BETS_QUERY_KEY, address] as const;

export type NormalizedProfileBets = ReturnType<typeof normalizeRiskEngineBets>;

export const fetchProfileBets = async (address: `0x${string}`): Promise<NormalizedProfileBets> =>
  normalizeRiskEngineBets(await getProfileBets(address));

/** True once `/profile/bets` lists the ticket, active or already settled. */
export function hasTicket(data: NormalizedProfileBets | undefined, ticketId: string | number): boolean {
  if (!data) return false;
  const id = String(ticketId);
  return [data.active.singles, data.active.parlays, data.finished.singles, data.finished.parlays].some((list) =>
    list.some((bet) => bet.ticketId === id),
  );
}

const POLL_INTERVAL_MS = 2_000;
// The backend indexes a mined bet in about 5s (2-11s observed); this covers the tail with room.
const POLL_TIMEOUT_MS = 30_000;
// With no ticket id to look for there is nothing to detect, so only a short burst is worth it.
const BLIND_POLLS = 5;

/**
 * Re-reads `/profile/bets` every couple of seconds until the placed ticket appears.
 *
 * A bet is mined before it is indexed, so a single refetch on the receipt reads the list too
 * early and the next scheduled one is 30s away. Each read goes through the shared query, so
 * every surface showing bets updates together. Returns a cancel function.
 */
export function pollUntilBetIndexed({
  queryClient,
  address,
  ticketId,
  onIndexed,
  timeoutMs = POLL_TIMEOUT_MS,
}: {
  queryClient: QueryClient;
  address: `0x${string}`;
  ticketId?: string | number | null;
  onIndexed?: () => void;
  timeoutMs?: number;
}): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  let polls = 0;

  const tick = async () => {
    if (cancelled) return;
    polls += 1;
    try {
      const data = await queryClient.fetchQuery({
        queryKey: profileBetsQueryKey(address),
        queryFn: () => fetchProfileBets(address),
        staleTime: 0,
      });
      if (cancelled) return;
      if (ticketId != null && hasTicket(data, ticketId)) {
        onIndexed?.();
        return;
      }
    } catch {
      // A failed read is just a missed tick; the next one tries again.
    }
    const outOfTime = Date.now() - startedAt >= timeoutMs;
    if (cancelled || outOfTime || (ticketId == null && polls >= BLIND_POLLS)) return;
    timer = setTimeout(tick, POLL_INTERVAL_MS);
  };

  timer = setTimeout(tick, POLL_INTERVAL_MS);
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}
