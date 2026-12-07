import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postSelectionStatuses } from "@/lib/api";
import {
  fetchSelectionStatuses,
  resetSelectionStatusEndpoint,
  selectionStatusEndpointMissing,
  selectionStatusInput,
} from "@/lib/selectionStatus";
import type { Match } from "@/types/domain";

const matches = [{ id: "1321001", homeTeam: "Arsenal", awayTeam: "Chelsea" }] as unknown as Match[];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("selection status inputs (#113/#56)", () => {
  it("encodes a pick exactly as /sign-bet signs it", () => {
    const base = { matchId: "1321001", matchLabel: "Arsenal vs Chelsea" };
    expect(selectionStatusInput({ ...base, selection: "Over 2.5" }, matches)).toEqual({
      matchId: 1321001, marketType: "OVER_UNDER", selectionIndex: 0, lineValue: 2.5,
    });
    expect(selectionStatusInput({ ...base, selection: "Draw" }, matches)).toEqual({
      matchId: 1321001, marketType: "MATCH_ODDS_1X2", selectionIndex: 1, lineValue: 0,
    });
    // Away handicap: the line is HOME-referenced, as on /sign-bet.
    expect(selectionStatusInput({ ...base, selection: "AH Chelsea +1.5" }, matches)).toEqual({
      matchId: 1321001, marketType: "HANDICAP", selectionIndex: 1, lineValue: -1.5,
    });
  });

  it("asks nothing about a pick it cannot attribute to a side or a match", () => {
    expect(selectionStatusInput({ matchId: "1321001", matchLabel: "Arsenal vs Chelsea", selection: "Something" }, matches)).toBeNull();
    expect(selectionStatusInput({ matchId: "", matchLabel: "", selection: "Draw" }, matches)).toBeNull();
  });
});

describe("POST /matches/selections/status", () => {
  beforeEach(() => resetSelectionStatusEndpoint());
  afterEach(() => vi.restoreAllMocks());

  it("sends only the four selection fields and reads the answer in request order", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, {
      selections: [
        { matchId: 1, marketType: "OVER_UNDER", selectionIndex: 0, lineValue: 2.5, status: "OPEN", reason: null, odds: 1950 },
        { matchId: 2, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0, status: "SUSPENDED", reason: "MARKET_SUSPENDED", odds: null },
      ],
    }));

    const result = await postSelectionStatuses([
      { matchId: 1, marketType: "OVER_UNDER", selectionIndex: 0, lineValue: 2.5, odds: 1900 } as never,
      { matchId: 2, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0 },
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/matches\/selections\/status$/);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      selections: [
        { matchId: 1, marketType: "OVER_UNDER", selectionIndex: 0, lineValue: 2.5 },
        { matchId: 2, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0 },
      ],
    });
    expect(result.map((r) => [r.status, r.reason, r.odds])).toEqual([
      ["OPEN", null, 1950],
      ["SUSPENDED", "MARKET_SUSPENDED", null],
    ]);
  });

  it("keeps unencodable picks as gaps, in place", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, {
      selections: [{ status: "CLOSED", reason: "MATCH_CLOSED", odds: null }],
    }));
    const result = await fetchSelectionStatuses([null, { matchId: 7, marketType: "MATCH_ODDS_1X2", selectionIndex: 2, lineValue: 0 }]);
    expect(result?.[0]).toBeUndefined();
    expect(result?.[1]?.status).toBe("CLOSED");
  });

  it("treats a backend without the endpoint as 'no information' and stops asking for a while", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(404, { message: "Cannot POST" }));
    const input = [{ matchId: 7, marketType: "MATCH_ODDS_1X2" as const, selectionIndex: 0, lineValue: 0 }];

    await expect(fetchSelectionStatuses(input)).resolves.toBeNull();
    expect(selectionStatusEndpointMissing()).toBe(true);
    await expect(fetchSelectionStatuses(input)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never reads a failed request as suspended", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(
      fetchSelectionStatuses([{ matchId: 7, marketType: "MATCH_ODDS_1X2", selectionIndex: 0, lineValue: 0 }]),
    ).resolves.toBeNull();
    expect(selectionStatusEndpointMissing()).toBe(false);
  });
});
