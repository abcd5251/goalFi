import { describe, it, expect } from "vitest";
import { parlayDetailLegs, parseParlayLegDetails, signedParlayOdds } from "@/lib/parlayLegDetails";
import { buildBetHistoryEntries } from "@/lib/betHistory";
import { normalizeRiskEngineBets } from "@/lib/profileBets";

/** `legDetails` as `GET /profile/bets?wallet=` returns it since risk-engine #81. */
const wireLegs = [
  { matchId: "101", match: "Panama vs Jamaica", selection: "Panama Win", odds: 1650, marketType: "1X2", selectionIndex: 0, lineValue: 0 },
  { matchId: "102", match: "USA vs Mexico", selection: "Over 2.5 Goals", odds: 1500, marketType: "OU", selectionIndex: 0, lineValue: 2.5 },
  { matchId: "103", match: "Canada vs Honduras", selection: "Canada Win", odds: 1400, marketType: "1X2", selectionIndex: 0, lineValue: 0 },
];

const ticket = {
  ticketId: "950000000001",
  match: "3-Leg Parlay",
  legs: 3,
  odds: 3460,
  matchIds: ["101", "102", "103"],
};

describe("parseParlayLegDetails", () => {
  it("keeps each leg's match, pick and signed odds", () => {
    expect(parseParlayLegDetails(wireLegs)).toEqual([
      { matchId: "101", match: "Panama vs Jamaica", selection: "Panama Win", odds: 1650 },
      { matchId: "102", match: "USA vs Mexico", selection: "Over 2.5 Goals", odds: 1500 },
      { matchId: "103", match: "Canada vs Honduras", selection: "Canada Win", odds: 1400 },
    ]);
  });

  it("is absent for a parlay signed before #81", () => {
    expect(parseParlayLegDetails(undefined)).toBeUndefined();
    expect(parseParlayLegDetails([])).toBeUndefined();
  });

  it("drops the whole list rather than render a leg with no price or pick", () => {
    expect(parseParlayLegDetails([wireLegs[0], { ...wireLegs[1], odds: null }])).toBeUndefined();
    expect(parseParlayLegDetails([wireLegs[0], { ...wireLegs[1], selection: " " }])).toBeUndefined();
  });
});

describe("parlayDetailLegs", () => {
  it("uses the recorded picks when the engine has them", () => {
    const legs = parlayDetailLegs({ ...ticket, legDetails: parseParlayLegDetails(wireLegs) }, []);
    expect(legs.map((leg) => [leg.matchLabel, leg.selection, leg.odds])).toEqual([
      ["Panama vs Jamaica", "Panama Win", 1650],
      ["USA vs Mexico", "Over 2.5 Goals", 1500],
      ["Canada vs Honduras", "Canada Win", 1400],
    ]);
  });

  it("falls back to labelled-unavailable legs for an older parlay", () => {
    const legs = parlayDetailLegs(ticket, [{ id: "102", homeTeam: "USA", awayTeam: "Mexico" }]);
    expect(legs).toHaveLength(3);
    expect(legs.every((leg) => leg.selection === "Selection details unavailable")).toBe(true);
    expect(legs[1].matchLabel).toBe("USA vs Mexico");
  });
});

describe("bet history parlay legs", () => {
  it("carries the recorded legs into the details flow, and none for an older parlay", () => {
    const entries = buildBetHistoryEntries({
      active: { singles: [], parlays: [] },
      finished: {
        singles: [],
        parlays: [
          { ...ticket, stake: 1_000_000n, potentialPayout: 3_460_000n, status: "lost", legDetails: parseParlayLegDetails(wireLegs) },
          { ...ticket, ticketId: "7", stake: 1_000_000n, potentialPayout: 3_460_000n, status: "lost" },
        ],
      },
    });
    expect(entries[0].legs?.map((leg) => leg.selection)).toEqual(["Panama Win", "Over 2.5 Goals", "Canada Win"]);
    expect(entries[1].legs).toBeUndefined();
  });
});

describe("parseParlayLegDetails with the client's quoted integers", () => {
  it("reads odds that arrive as numeric strings (preserveIntegerFields)", () => {
    const quoted = wireLegs.map((leg) => ({ ...leg, odds: String(leg.odds) }));
    expect(parseParlayLegDetails(quoted)?.map((leg) => leg.odds)).toEqual([1650, 1500, 1400]);
  });

  it("still rejects a leg whose odds are not a price at all", () => {
    expect(parseParlayLegDetails([{ ...wireLegs[0], odds: "abc" }])).toBeUndefined();
    expect(parseParlayLegDetails([{ ...wireLegs[0], odds: "" }])).toBeUndefined();
  });
});

describe("signedParlayOdds", () => {
  const legs = [{ odds: 3550 }, { odds: 1400 }, { odds: 1730 }]; // 3.55 x 1.40 x 1.73 = 8.5981

  it("restores the 3dp price the API rounded to 2dp", () => {
    expect(signedParlayOdds(8600, legs)).toBe(8598);
  });

  it("rounds down once at the end, not per leg", () => {
    // 2.07 x 1.73 x 2.14 = 7.663 (7.6636): per-leg truncation would land lower
    expect(signedParlayOdds(7660, [{ odds: 2070 }, { odds: 1730 }, { odds: 2140 }])).toBe(7663);
  });

  it("keeps the API figure when the legs disagree with it beyond rounding", () => {
    expect(signedParlayOdds(12000, legs)).toBe(12000);
  });

  it("keeps the API figure when there are no usable legs", () => {
    expect(signedParlayOdds(8600, undefined)).toBe(8600);
    expect(signedParlayOdds(8600, [{ odds: 1500 }])).toBe(8600);
  });
});

describe("normalizeRiskEngineBets on a payload as the client sees it", () => {
  // `request()` quotes integer `odds`, `matchIds` and `ticketId`, so every number below is a string.
  const payload = {
    active: {
      singles: [],
      parlays: [
        {
          ticketId: "108033363805",
          match: "3-Leg Parlay",
          legs: 3,
          odds: "63300",
          stake: 10,
          potentialPayout: 632.99,
          status: "pending",
          matchIds: ["1", "2", "3"],
          legDetails: [
            { matchId: "1", match: "AS Roma vs Slovan Bratislava", selection: "Slovan Bratislava Win", odds: "18310", status: "pending" },
            { matchId: "2", match: "Kyoto Sanga vs Kashima", selection: "Kashima Win", odds: "1910", status: "pending" },
            { matchId: "3", match: "Fagiano Okayama vs Mito Hollyhock", selection: "Fagiano Okayama Win", odds: "1810", status: "pending" },
          ],
        },
      ],
    },
    finished: { singles: [], parlays: [] },
  };

  it("keeps the legs and shows the exact combined odds instead of the API's 2dp rounding", () => {
    const [parlay] = normalizeRiskEngineBets(payload as never).active.parlays;
    expect(parlay.legDetails).toHaveLength(3);
    expect(parlay.legDetails?.[0]).toMatchObject({ selection: "Slovan Bratislava Win", odds: 18310 });
    expect(parlay.odds).toBe(63299); // 18.31 x 1.91 x 1.81 = 63.2995, not the API's 63.30
  });
});
