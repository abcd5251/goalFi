import { describe, expect, it } from "vitest";
import {
  formatKickoffTime,
  formatTimezoneOffsetLabel,
  toDateParam,
} from "@/lib/timeUtils";

// 2026-06-27T21:00:00Z — evening in Europe, already the next day in Bangkok.
const KICKOFF = 1782594000;
const KICKOFF_DATE = new Date(KICKOFF * 1000);

/** Uncached oracle: what a freshly constructed formatter produces. */
const expectedTime = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(KICKOFF_DATE);

describe("timezone formatting", () => {
  it("formats a kickoff in each requested timezone", () => {
    expect(formatKickoffTime(KICKOFF, "Asia/Bangkok")).toBe(expectedTime("Asia/Bangkok"));
    expect(formatKickoffTime(KICKOFF, "America/New_York")).toBe(expectedTime("America/New_York"));
    expect(formatKickoffTime(KICKOFF, "UTC")).toBe(expectedTime("UTC"));
  });

  it("does not leak a formatter between timezones", () => {
    const bangkok = formatKickoffTime(KICKOFF, "Asia/Bangkok");
    formatKickoffTime(KICKOFF, "America/New_York");

    expect(formatKickoffTime(KICKOFF, "Asia/Bangkok")).toBe(bangkok);
    expect(bangkok).not.toBe(formatKickoffTime(KICKOFF, "America/New_York"));
  });

  it("keeps UTC-offset strings on the manual path", () => {
    expect(formatKickoffTime(KICKOFF, "UTC+7")).toBe(expectedTime("Asia/Bangkok"));
    expect(formatKickoffTime(KICKOFF, "UTC+7")).toBe(expectedTime("Asia/Bangkok"));
  });

  it("labels the UTC offset per timezone", () => {
    expect(formatTimezoneOffsetLabel(KICKOFF, "Asia/Bangkok")).toBe("UTC +7");
    expect(formatTimezoneOffsetLabel(KICKOFF, "America/New_York")).toBe("UTC -4");
    expect(formatTimezoneOffsetLabel(KICKOFF, "Asia/Bangkok")).toBe("UTC +7");
  });

  it("rolls the date param over per timezone", () => {
    expect(toDateParam(KICKOFF_DATE, "Asia/Bangkok")).toBe("2026-06-28");
    expect(toDateParam(KICKOFF_DATE, "America/New_York")).toBe("2026-06-27");
    expect(toDateParam(KICKOFF_DATE, "Asia/Bangkok")).toBe("2026-06-28");
  });
});
