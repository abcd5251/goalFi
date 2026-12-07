import { describe, expect, it } from "vitest";
import { encodeBetMarket, encodeParlayMarket } from "@/lib/betMarketEncoding";

/**
 * A parlay carries ONE marketType/selectionIndex/lineValue on-chain for the whole
 * ticket — `placeBet` has no per-leg arrays yet — so the ticket is recorded with
 * leg 1's market and every other leg's market is dropped.
 *
 * These tests pin that behaviour (the encoding sent must stay leg 1's, byte for byte)
 * and assert that the legs it does not describe are reported rather than lost.
 * When the per-leg arrays land, `divergentLegIndexes` is what stops being possible.
 */
describe("encodeParlayMarket", () => {
  const homeWin = { selection: "Home Win" };
  const awayWin = { selection: "Away Win" };
  const over25 = { selection: "Over 2.5" };
  const over35 = { selection: "Over 3.5" };

  it("sends leg 1's encoding unchanged, so the on-chain record is what it always was", () => {
    const parlay = encodeParlayMarket([over25, homeWin, awayWin]);
    const legOne = encodeBetMarket(over25.selection);

    expect(parlay.marketTypeKey).toBe(legOne.marketTypeKey);
    expect(parlay.selectionIndex).toBe(legOne.selectionIndex);
    expect(parlay.line).toBe(legOne.line);
    expect(parlay.lineValue).toBe(legOne.lineValue);
  });

  it("reports no divergence when every leg encodes to the same market", () => {
    expect(encodeParlayMarket([homeWin, homeWin, homeWin]).divergentLegIndexes).toEqual([]);
  });

  it("flags a leg on a different market type", () => {
    expect(encodeParlayMarket([homeWin, over25, homeWin]).divergentLegIndexes).toEqual([1]);
  });

  it("flags a leg on the same market but the other side", () => {
    expect(encodeParlayMarket([homeWin, awayWin, homeWin]).divergentLegIndexes).toEqual([1]);
  });

  it("flags a leg on the same market and side but a different line", () => {
    // Both are OVER_UNDER selectionIndex 0; only `lineValue` differs, and the ticket
    // carries one lineValue — so 3.5 is recorded as 2.5.
    expect(encodeParlayMarket([over25, over35]).divergentLegIndexes).toEqual([1]);
  });

  it("flags every divergent leg, not just the first", () => {
    expect(encodeParlayMarket([homeWin, over25, awayWin, homeWin, over35]).divergentLegIndexes).toEqual([1, 2, 4]);
  });

  it("resolves team-named selections against each leg's own match", () => {
    // Without per-leg context both legs read as ambiguous 1X2 index 0 and look identical;
    // with it, leg 2 is an away pick and the divergence is real.
    const legs = [
      { selection: "Barcelona Win", context: { homeTeam: "Barcelona", awayTeam: "Girona" } },
      { selection: "Lask Linz Win", context: { homeTeam: "Sturm Graz", awayTeam: "Lask Linz" } },
    ];

    expect(encodeParlayMarket(legs).divergentLegIndexes).toEqual([1]);
  });

  it("keeps leg 1's ambiguity, because leg 1 is what gets placed", () => {
    expect(encodeParlayMarket([{ selection: "???" }, homeWin]).ambiguous).toBe(true);
    expect(encodeParlayMarket([homeWin, { selection: "???" }]).ambiguous).toBe(false);
  });

  it("treats an empty cart as an ambiguous bet rather than throwing", () => {
    // The caller rejects `ambiguous` before staking; a throw here would surface as a
    // crash instead of the message that tells the user to reselect.
    expect(encodeParlayMarket([]).ambiguous).toBe(true);
  });

  it("returns every leg's own encoding, which is what the signer records as legs[]", () => {
    const parlay = encodeParlayMarket([over25, homeWin, over35]);

    expect(parlay.legEncodings.map((leg) => [leg.marketTypeKey, leg.selectionIndex, leg.line])).toEqual([
      ["OVER_UNDER", 0, "2.5"],
      ["MATCH_ODDS_1X2", 0, "0"],
      ["OVER_UNDER", 0, "3.5"],
    ]);
  });

  it("names a leg after the first whose side cannot be read, so it is refused rather than guessed", () => {
    const parlay = encodeParlayMarket([
      homeWin,
      { selection: "Mystery Team Win", context: { homeTeam: "Ajax", awayTeam: "PSV" } },
      awayWin,
    ]);

    expect(parlay.ambiguousLegIndexes).toEqual([1]);
    expect(parlay.ambiguous).toBe(false);
  });
});

describe("encodeParlayMarket with server-named picks", () => {
  it("encodes market, side and line straight from the pick, ignoring the label", () => {
    const parlay = encodeParlayMarket([
      { selection: "???", explicit: { market: "ou", selection: "under", line: "2.5" } },
      { selection: "???", explicit: { market: "1x2", selection: "away", line: null } },
      { selection: "???", explicit: { market: "handicap", selection: "away", line: "-1.5" } },
    ]);
    expect(parlay.legEncodings.map((e) => [e.marketTypeKey, e.selectionIndex, e.line])).toEqual([
      ["OVER_UNDER", 1, "2.5"],
      ["MATCH_ODDS_1X2", 2, "0"],
      ["HANDICAP", 1, "1.5"], // the server's away -1.5 is the home +1.5 row
    ]);
    expect(parlay.ambiguousLegIndexes).toEqual([]);
  });

  it("falls back to the label for a market it does not know", () => {
    const parlay = encodeParlayMarket([
      { selection: "Under 2.5", explicit: { market: "btts", selection: "yes", line: null } },
    ]);
    expect(parlay.legEncodings[0].marketTypeKey).toBe("OVER_UNDER");
  });
});
