import { describe, expect, it } from "vitest";
import { getMatchStatusInfo } from "@/lib/timeUtils";

describe("getMatchStatusInfo footer for a scheduled match", () => {
  const status = { short: "NS", long: "Not Started" } as never;
  it("does not say Bets Closed while betting is still open", () => {
    const info = getMatchStatusInfo({ status, kickoffUtc: Math.floor(Date.now() / 1000) + 30 * 3600 });
    expect(info.isClosed).toBe(false);
    expect(info.footer).toBe("Betting Open");
  });
  it("says Bets Closed once kickoff has passed", () => {
    const info = getMatchStatusInfo({ status, kickoffUtc: Math.floor(Date.now() / 1000) - 60 });
    expect(info.isClosed).toBe(true);
    expect(info.footer).toBe("Bets Closed");
  });
});
