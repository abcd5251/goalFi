import { describe, expect, it } from "vitest";
import { parlayKickoffStatus } from "@/lib/parlayKickoff";
import type { ParlayLeg } from "@/types/domain";

const leg = (matchId: string, kickoffTime?: number): ParlayLeg => ({
  id: matchId,
  matchId,
  matchLabel: `Match ${matchId}`,
  selection: "Over 2.5",
  odds: 2000,
  kickoffTime,
});

const NOW = 1_000_000;

describe("parlayKickoffStatus", () => {
  it("is ok when every kickoff is well away", () => {
    expect(parlayKickoffStatus([leg("1", NOW + 3600), leg("2", NOW + 7200)], NOW, 60)).toEqual({ kind: "ok" });
  });

  it("warns about the earliest leg, counting from the lock rather than kickoff", () => {
    const status = parlayKickoffStatus([leg("1", NOW + 3600), leg("2", NOW + 240)], NOW, 60);
    expect(status).toMatchObject({ kind: "closing", secondsLeft: 180 });
    expect(status.kind === "closing" && status.leg.matchId).toBe("2");
  });

  it("is closed once kickoff is inside the lock", () => {
    expect(parlayKickoffStatus([leg("1", NOW + 59)], NOW, 60)).toMatchObject({ kind: "closed" });
    expect(parlayKickoffStatus([leg("1", NOW + 60)], NOW, 60)).toMatchObject({ kind: "closed" });
  });

  it("skips legs with no kickoff time", () => {
    expect(parlayKickoffStatus([leg("1")], NOW, 60)).toEqual({ kind: "ok" });
  });
});
