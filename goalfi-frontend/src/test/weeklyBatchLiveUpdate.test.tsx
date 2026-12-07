import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

/**
 * QA #82: a weekly esGOAL batch is published while the page is open. The section has to turn
 * claimable without a reload, with the amount the batch published.
 *
 * Two halves: `useClaimableAllocations` polls while the page is visible (it had a 60s
 * staleTime and no interval, so nothing ever re-ran it), and the $Goal section re-reads the
 * programme status, the wallet's tier position and the claimable probe at `nextBatchAt` and
 * whenever the page becomes visible again.
 */

const chain = vi.hoisted(() => ({ published: false }));
const ALLOCATION_WEI = "42000000000000000000";

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
}));

vi.mock("@/lib/readContract", () => ({
  readContract: vi.fn(async (_client: unknown, call: { functionName: string; args: unknown[] }) => {
    if (call.functionName === "roots") {
      // Only epoch 5 — this week's batch — gets a root, and only once it is "published".
      return chain.published && call.args[0] === 5n ? `0x${"ab".repeat(32)}` : `0x${"00".repeat(32)}`;
    }
    if (call.functionName === "isClaimed") return false;
    throw new Error(`unexpected read ${call.functionName}`);
  }),
}));

vi.mock("@/services/riskEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/riskEngine")>()),
  fetchEsGoalAllocation: vi.fn(async (epoch: number, account: `0x${string}`) => ({
    epoch,
    account,
    amount: ALLOCATION_WEI,
    proof: [],
  })),
}));

import { CLAIMABLE_POLL_MS, useClaimableAllocations } from "@/hooks/useEsGoal";

const USER = "0x1111111111111111111111111111111111111111" as const;

describe("useClaimableAllocations picks up a newly published batch (QA #82)", () => {
  let visibility: DocumentVisibilityState = "visible";

  beforeEach(() => {
    chain.published = false;
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {children}
    </QueryClientProvider>
  );

  it("turns claimable within a poll, with the amount the batch published", async () => {
    const { result } = renderHook(() => useClaimableAllocations(USER, 5), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);

    chain.published = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CLAIMABLE_POLL_MS);
    });

    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(result.current.data?.[0]).toMatchObject({ epoch: 5, amount: ALLOCATION_WEI });
  });

  it("does not poll while the page is hidden", async () => {
    const { readContract } = await import("@/lib/readContract");
    const { result } = renderHook(() => useClaimableAllocations(USER, 5), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    visibility = "hidden";
    vi.mocked(readContract).mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CLAIMABLE_POLL_MS * 2);
    });
    expect(readContract).not.toHaveBeenCalled();
  });
});

// ── The $Goal section's refresh at the batch time ────────────────────────────────

const line3Refresh = vi.fn();
const tierRefresh = vi.fn();
const claimableRefetch = vi.fn();
let nextBatchAt = 0;

vi.mock("@/hooks/useVaultWrites", () => ({
  useEffectiveUser: () => ({ address: USER }),
}));

vi.mock("@/hooks/useDashboardRequirements", () => ({
  useLine3Status: () => ({ data: null, loading: false, unavailableReason: null, refresh: line3Refresh }),
  useEsGoalPosition: () => ({
    data: {
      wallet: USER,
      tier1: null,
      tier2: null,
      tier3: {
        weightUsd: 0,
        principalUsd: 0,
        veGoalUsd: 0,
        m: 1,
        networkWeightUsd: 0,
        sharePercent: null,
        networkWeightAsOf: 1,
      },
      pending: { accruedWei: "0", accruedTokens: 0 },
      nextBatchAt,
      currentEpoch: 5,
    },
    loading: false,
    unavailableReason: null,
    refresh: tierRefresh,
  }),
  useDividendLedger: () => ({ data: null, loading: false, unavailableReason: null, refresh: vi.fn() }),
  useGoalPriceHistory: () => ({ data: null, loading: false, unavailableReason: null, refresh: vi.fn() }),
}));

vi.mock("@/hooks/useVeGoal", () => ({
  LOCK_YEARS: [1, 2, 3, 4],
  LockStatus: { None: 0, Active: 1, ExpiredPendingAction: 2 },
  useGoalBalance: () => ({ data: 0n, refetch: vi.fn() }),
  useVeGoalPosition: () => ({ lock: undefined, status: 0, votingWeight: 0n, refetch: vi.fn() }),
  useLockRatios: () => ({ ratios: { 1: 3500, 2: 6000, 3: 8000, 4: 10000 } }),
  useEarlyUnlockPenaltyBps: () => ({ data: 1000n }),
  useLockYearSeconds: () => ({ data: 31_536_000n }),
  useLockEligibility: () => ({ gateActive: true, isLp: true, canLock: true, isLoading: false }),
  useVeGoalWrites: () => ({
    lock: vi.fn(),
    increaseAmount: vi.fn(),
    unlock: vi.fn(),
    earlyUnlock: vi.fn(),
    relock: vi.fn(),
    relockWithAmount: vi.fn(),
    hash: undefined,
    isPending: false,
    error: null,
    receipt: { isSuccess: false },
    reset: vi.fn(),
  }),
}));

vi.mock("@/hooks/useEsGoal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useEsGoal")>()),
  useEsGoalBalance: () => ({ data: 0n, refetch: vi.fn() }),
  useEsGoalClaim: () => ({
    claim: vi.fn(),
    hash: undefined,
    isPending: false,
    error: null,
    receipt: { isSuccess: false, isLoading: false },
    reset: vi.fn(),
  }),
  useVestPositions: () => ({ positions: [], isLoading: false, error: null, refetch: vi.fn() }),
  useInstantPenaltyBps: () => ({ data: 5000n }),
  useVestDuration: () => ({ data: 31_536_000n }),
  useEsGoalVesterWrites: () => ({
    cashOutInstant: vi.fn(),
    startVesting: vi.fn(),
    claimPosition: vi.fn(),
    hash: undefined,
    isPending: false,
    error: null,
    receipt: { isSuccess: false },
    reset: vi.fn(),
  }),
}));

describe("GoalSection re-reads Line ③ when the weekly batch is due (QA #82)", () => {
  let visibility: DocumentVisibilityState = "visible";

  beforeEach(() => {
    line3Refresh.mockClear();
    tierRefresh.mockClear();
    claimableRefetch.mockClear();
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderSection = async () => {
    const esGoal = await import("@/hooks/useEsGoal");
    vi.spyOn(esGoal, "useClaimableAllocations").mockReturnValue({
      data: [],
      isLoading: false,
      refetch: claimableRefetch,
    } as never);
    const { default: GoalSection } = await import("@/components/goal/GoalSection");
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GoalSection privacyMode={false} onOpenHistory={() => {}} onAddLiquidity={() => {}} />
      </QueryClientProvider>,
    );
  };

  it("refreshes status, tier position and claimable once nextBatchAt passes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    nextBatchAt = Math.floor(Date.now() / 1000) + 5;
    await renderSection();
    expect(line3Refresh).not.toHaveBeenCalled();
    expect(claimableRefetch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(6_000);
    });

    expect(line3Refresh).toHaveBeenCalledTimes(1);
    expect(tierRefresh).toHaveBeenCalledTimes(1);
    expect(claimableRefetch).toHaveBeenCalledTimes(1);
  });

  it("refreshes them when the page becomes visible again", async () => {
    nextBatchAt = Math.floor(Date.now() / 1000) + 86_400;
    await renderSection();
    expect(line3Refresh).not.toHaveBeenCalled();

    visibility = "hidden";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(line3Refresh).not.toHaveBeenCalled();

    visibility = "visible";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(line3Refresh).toHaveBeenCalledTimes(1);
    expect(tierRefresh).toHaveBeenCalledTimes(1);
    expect(claimableRefetch).toHaveBeenCalledTimes(1);
  });
});
