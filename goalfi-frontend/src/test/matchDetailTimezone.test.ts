import { afterEach, describe, expect, it, vi } from "vitest";
import { getMatchData } from "@/lib/api";

// The backend 400s on anything but an IANA timezone. The store's default preference is "auto",
// which made every match opened from outside the day's list fail with "Couldn't load this match".
const rawMatch = { id: "1", homeTeam: "A", awayTeam: "B", markets: {}, odds: {}, status: {} };

const calledTimezone = async (timezone?: string) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(rawMatch), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await getMatchData("1", timezone);
  const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
  return new URL(url, "https://x.test").searchParams.get("timezone");
};

describe("getMatchData timezone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;

  it.each(["auto", "Local", "", undefined])("never sends %j to the backend", async (tz) => {
    expect(await calledTimezone(tz)).toBe(device);
  });

  it("passes a real IANA zone through", async () => {
    expect(await calledTimezone("Europe/Rome")).toBe("Europe/Rome");
  });
});

describe("opening a match with the app's own default settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Mirrors Match.tsx: `getMatchData(matchId, useAppStore(s => s.preferredTimezone))`. Reading the
  // store's real default (not a hand-typed "auto") means a future default that the backend rejects
  // fails here, before it reaches a phone.
  it("sends a timezone Intl and the backend can both parse", async () => {
    const { useAppStore } = await import("@/store/useAppStore");
    const sent = await calledTimezone(useAppStore.getState().preferredTimezone);
    expect(sent).toBeTruthy();
    expect(() => new Intl.DateTimeFormat("en", { timeZone: sent! })).not.toThrow();
    expect(sent).not.toMatch(/^(auto|Local)$/i);
  });

  it.each([
    "UTC", "Europe/Paris", "Africa/Cairo", "Europe/Moscow", "Asia/Kolkata", "Asia/Bangkok", "Asia/Singapore",
    "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland", "America/New_York", "America/Chicago", "America/Los_Angeles",
  ])("keeps the Profile picker's %s", async (tz) => {
    expect(await calledTimezone(tz)).toBe(tz);
  });
});
