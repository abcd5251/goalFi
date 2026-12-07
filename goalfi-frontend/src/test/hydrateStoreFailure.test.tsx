import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useHydrateStore } from "@/hooks/useHydrateStore";
import { useAppStore } from "@/store/useAppStore";
import type * as ApiModule from "@/lib/api";
import type { Match } from "@/types/domain";

/**
 * The Match list polls every 30s. One failed poll (a backend blip, a phone going through a tunnel)
 * used to replace a populated list with the red "Matches service error" card until the next poll
 * succeeded. Only a failure with nothing on screen may show that card.
 */

const getMatchesData = vi.fn();

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof ApiModule>()),
  getMatchesData: (...args: unknown[]) => getMatchesData(...args),
}));

const match = (id: string) => ({ id, homeTeam: "H", awayTeam: "A" }) as unknown as Match;

beforeEach(() => {
  vi.useFakeTimers();
  getMatchesData.mockReset();
  useAppStore.setState({ matches: [], matchesError: null, matchesLoading: false, matchesFilter: "all" } as never);
});
afterEach(() => vi.useRealTimers());

describe("useHydrateStore failures", () => {
  it("keeps the list and shows no error card when a background poll fails", async () => {
    getMatchesData.mockResolvedValueOnce({ matches: [match("a"), match("b")] });
    renderHook(() => useHydrateStore());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(useAppStore.getState().matches).toHaveLength(2);

    getMatchesData.mockRejectedValueOnce(new Error("503"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(useAppStore.getState().matches).toHaveLength(2);
    expect(useAppStore.getState().matchesError).toBeNull();
  });

  it("shows the error when the first load fails and keeps showing it through failed polls", async () => {
    getMatchesData.mockRejectedValue(new Error("503"));
    renderHook(() => useHydrateStore());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(useAppStore.getState().matchesError).toBe("503");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(useAppStore.getState().matchesError).toBe("503");
  });
});
