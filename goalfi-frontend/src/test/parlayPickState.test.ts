import { describe, expect, it } from "vitest";
import { parlayPickState, toggleParlayPick } from "@/lib/parlayPickState";
import type { ParlayLeg } from "@/types/domain";

/**
 * Parlay spec §3 / §8 (anti-correlation): one pick per match. The selected option
 * lights up, every other option on that match — in every market — greys out, and
 * tapping the selected one again deselects it.
 */
const leg = (matchId: string, selection: string, id = `${matchId}-${selection}`): ParlayLeg => ({
  id,
  matchId,
  matchLabel: "Barcelona vs Real Madrid",
  selection,
  odds: 1850,
});

const context = { homeTeam: "Barcelona", awayTeam: "Real Madrid" };

describe("parlayPickState", () => {
  const cart = [leg("101", "Home Win")];

  it("is normal on a match with nothing in the cart", () => {
    expect(parlayPickState(cart, "202", "Away Win")).toBe("normal");
  });

  it("marks the picked option selected and every other option on the match disabled", () => {
    expect(parlayPickState(cart, "101", "Home Win")).toBe("selected");
    expect(parlayPickState(cart, "101", "Draw")).toBe("disabled");
    expect(parlayPickState(cart, "101", "Away Win")).toBe("disabled");
    // Across markets too: "Win" and "Over" on one match are mutually exclusive (§1).
    expect(parlayPickState(cart, "101", "Over 2.5")).toBe("disabled");
  });

  it("treats a team-named label as the same pick as its home/away label", () => {
    expect(parlayPickState(cart, "101", "Barcelona Win", context)).toBe("selected");
  });

  it("tells two lines of the same market apart", () => {
    expect(parlayPickState([leg("101", "Over 2.5")], "101", "Over 3.5")).toBe("disabled");
  });
});

describe("toggleParlayPick", () => {
  it("adds a pick on a new match", () => {
    const result = toggleParlayPick([leg("101", "Home Win")], leg("202", "Draw"));
    expect(result.kind).toBe("added");
    expect(result.kind === "added" && result.legs.map((l) => l.matchId)).toEqual(["101", "202"]);
  });

  it("removes the pick when the selected option is tapped again", () => {
    const existing = leg("101", "Home Win", "cart-1");
    const result = toggleParlayPick([existing], leg("101", "Home Win", "new-tap"));
    expect(result).toEqual({ kind: "removed", legs: [], removed: existing });
  });

  it("refuses a second pick on a match that already has one", () => {
    const existing = leg("101", "Home Win");
    expect(toggleParlayPick([existing], leg("101", "Under 2.5"))).toEqual({ kind: "conflict", existing });
  });
});
