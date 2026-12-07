import { describe, expect, it } from "vitest";
import { resolveBetMarketContext } from "@/lib/betMarketContext";
import type { Match } from "@/types/domain";

const match = (id: string, homeTeam: string, awayTeam: string) =>
  ({ id, homeTeam, awayTeam }) as unknown as Match;

const MATCHES = [match("1", "Arsenal", "Chelsea"), match("2", "Real Madrid", "Atlético Madrid")];

describe("resolveBetMarketContext", () => {
  it("prefers the stored match's team names over the label", () => {
    expect(resolveBetMarketContext("2", "Wrong vs Label", MATCHES)).toEqual({
      homeTeam: "Real Madrid",
      awayTeam: "Atlético Madrid",
    });
  });

  it("matches ids exactly, not by prefix or number", () => {
    expect(resolveBetMarketContext("12", "Spurs vs Fulham", MATCHES)).toEqual({ homeTeam: "Spurs", awayTeam: "Fulham" });
  });

  it("falls back to splitting `Home vs Away` in any case, with or without a dot", () => {
    for (const label of ["Spurs vs Fulham", "Spurs VS Fulham", "Spurs vs. Fulham", "Spurs Vs.  Fulham"]) {
      expect(resolveBetMarketContext("x", label, [])).toEqual({ homeTeam: "Spurs", awayTeam: "Fulham" });
    }
  });

  it("keeps multi-word names and does not split on `vs` inside a word", () => {
    expect(resolveBetMarketContext("x", "Inverness Caledonian vs Paris Saint-Germain", [])).toEqual({
      homeTeam: "Inverness Caledonian",
      awayTeam: "Paris Saint-Germain",
    });
    expect(resolveBetMarketContext("x", "Kvsk vs Avs", [])).toEqual({ homeTeam: "Kvsk", awayTeam: "Avs" });
  });

  it("leaves the away team undefined when the label has no separator", () => {
    expect(resolveBetMarketContext("x", "Arsenal", [])).toEqual({ homeTeam: "Arsenal", awayTeam: undefined });
    expect(resolveBetMarketContext("x", "", [])).toEqual({ homeTeam: "", awayTeam: undefined });
  });
});
