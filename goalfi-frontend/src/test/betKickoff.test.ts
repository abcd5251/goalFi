import { describe, expect, it } from "vitest";
import type { Match } from "@/types/domain";
import { resolveBetKickoffTimes } from "@/lib/betKickoff";

describe("resolveBetKickoffTimes", () => {
  it("uses the selected Trade match timestamp when the match is absent from the global store", () => {
    expect(
      resolveBetKickoffTimes(
        [{ matchId: "1489420", matchLabel: "Croatia vs Ghana", kickoffTime: 1782594000 }],
        [],
      ),
    ).toEqual([1782594000]);
  });

  it("falls back to the global store for older selection entry points", () => {
    const match = {
      id: "1489420",
      kickoffUtc: 1782594000,
      earliestKickoff: 1782593940,
    } as Match;

    expect(
      resolveBetKickoffTimes(
        [{ matchId: match.id, matchLabel: "Croatia vs Ghana" }],
        [match],
      ),
    ).toEqual([1782593940]);
  });

  it("resolves every parlay leg from its own captured timestamp", () => {
    expect(
      resolveBetKickoffTimes(
        [
          { matchId: "1489420", matchLabel: "Croatia vs Ghana", kickoffTime: 1782594000 },
          { matchId: "1489419", matchLabel: "Colombia vs Portugal", kickoffTime: 1782603000 },
        ],
        [],
      ),
    ).toEqual([1782594000, 1782603000]);
  });

  it("rejects a selection with no trustworthy kickoff timestamp", () => {
    expect(() =>
      resolveBetKickoffTimes(
        [{ matchId: "1489420", matchLabel: "Croatia vs Ghana" }],
        [],
      ),
    ).toThrow(/no valid kickoff time/);
  });
});
