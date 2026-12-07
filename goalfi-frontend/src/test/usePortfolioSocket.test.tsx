import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { BetTicket } from "@/services/riskEngine";

/**
 * Despite its name, `usePortfolioSocket` is not a WebSocket: it polls the risk engine's
 * `/profile/bets` every 15s and derives the Wallet tab's open-bets and P/L tiles from the
 * tickets, alongside the on-chain USDC balance read. These tests drive that poll with fake
 * timers and a controllable bets request.
 */

const WALLET_A = "0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as const;
const WALLET_B = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as const;

let address: `0x${string}` | undefined = WALLET_A;
let rawBalance: bigint | undefined;
const refetch = vi.fn();
const getUserBets = vi.fn<(wallet: string) => Promise<BetTicket[]>>();

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address }),
}));
vi.mock("@/hooks/useVaultReads", () => ({
  useUsdcBalance: () => ({ data: rawBalance, refetch }),
}));
vi.mock("@/services/riskEngine", () => ({
  getUserBets: (wallet: string) => getUserBets(wallet),
}));

const { usePortfolioSocket } = await import("@/hooks/usePortfolioSocket");
const { useAppStore } = await import("@/store/useAppStore");

const ticket = (status: string, amount: BetTicket["amount"], odds: BetTicket["odds"] = 2000): BetTicket => ({
  ticketId: 1,
  user: WALLET_A,
  matchIds: [1],
  amount,
  odds,
  status,
  createdAt: 0,
  isParlay: false,
});

const portfolio = () => {
  const { usdcBalance, openBetsValue, markToMarketPnl, usdcBalanceLoaded } = useAppStore.getState();
  return { usdcBalance, openBetsValue, markToMarketPnl, usdcBalanceLoaded };
};

/** Lets pending promise callbacks (the awaited bets request) run inside act. */
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

beforeEach(() => {
  vi.useFakeTimers();
  address = WALLET_A;
  rawBalance = undefined;
  refetch.mockReset();
  getUserBets.mockReset();
  getUserBets.mockResolvedValue([]);
  useAppStore.setState({
    usdcBalance: 0,
    usdcBalanceLoaded: false,
    openBetsValue: 0,
    markToMarketPnl: 0,
    portfolioRefreshNonce: 0,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("usePortfolioSocket — derived figures", () => {
  it("fetches the effective wallet's bets on mount and refreshes the balance", async () => {
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);
    expect(getUserBets).toHaveBeenCalledWith(WALLET_A);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("sums open stakes and nets won payouts against lost stakes", async () => {
    rawBalance = 250_500_000n;
    getUserBets.mockResolvedValue([
      ticket("pending", "10000000"), // 10 open
      ticket("ACTIVE", 5_000_000), // 5 open, status is case-insensitive
      ticket("won", 4_000_000n, 2500), // pays 10
      ticket("Finished", "2000000", "1500"), // pays 3
      ticket("lost", "6000000"), // −6
      ticket("refunded", "99000000"), // ignored
      ticket("cancelled", "77000000"), // unknown status ignored
    ]);
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio()).toEqual({
      usdcBalance: 250.5,
      openBetsValue: 15,
      markToMarketPnl: 7, // 10 + 3 − 6
      usdcBalanceLoaded: true,
    });
  });

  it("reports a negative P/L when losses exceed winnings", async () => {
    rawBalance = 0n;
    getUserBets.mockResolvedValue([ticket("lost", "5000000"), ticket("won", "1000000", 1500)]);
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio().markToMarketPnl).toBe(-3.5);
    expect(portfolio().usdcBalance).toBe(0);
    expect(portfolio().usdcBalanceLoaded).toBe(true);
  });

  it("truncates payouts the way the contract does and rounds tiles to cents", async () => {
    rawBalance = 0n;
    // 1.234567 USDC at 1.999 → 2.467899433 → contract truncates to 2.467899 base units.
    getUserBets.mockResolvedValue([ticket("won", "1234567", 1999), ticket("pending", "1235")]);
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio().markToMarketPnl).toBe(2.47);
    expect(portfolio().openBetsValue).toBe(0); // 0.001235 USDC rounds to 0.00
  });

  it("treats malformed or non-integer ticket amounts as 0 or truncated, never NaN", async () => {
    rawBalance = 0n;
    getUserBets.mockResolvedValue([
      ticket("pending", "not-a-number"),
      ticket("pending", "Infinity"),
      ticket("pending", "1500000.9"),
      ticket("won", "1000000", "garbage"), // odds unreadable → pays 0
      ticket(undefined as unknown as string, "3000000"), // status missing
    ]);
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio().openBetsValue).toBe(1.5);
    expect(portfolio().markToMarketPnl).toBe(0);
  });

  it("zeroes the tiles for a wallet with no bets", async () => {
    rawBalance = 1n;
    useAppStore.setState({ openBetsValue: 9, markToMarketPnl: 9 });
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio()).toEqual({ usdcBalance: 0.000001, openBetsValue: 0, markToMarketPnl: 0, usdcBalanceLoaded: true });
  });
});

describe("usePortfolioSocket — balance sync", () => {
  it("keeps the last balance but marks it unconfirmed until the read answers", async () => {
    useAppStore.setState({ usdcBalance: 42, usdcBalanceLoaded: true, openBetsValue: 3, markToMarketPnl: -1 });
    getUserBets.mockReturnValue(new Promise(() => {}));
    renderHook(() => usePortfolioSocket());
    expect(portfolio()).toEqual({ usdcBalance: 42, openBetsValue: 3, markToMarketPnl: -1, usdcBalanceLoaded: false });
  });

  it("writes the balance as soon as it reads, leaving the bet tiles alone", async () => {
    useAppStore.setState({ openBetsValue: 3, markToMarketPnl: -1 });
    getUserBets.mockReturnValue(new Promise(() => {}));
    rawBalance = 12_340_000n;
    renderHook(() => usePortfolioSocket());
    expect(portfolio()).toEqual({ usdcBalance: 12.34, openBetsValue: 3, markToMarketPnl: -1, usdcBalanceLoaded: true });
  });

  it("uses a balance that lands while the bets request is in flight", async () => {
    const bets = deferred<BetTicket[]>();
    getUserBets.mockReturnValue(bets.promise);
    const { rerender } = renderHook(() => usePortfolioSocket());

    rawBalance = 7_000_000n;
    rerender();
    await act(async () => {
      bets.resolve([ticket("pending", "1000000")]);
    });
    expect(portfolio()).toEqual({ usdcBalance: 7, openBetsValue: 1, markToMarketPnl: 0, usdcBalanceLoaded: true });
  });

  it("re-derives the bet tiles when the balance moves, but not on the first read", async () => {
    const { rerender } = renderHook(() => usePortfolioSocket());
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);

    rawBalance = 100_000_000n; // undefined → value: just the first answer
    rerender();
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);

    rerender(); // same balance
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);

    rawBalance = 90_000_000n; // a bet landed
    rerender();
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(2);
  });

  it("re-derives when a bet is reported placed via the refresh nonce", async () => {
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);
    act(() => useAppStore.getState().bumpPortfolioRefresh());
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(2);
  });
});

describe("usePortfolioSocket — polling lifecycle", () => {
  it("polls every 15 seconds", async () => {
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(1);
    await advance(14_999);
    expect(getUserBets).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(getUserBets).toHaveBeenCalledTimes(2);
    await advance(30_000);
    expect(getUserBets).toHaveBeenCalledTimes(4);
  });

  it("does not rebuild the timer (or fire an extra fetch) on every balance update", async () => {
    const { rerender } = renderHook(() => usePortfolioSocket());
    await flush();
    rawBalance = 1n;
    rerender();
    await advance(10_000);
    expect(getUserBets).toHaveBeenCalledTimes(1);
    await advance(5_000);
    expect(getUserBets).toHaveBeenCalledTimes(2);
  });

  it("keeps the last figures when the bets request fails, and recovers on the next poll", async () => {
    rawBalance = 5_000_000n;
    getUserBets.mockResolvedValueOnce([ticket("pending", "2000000")]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    renderHook(() => usePortfolioSocket());
    await flush();
    expect(portfolio().openBetsValue).toBe(2);

    getUserBets.mockRejectedValueOnce(new Error("502 Bad Gateway"));
    await advance(15_000);
    expect(warn).toHaveBeenCalledWith("[usePortfolioSocket] Failed to fetch bets:", expect.any(Error));
    expect(portfolio()).toEqual({ usdcBalance: 5, openBetsValue: 2, markToMarketPnl: 0, usdcBalanceLoaded: true });

    getUserBets.mockResolvedValueOnce([ticket("pending", "4000000")]);
    await advance(15_000);
    expect(portfolio().openBetsValue).toBe(4);
  });

  it("does nothing while signed out", async () => {
    address = undefined;
    renderHook(() => usePortfolioSocket());
    await advance(60_000);
    expect(getUserBets).not.toHaveBeenCalled();
    expect(refetch).not.toHaveBeenCalled();
  });

  it("stops polling after unmount", async () => {
    const { unmount } = renderHook(() => usePortfolioSocket());
    await flush();
    unmount();
    await advance(60_000);
    expect(getUserBets).toHaveBeenCalledTimes(1);
  });

  it("ignores a bets response that arrives after unmount", async () => {
    const bets = deferred<BetTicket[]>();
    getUserBets.mockReturnValue(bets.promise);
    useAppStore.setState({ openBetsValue: 1 });
    const { unmount } = renderHook(() => usePortfolioSocket());
    unmount();
    await act(async () => {
      bets.resolve([ticket("pending", "50000000")]);
    });
    expect(portfolio().openBetsValue).toBe(1);
  });

  it("fetches the new wallet at once on a switch and keeps a single 15s timer", async () => {
    const { rerender } = renderHook(() => usePortfolioSocket());
    await flush();
    expect(getUserBets).toHaveBeenLastCalledWith(WALLET_A);

    await advance(10_000);
    address = WALLET_B;
    rerender();
    await flush();
    expect(getUserBets).toHaveBeenCalledTimes(2);
    expect(getUserBets).toHaveBeenLastCalledWith(WALLET_B);

    // The old wallet's timer is gone: nothing at A's 15s mark, next poll 15s after the switch.
    await advance(5_000);
    expect(getUserBets).toHaveBeenCalledTimes(2);
    await advance(10_000);
    expect(getUserBets).toHaveBeenCalledTimes(3);
    expect(getUserBets.mock.calls.slice(1).every(([w]) => w === WALLET_B)).toBe(true);
  });

  it("stops polling when the wallet signs out", async () => {
    const { rerender } = renderHook(() => usePortfolioSocket());
    await flush();
    address = undefined;
    rerender();
    await advance(60_000);
    expect(getUserBets).toHaveBeenCalledTimes(1);
  });
});

describe("usePortfolioSocket — stale responses", () => {
  it("ignores a response for the previous wallet that lands after a switch", async () => {
    rawBalance = 0n;
    const a = deferred<BetTicket[]>();
    const b = deferred<BetTicket[]>();
    getUserBets.mockImplementation((wallet) => (wallet === WALLET_A ? a.promise : b.promise));
    const { rerender } = renderHook(() => usePortfolioSocket());

    address = WALLET_B;
    rerender();
    await act(async () => { b.resolve([ticket("pending", "1000000")]); });
    expect(portfolio().openBetsValue).toBe(1);

    await act(async () => { a.resolve([ticket("pending", "50000000")]); });
    expect(portfolio().openBetsValue).toBe(1);
  });

  it("does not let a slow earlier request overwrite a newer one for the same wallet", async () => {
    rawBalance = 0n;
    const first = deferred<BetTicket[]>();
    const second = deferred<BetTicket[]>();
    getUserBets.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderHook(() => usePortfolioSocket());

    // A bet lands: the refresh starts while the initial fetch is still pending.
    act(() => useAppStore.getState().bumpPortfolioRefresh());
    await act(async () => { second.resolve([ticket("pending", "7000000")]); });
    expect(portfolio().openBetsValue).toBe(7);

    await act(async () => { first.resolve([]); });
    expect(portfolio().openBetsValue).toBe(7);
  });
});
