import { describe, expect, it } from "vitest";
import type { YourApr } from "@/hooks/useYourApr";
import { yourAprStatusNote } from "@/lib/yourAprStatus";

const apr = (overrides: Partial<YourApr>): YourApr => ({
  status: null,
  yourApr: null,
  navReturn: null,
  dividendReturn: null,
  holdingDays: null,
  daysUntilLive: null,
  method: null,
  loading: false,
  unavailableReason: null,
  refresh: () => {},
  ...overrides,
});

describe("yourAprStatusNote", () => {
  it("shows nothing once the APR is live", () => {
    expect(yourAprStatusNote(apr({ status: "live", yourApr: 0.12 }))).toBeNull();
  });

  it("puts a failed request's reason ahead of any status", () => {
    const reason = "Your APR is unavailable right now.";
    expect(yourAprStatusNote(apr({ status: "live", unavailableReason: reason }))).toBe(reason);
    expect(yourAprStatusNote(apr({ status: "building", daysUntilLive: 3, unavailableReason: reason }))).toBe(reason);
  });

  it("counts down the building period with singular and plural days", () => {
    expect(yourAprStatusNote(apr({ status: "building", daysUntilLive: 5 }))).toBe(
      "Building your track record… 5 days left",
    );
    expect(yourAprStatusNote(apr({ status: "building", daysUntilLive: 1 }))).toBe(
      "Building your track record… 1 day left",
    );
  });

  it("drops the countdown when days left is unknown, zero or negative", () => {
    for (const daysUntilLive of [null, 0, -2]) {
      expect(yourAprStatusNote(apr({ status: "building", daysUntilLive }))).toBe("Building your track record…");
    }
  });

  it("explains the no-position and pending-deposit states", () => {
    expect(yourAprStatusNote(apr({ status: "no-position" }))).toBe("Add liquidity to start earning a return.");
    expect(yourAprStatusNote(apr({ status: "pending-deposit-data" }))).toMatch(/No on-chain deposit found for this wallet/);
  });

  it("shows Loading… only while a status-less request is in flight", () => {
    expect(yourAprStatusNote(apr({ status: null, loading: true }))).toBe("Loading…");
    expect(yourAprStatusNote(apr({ status: null, loading: false }))).toBeNull();
  });
});
