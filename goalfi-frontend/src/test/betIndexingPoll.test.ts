import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { hasTicket, pollUntilBetIndexed, profileBetsQueryKey } from "@/lib/profileBetsQuery";

/**
 * A bet is mined seconds before the backend indexes it into `/profile/bets` (about 5s, 2-11s
 * observed). Refetching once on the receipt read the list too early and the next refetch was
 * 30s away, so a fresh bet took 15s+ to show. The placed ticket is now polled for until it
 * actually appears.
 */

const getProfileBets = vi.fn();
vi.mock("@/services/riskEngine", () => ({
  getProfileBets: (...args: unknown[]) => getProfileBets(...args),
}));

const WALLET = "0x1111111111111111111111111111111111111111" as const;

const response = (...ids: string[]) => ({
  active: {
    singles: ids.map((ticketId) => ({ ticketId, matchId: "1", status: "pending", amount: 1000000, odds: 2000 })),
    parlays: [],
  },
  finished: { singles: [], parlays: [] },
});

beforeEach(() => {
  vi.useFakeTimers();
  getProfileBets.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("hasTicket", () => {
  it("finds a ticket among active and finished singles and parlays, by string id", () => {
    const data = {
      active: { singles: [{ ticketId: "7" }], parlays: [{ ticketId: "8" }] },
      finished: { singles: [{ ticketId: "9" }], parlays: [] },
    } as never;
    expect(hasTicket(data, "7")).toBe(true);
    expect(hasTicket(data, 8)).toBe(true);
    expect(hasTicket(data, "9")).toBe(true);
    expect(hasTicket(data, "10")).toBe(false);
    expect(hasTicket(undefined, "7")).toBe(false);
  });
});

describe("pollUntilBetIndexed", () => {
  it("keeps re-reading until the ticket shows up, writes it into the shared cache, then stops", async () => {
    getProfileBets
      .mockResolvedValueOnce(response("1"))
      .mockResolvedValueOnce(response("1"))
      .mockResolvedValue(response("1", "42"));
    const queryClient = new QueryClient();
    const onIndexed = vi.fn();

    pollUntilBetIndexed({ queryClient, address: WALLET, ticketId: "42", onIndexed });

    await vi.advanceTimersByTimeAsync(2_000);
    expect(onIndexed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onIndexed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onIndexed).toHaveBeenCalledTimes(1);
    expect(getProfileBets).toHaveBeenCalledTimes(3);

    const cached = queryClient.getQueryData(profileBetsQueryKey(WALLET)) as {
      active: { singles: { ticketId: string }[] };
    };
    expect(cached.active.singles.map((b) => b.ticketId)).toContain("42");

    await vi.advanceTimersByTimeAsync(30_000);
    expect(getProfileBets).toHaveBeenCalledTimes(3);
  });

  it("gives up after the timeout instead of polling forever", async () => {
    getProfileBets.mockResolvedValue(response("1"));
    const onIndexed = vi.fn();
    pollUntilBetIndexed({
      queryClient: new QueryClient(),
      address: WALLET,
      ticketId: "42",
      onIndexed,
      timeoutMs: 10_000,
    });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(onIndexed).not.toHaveBeenCalled();
    expect(getProfileBets.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("survives a failed request and keeps polling", async () => {
    getProfileBets.mockRejectedValueOnce(new Error("503")).mockResolvedValue(response("42"));
    const onIndexed = vi.fn();
    pollUntilBetIndexed({ queryClient: new QueryClient(), address: WALLET, ticketId: "42", onIndexed });

    await vi.advanceTimersByTimeAsync(4_000);
    expect(onIndexed).toHaveBeenCalledTimes(1);
  });

  it("can be cancelled", async () => {
    getProfileBets.mockResolvedValue(response("1"));
    const cancel = pollUntilBetIndexed({ queryClient: new QueryClient(), address: WALLET, ticketId: "42" });
    cancel();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getProfileBets).not.toHaveBeenCalled();
  });
});
