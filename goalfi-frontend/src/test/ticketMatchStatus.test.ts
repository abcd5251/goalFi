import { describe, expect, it } from "vitest";
import { parlayMatchStatusLabel, parseTicketMatchStatus, ticketMatchStatusLabel, withMatchResultStatus } from "@/lib/ticketMatchStatus";

const status = (short: string, isLive = false, elapsed: number | null = null) => ({ short, long: "", elapsed, isLive });

describe("ticketMatchStatusLabel", () => {
  it("reads a live match as in play with the minute, even though the bet is pending", () => {
    expect(ticketMatchStatusLabel(status("2H", true, 67))).toEqual({ label: "In play 67'", tone: "lime" });
  });
  it("maps the terminal and pre-match codes", () => {
    expect(ticketMatchStatusLabel(status("NS"))?.label).toBe("Not started yet");
    expect(ticketMatchStatusLabel(status("TBD"))?.label).toBe("Not started yet");
    expect(ticketMatchStatusLabel(status("PEN"))?.label).toBe("Finished");
    expect(ticketMatchStatusLabel(status("PST"))?.label).toBe("Postponed – waiting");
    expect(ticketMatchStatusLabel(status("ABD"))?.label).toBe("Abandoned – waiting");
    expect(ticketMatchStatusLabel(status("CANC"))?.label).toBe("Cancelled");
  });
  it("returns undefined when absent so callers keep their fallback", () => {
    expect(ticketMatchStatusLabel(undefined)).toBeUndefined();
    expect(parseTicketMatchStatus(null)).toBeUndefined();
  });
});

describe("refund window (#40)", () => {
  const withResult = (short: string, resultStatus: string) => ({ ...status(short), resultStatus });

  it("never says Refunded before the window passes: postponed/suspended read as waiting", () => {
    expect(ticketMatchStatusLabel(withResult("PST", "non_standard"))?.label).toBe("Postponed – waiting");
    expect(ticketMatchStatusLabel(withResult("SUSP", "non_standard"))?.label).toBe("Suspended – waiting");
    expect(ticketMatchStatusLabel(withResult("XYZ", "non_standard"))?.label).toBe("Match postponed/suspended – waiting");
  });

  it("says Refund in progress once the backend calls refund, until the bet itself is refunded", () => {
    expect(ticketMatchStatusLabel(withResult("CANC", "refund"))?.label).toBe("Refund in progress");
    expect(ticketMatchStatusLabel(withResult("PST", "refund"), { betStatus: "pending" })?.label).toBe("Refund in progress");
    expect(ticketMatchStatusLabel(withResult("CANC", "refund"), { betStatus: "refunded" })?.label).toBe("Cancelled");
  });

  it("does not show a refund on a parlay leg (dropped and repriced automatically)", () => {
    expect(parlayMatchStatusLabel([withResult("CANC", "refund")])?.label).toBe("Cancelled");
  });

  it("borrows regularTimeResultStatus from the match, where matches-api serves it", () => {
    const merged = withMatchResultStatus(status("PST"), { regularTimeResultStatus: "refund" });
    expect(ticketMatchStatusLabel(merged, { betStatus: "pending" })?.label).toBe("Refund in progress");
    expect(withMatchResultStatus(status("PST"), undefined)?.resultStatus).toBeUndefined();
  });

  it("reads regularTimeResultStatus from the status or from the bet that carries it", () => {
    expect(parseTicketMatchStatus({ short: "PST", regularTimeResultStatus: "non_standard" })?.resultStatus).toBe("non_standard");
    expect(parseTicketMatchStatus({ short: "PST" }, { regularTimeResultStatus: "REFUND" })?.resultStatus).toBe("refund");
    expect(parseTicketMatchStatus({ short: "PST" })?.resultStatus).toBeUndefined();
  });
});

describe("parlayMatchStatusLabel", () => {
  it("is in play when any leg is live", () => {
    expect(parlayMatchStatusLabel([status("NS"), status("1H", true, 12)])?.label).toBe("In play 12'");
  });
  it("falls back when a leg's fixture is not on record", () => {
    expect(parlayMatchStatusLabel([status("NS"), undefined])).toBeUndefined();
  });
});
