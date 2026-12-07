import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchesData } from "@/lib/api";

describe("matches API transient retries", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retries a GET after a transient 502 response", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ matches: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const request = getMatchesData("2026-06-30");
    await vi.runAllTimersAsync();

    await expect(request).resolves.toEqual({ matches: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops after three transient failures", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("Bad Gateway", { status: 502 }));

    const request = getMatchesData("2026-06-30");
    const rejection = expect(request).rejects.toThrow("API error (502)");
    await vi.runAllTimersAsync();

    await rejection;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("normalizes every valid handicap and over/under market line", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({
        matches: [{
          id: "match-with-markets",
          timestamp: 1893456000,
          handicapOdds: [
            { home: 2.1, away: 1.7, line: "-1" },
            { home: 1.8, away: 2, line: "0" },
            { home: 1.4, away: 3.2, line: "1" },
          ],
          overUnderOdds: [
            { over: 1.3, under: 3.8, line: "1.5" },
            { over: 1.9, under: 1.9, line: "2.5" },
            { over: 3.1, under: 1.35, line: "3.5" },
          ],
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );

    const response = await getMatchesData("2030-01-01");

    expect(response.matches[0].handicapOdds.map(({ line }) => line)).toEqual(["-1", "0", "1"]);
    expect(response.matches[0].overUnderOdds.map(({ line }) => line)).toEqual(["1.5", "2.5", "3.5"]);
  });
});
