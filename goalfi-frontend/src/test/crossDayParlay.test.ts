import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/store/useAppStore";
import { resolveBetKickoffTimes } from "@/lib/betKickoff";
import type { Match } from "@/types/domain";

describe("calendar parlay kickoff snapshots", () => {
  beforeEach(() => {
    useAppStore.setState({ matches: [], parlayCart: [], drawerKickoffTime: undefined });
  });

  it("keeps all three kickoffs when changing dates replaces the loaded fixtures", () => {
    const fixtures = [
      { id: "tromso", homeTeam: "Tromso", awayTeam: "KFUM Oslo", kickoffUtc: 1792343700 },
      { id: "roma", homeTeam: "AS Roma", awayTeam: "Genoa", kickoffUtc: 1792262700 },
      { id: "frankfurt", homeTeam: "Eintracht Frankfurt", awayTeam: "1. FC Köln", kickoffUtc: 1792175400 },
    ] as Match[];

    for (const match of fixtures) {
      const store = useAppStore.getState();
      store.setMatches([match]);
      // Legacy entry points omit the fifth argument; capture from the current
      // date before moving to another one, just as Add to Parlay does.
      store.openDrawer(`${match.homeTeam} vs ${match.awayTeam}`, "Home Win", 1530, match.id);
      const drawer = useAppStore.getState();
      drawer.addToParlayCart({
        id: match.id,
        matchId: drawer.drawerMatchId!,
        matchLabel: drawer.drawerMatch,
        selection: drawer.drawerMarket,
        odds: drawer.drawerOdds,
        kickoffTime: drawer.drawerKickoffTime,
      });
      drawer.closeDrawer();
    }

    // Trade can load a completely different list by the time signing starts.
    useAppStore.getState().setMatches([]);
    const { parlayCart, matches } = useAppStore.getState();
    expect(resolveBetKickoffTimes(parlayCart, matches)).toEqual(fixtures.map((m) => m.kickoffUtc));
  });

  it("uses a supplied detail-page kickoff even when that fixture is absent from the list", () => {
    useAppStore.getState().openDrawer("Tromso vs KFUM Oslo", "Home Win", 1530, "tromso", 1792343700);
    expect(useAppStore.getState().drawerKickoffTime).toBe(1792343700);
  });

  it("captures earliest kickoff and clears it when the next selection has none", () => {
    useAppStore.setState({ matches: [{ id: "1", kickoffUtc: 1792343700, earliestKickoff: 1792343640 } as Match] });
    useAppStore.getState().openDrawer("First", "Home Win", 1530, "1");
    expect(useAppStore.getState().drawerKickoffTime).toBe(1792343640);
    useAppStore.getState().openDrawer("Unknown", "Home Win", 1530, "2");
    expect(useAppStore.getState().drawerKickoffTime).toBeUndefined();
  });
});
