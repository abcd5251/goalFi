import { describe, expect, it } from "vitest";
import { adaptTimeline, timelineEventType } from "./MatchOverview";
import type { MatchTimelineEvent, MatchTimelineResponse } from "@/lib/api";
import timelineFixture from "@/pages/__fixtures__/matchTimeline.json";

const event = (p: Partial<MatchTimelineEvent>): MatchTimelineEvent => ({
  id: "1:1:-:1:1:Goal:Normal Goal",
  min: "1'",
  icon: "⚽",
  text: "Goal — A. Player (Team)",
  side: "home",
  type: "goal",
  ...p,
});

describe("timelineEventType", () => {
  it("maps a scored goal", () => {
    expect(timelineEventType(event({}))).toBe("goal");
  });

  it("maps a penalty goal as a goal", () => {
    expect(
      timelineEventType(event({ text: "Penalty goal — A. Player (Team)" })),
    ).toBe("goal");
  });

  // The API sends missed penalties with type "goal"; drawing a soccer ball for
  // them would claim the opposite of what happened.
  it("distinguishes a missed penalty from a goal", () => {
    expect(
      timelineEventType(event({ icon: "❌", text: "Missed penalty — A. Player (Team)" })),
    ).toBe("missed-pen");
  });

  it("distinguishes an own goal from a goal", () => {
    expect(
      timelineEventType(event({ text: "Own goal — A. Player (Team)" })),
    ).toBe("own-goal");
  });

  it("reads the card colour off the API field", () => {
    expect(timelineEventType(event({ type: "card", icon: "🟨", card: "yellow", text: "Yellow card — A. Player (Team)" }))).toBe("yellow");
    expect(timelineEventType(event({ type: "card", icon: "🟥", card: "red", text: "Red card — A. Player (Team)" }))).toBe("red");
  });

  // A booking in a "Lincoln Red Imps FC" or "Red Bull Salzburg" fixture used to
  // match "red" in the text and render as a sending-off.
  it("ignores a team name containing 'red'", () => {
    expect(
      timelineEventType(event({ type: "card", icon: "🟨", card: "yellow", text: "Yellow card — B. Lopes (Lincoln Red Imps FC)" })),
    ).toBe("yellow");
  });

  it("falls back to the icon on cached responses without the card field", () => {
    expect(timelineEventType(event({ type: "card", icon: "🟨", text: "Yellow card — Y. Flahi Idrissi (Lincoln Red Imps FC)" }))).toBe("yellow");
    expect(timelineEventType(event({ type: "card", icon: "🟥", text: "Red card — A. Player (Team)" }))).toBe("red");
  });

  it("treats a second yellow as a red", () => {
    expect(
      timelineEventType(event({ type: "card", icon: "🟥", card: "second-yellow", text: "Second yellow card — A. Player (Team)" })),
    ).toBe("red");
  });

  it("maps substitutions and VAR", () => {
    expect(timelineEventType(event({ type: "subst", icon: "🔄", text: "A ⇢ B (Team)" }))).toBe("sub");
    expect(timelineEventType(event({ type: "var", icon: "📺", text: "VAR — Goal cancelled" }))).toBe("var");
  });

  it("maps an unrecognised event to a neutral marker instead of VAR", () => {
    expect(timelineEventType(event({ type: "other", icon: "•", text: "Something happened" }))).toBe("other");
  });
});

describe("adaptTimeline", () => {
  it("returns an empty list when the response is missing or empty", () => {
    expect(adaptTimeline(undefined)).toEqual([]);
    expect(adaptTimeline({ events: [] })).toEqual([]);
  });

  it("preserves id, minute, side and text", () => {
    const [adapted] = adaptTimeline({ events: [event({ min: "45+2'", side: "away" })] });
    expect(adapted).toEqual({
      id: "1:1:-:1:1:Goal:Normal Goal",
      minute: "45+2'",
      side: "away",
      type: "goal",
      primary: "Goal — A. Player (Team)",
    });
  });

  it("adapts a real captured payload", () => {
    const events = adaptTimeline(timelineFixture as MatchTimelineResponse);
    expect(events.length).toBe((timelineFixture as MatchTimelineResponse).events.length);
    expect(events.every((e) => e.id && e.minute && e.primary)).toBe(true);
    // Nothing should fall through to the neutral marker for known event types.
    expect(events.some((e) => e.type === "other")).toBe(false);
    expect(events.map((e) => e.type)).toContain("goal");
    expect(events.map((e) => e.type)).toContain("yellow");
    expect(events.map((e) => e.type)).toContain("red");
    expect(events.map((e) => e.type)).toContain("sub");
  });
});
