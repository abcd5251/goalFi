import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchEsGoalAllocation,
  getEsGoalPosition,
  getProfileBets,
  getProfileTransactions,
  getProfileWallet,
} from "@/services/riskEngine";

/**
 * Risk-engine PR #74 moved `wallet` (and `epoch`) off the path and into query params, and
 * renamed two routes on the way: `/profile/wallet/:wallet` became `/profile/overview`, and
 * `/claimable-winnings/:wallet` became `/profile/bets/claimable-winnings`.
 *
 * The old path routes still answer, so a regression here would not fail loudly — the app
 * would simply keep calling endpoints Swagger marks deprecated until they are removed. These
 * pin the URL each call actually puts on the wire.
 */

const WALLET = "0x00000000000000000000000000000000000000a1" as const;
const BASE = "https://dev.goalfi.io/vault/v6/risk-engine";

function recordUrls() {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      urls.push(String(input));
      return Promise.reject(new Error("stubbed"));
    }),
  );
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("risk-engine reads use the query-param routes", () => {
  it.each([
    ["getProfileWallet", () => getProfileWallet(WALLET), `${BASE}/profile/overview?wallet=${WALLET}`],
    ["getProfileBets", () => getProfileBets(WALLET), `${BASE}/profile/bets?wallet=${WALLET}`],
    ["getEsGoalPosition", () => getEsGoalPosition(WALLET), `${BASE}/esgoal/position?wallet=${WALLET}`],
    [
      "fetchEsGoalAllocation",
      () => fetchEsGoalAllocation(7, WALLET),
      `${BASE}/esgoal/allocation?epoch=7&wallet=${WALLET}`,
    ],
  ])("%s", async (_name, call, expected) => {
    const urls = recordUrls();
    await expect(call()).rejects.toThrow("stubbed");
    expect(urls).toEqual([expected]);
  });

  it("getProfileTransactions keeps wallet alongside the paging params", async () => {
    const urls = recordUrls();
    await expect(
      getProfileTransactions(WALLET, { limit: 25, before: "abc", types: ["BET_WON", "BET_LOST"] }),
    ).rejects.toThrow("stubbed");

    const url = new URL(urls[0]);
    expect(url.pathname.endsWith("/profile/transactions")).toBe(true);
    expect(url.searchParams.get("wallet")).toBe(WALLET);
    expect(url.searchParams.get("limit")).toBe("25");
    expect(url.searchParams.get("before")).toBe("abc");
    expect(url.searchParams.get("types")).toBe("BET_WON,BET_LOST");
  });

  it("omits the paging params when no options are given", async () => {
    const urls = recordUrls();
    await expect(getProfileTransactions(WALLET)).rejects.toThrow("stubbed");
    expect(urls).toEqual([`${BASE}/profile/transactions?wallet=${WALLET}`]);
  });
});
