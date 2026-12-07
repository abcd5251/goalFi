import { describe, it, expect } from "vitest";
import { formatTransferTimestamp } from "@/lib/timeUtils";

/**
 * One rule for both card statuses: under 24h old reads as relative age, anything older
 * reads as a date. Confirmed cards carry the deal date and so almost always land on the
 * date branch; rumors carry the newest article's publish time and almost always land on
 * the relative branch. Nothing here keys off `status` — the age decides.
 */
describe("formatTransferTimestamp", () => {
  const now = Date.parse("2026-09-02T12:00:00.000Z");

  it("reads an hours-old timestamp as relative age", () => {
    expect(formatTransferTimestamp("2026-09-02T09:00:00.000Z", now)).toBe("3h ago");
  });

  it("keeps minute precision under an hour", () => {
    expect(formatTransferTimestamp("2026-09-02T11:20:00.000Z", now)).toBe("40m ago");
  });

  it("collapses the last minute to 'just now'", () => {
    expect(formatTransferTimestamp("2026-09-02T11:59:30.000Z", now)).toBe("just now");
  });

  it("stays relative right up to the 24h boundary", () => {
    expect(formatTransferTimestamp("2026-09-01T12:00:01.000Z", now)).toBe("23h ago");
  });

  it("switches to a date at 24h", () => {
    expect(formatTransferTimestamp("2026-09-01T12:00:00.000Z", now)).toBe("Sep 1");
  });

  it("formats an older deal date as a date", () => {
    expect(formatTransferTimestamp("2026-08-28T00:00:00.000Z", now)).toBe("Aug 28");
  });

  /**
   * A rumor whose newest article is timestamped a few seconds ahead of us must not
   * render "-1m ago"; clock skew is not news.
   */
  it("treats a future timestamp as just now", () => {
    expect(formatTransferTimestamp("2026-09-02T12:00:30.000Z", now)).toBe("just now");
  });

  /** `lastReportedAt` can be absent, and the card hides the slot rather than filling it. */
  it("returns an empty string for a missing or unparseable timestamp", () => {
    expect(formatTransferTimestamp(null, now)).toBe("");
    expect(formatTransferTimestamp(undefined, now)).toBe("");
    expect(formatTransferTimestamp("not a date", now)).toBe("");
  });
});
