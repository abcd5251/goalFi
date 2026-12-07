import { describe, expect, it } from "vitest";
import { encodeBetMarket, encodeExplicitPick, marketTypeToContractValue } from "@/lib/betMarketEncoding";

/**
 * The risk engine accepts only MATCH_ODDS_1X2 / OVER_UNDER / HANDICAP / CUSTOM.
 * Older engine builds silently signed marketType 0 for anything else, which is
 * how Over/Under stakes reached the chain as match-result tickets, so the keys
 * produced here are what keep a pick on the market the user chose.
 */
describe("encodeBetMarket", () => {
  it("encodes Over/Under picks with the risk-engine OVER_UNDER key", () => {
    const over = encodeBetMarket("Over 3.5");
    expect(over.marketTypeKey).toBe("OVER_UNDER");
    expect(over.marketType).toBe(1);
    expect(over.selectionIndex).toBe(0);
    expect(over.line).toBe("3.5");
    expect(over.lineValue).toBe(3500n);

    const under = encodeBetMarket("Under 2.5");
    expect(under.marketTypeKey).toBe("OVER_UNDER");
    expect(under.selectionIndex).toBe(1);
    expect(under.line).toBe("2.5");
  });

  /**
   * `lineValue` is `int256` on-chain and the risk engine signs the value it is handed,
   * so a -1.5 handicap must reach /sign-bet as -1.5. Dropping the sign settled the
   * mirror-image bet.
   */
  it("encodes handicap picks with the risk-engine HANDICAP key, sign intact", () => {
    const home = encodeBetMarket("Hapoel Beer Sheva -1.5");
    expect(home.marketTypeKey).toBe("HANDICAP");
    expect(home.marketType).toBe(2);
    expect(home.selectionIndex).toBe(0);
    expect(home.line).toBe("-1.5");
    expect(home.lineValue).toBe(-1500n);

    const away = encodeBetMarket("FK Crvena Zvezda +1.5");
    expect(away.marketTypeKey).toBe("HANDICAP");
    expect(away.selectionIndex).toBe(1);
    // Away picks are labelled from the away side, but lineValue is HOME-referenced
    // (risk-engine "Handicap sign convention"): "+1.5" for away is the -1.5 home row.
    expect(away.line).toBe("-1.5");
    expect(away.lineValue).toBe(-1500n);

    const detailVariant = encodeBetMarket("AH Sparta Praha -0.5");
    expect(detailVariant.marketTypeKey).toBe("HANDICAP");
    expect(detailVariant.selectionIndex).toBe(0);
    expect(detailVariant.line).toBe("-0.5");
  });

  it("keeps the home-referenced line for away handicap picks (only the side flips)", () => {
    const context = { homeTeam: "Galatasaray", awayTeam: "Stuttgart" };
    expect(encodeBetMarket("AH Stuttgart +3.5", context)).toMatchObject({ selectionIndex: 1, line: "-3.5", lineValue: -3500n });
    expect(encodeBetMarket("AH Galatasaray -3.5", context)).toMatchObject({ selectionIndex: 0, line: "-3.5", lineValue: -3500n });
    // An away favourite is labelled with a negative line; its home-referenced row is positive.
    expect(encodeBetMarket("AH Stuttgart -1.5", context)).toMatchObject({ selectionIndex: 1, line: "1.5" });
    expect(encodeBetMarket("AH Galatasaray +1.5", context)).toMatchObject({ selectionIndex: 0, line: "1.5" });
    // Side inferred from the sign alone (no team context) still lands on the home row.
    expect(encodeBetMarket("AH Stuttgart +3.5")).toMatchObject({ selectionIndex: 1, line: "-3.5" });
    // A zero line has no sign to flip.
    expect(encodeBetMarket("AH Stuttgart 0", context).line).toBe("0");
  });

  /** A digit inside a club name is not the line — the line is the trailing number. */
  it("reads the line from the end of the label, not a digit in the club name", () => {
    const schalke = encodeBetMarket("AH Schalke 04 -1.5");
    expect(schalke.marketTypeKey).toBe("HANDICAP");
    expect(schalke.line).toBe("-1.5");
    expect(schalke.lineValue).toBe(-1500n);
  });

  it("encodes 1X2 picks with the risk-engine MATCH_ODDS_1X2 key", () => {
    expect(encodeBetMarket("Home Win")).toMatchObject({ marketTypeKey: "MATCH_ODDS_1X2", marketType: 0, selectionIndex: 0, line: "0" });
    expect(encodeBetMarket("Draw")).toMatchObject({ marketTypeKey: "MATCH_ODDS_1X2", selectionIndex: 1 });
    expect(encodeBetMarket("Away Win")).toMatchObject({ marketTypeKey: "MATCH_ODDS_1X2", selectionIndex: 2 });
  });

  /**
   * Feed cards, AI picks and bet-details rows label 1X2 selections by team name
   * ("FK Crvena Zvezda Win"), which carries no home/away hint — without the match
   * context those picks used to encode as selectionIndex 0, i.e. a home-win bet.
   */
  describe("team-named 1X2 picks", () => {
    const context = { homeTeam: "Hapoel Beer Sheva", awayTeam: "FK Crvena Zvezda" };

    it("resolves the away team to selectionIndex 2", () => {
      expect(encodeBetMarket("FK Crvena Zvezda Win", context)).toMatchObject({
        marketTypeKey: "MATCH_ODDS_1X2",
        selectionIndex: 2,
        ambiguous: false,
      });
    });

    it("resolves the home team to selectionIndex 0", () => {
      expect(encodeBetMarket("Hapoel Beer Sheva Win", context)).toMatchObject({
        marketTypeKey: "MATCH_ODDS_1X2",
        selectionIndex: 0,
        ambiguous: false,
      });
    });

    it("keeps resolving the positional labels when a context is supplied", () => {
      expect(encodeBetMarket("Away Win", context)).toMatchObject({ selectionIndex: 2, ambiguous: false });
      expect(encodeBetMarket("Draw", context)).toMatchObject({ selectionIndex: 1, ambiguous: false });
    });

    it("flags a pick it cannot attribute to either side instead of guessing home", () => {
      expect(encodeBetMarket("FK Crvena Zvezda Win")).toMatchObject({ ambiguous: true });
      expect(encodeBetMarket("YES: will there be a red card?", context)).toMatchObject({ ambiguous: true });
    });

    it("uses the team names for the handicap side as well", () => {
      expect(encodeBetMarket("AH FK Crvena Zvezda -1.5", context)).toMatchObject({
        marketTypeKey: "HANDICAP",
        selectionIndex: 1,
        line: "1.5", // away -1.5 is the home +1.5 row
      });
      expect(encodeBetMarket("Hapoel Beer Sheva -1.5", context)).toMatchObject({
        marketTypeKey: "HANDICAP",
        selectionIndex: 0,
      });
    });
  });
});

describe("marketTypeToContractValue", () => {
  it("maps the risk-engine keys onto the vault MarketType enum", () => {
    expect(marketTypeToContractValue("MATCH_ODDS_1X2")).toBe(0);
    expect(marketTypeToContractValue("OVER_UNDER")).toBe(1);
    expect(marketTypeToContractValue("HANDICAP")).toBe(2);
  });

  it("falls back instead of guessing when the key is unknown", () => {
    expect(marketTypeToContractValue("TOTAL_GOALS", 1)).toBe(1);
    expect(marketTypeToContractValue(undefined, 2)).toBe(2);
  });
});

describe("encodeExplicitPick handicap lines", () => {
  /**
   * `/parlay/smart` quotes a handicap line from the PICKED side's perspective (its
   * `flipHandicapLine` for away), but lineValue is home-referenced for either side.
   */
  it("signs an away pick with the home-referenced line, not the server's flipped one", () => {
    expect(encodeExplicitPick({ market: "handicap", selection: "away", line: "+1.5" })).toMatchObject({
      selectionIndex: 1,
      line: "-1.5",
      lineValue: -1500n,
    });
    expect(encodeExplicitPick({ market: "handicap", selection: "away", line: "-0.5" })).toMatchObject({ line: "0.5" });
  });

  it("leaves home handicap, over/under and 1X2 lines as sent", () => {
    expect(encodeExplicitPick({ market: "handicap", selection: "home", line: "-1.5" })).toMatchObject({ selectionIndex: 0, line: "-1.5" });
    expect(encodeExplicitPick({ market: "ou", selection: "under", line: "2.5" })).toMatchObject({ selectionIndex: 1, line: "2.5" });
    expect(encodeExplicitPick({ market: "1x2", selection: "away", line: null })).toMatchObject({ selectionIndex: 2, line: "0" });
  });
});
