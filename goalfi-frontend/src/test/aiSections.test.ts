import { describe, expect, it } from "vitest";
import { adaptBriefing } from "@/components/match/MatchOverview";
import type { MatchBriefingResponse } from "@/lib/api";
import type { Match } from "@/types/domain";

/**
 * The AI sections are split by responsibility: /ai-recommend is the betting read (a pick,
 * the conviction band behind it and a rationale), /briefing is editorial copy with no odds
 * and no selection, and `aiSummary` is the Analysis-tab read. What is pinned here is the
 * frontend's half: that a preview which degraded to excerpt-only still renders, and that
 * the preview never carries a bet.
 */

const match = { homeTeam: "Deportivo La Coruna", awayTeam: "Elche" } as Match;

const briefing = (over: Partial<MatchBriefingResponse> = {}): MatchBriefingResponse => ({
  matchId: "1321001",
  status: "ready",
  headline: "Deportivo chase a fourth straight home win",
  excerpt: "Deportivo arrive ninth on 34 points.",
  body: "One.\n\nTwo.\n\nThree.",
  imageUrl: null,
  generatedAt: "2026-07-11T08:00:00.000Z",
  ...over,
});

describe("AI GoalFi Official preview", () => {
  it("renders the editorial headline and excerpt", () => {
    expect(adaptBriefing(briefing(), match)).toMatchObject({
      title: "Deportivo chase a fourth straight home win",
      body: "Deportivo arrive ninth on 34 points.",
      fullBody: "One.\n\nTwo.\n\nThree.",
    });
  });

  // Generation degrades to excerpt-only when the model's JSON won't parse. Every scored
  // fixture gets a preview now, so dropping the card on a null headline loses real copy.
  it("stands in the matchup when the headline degraded to null", () => {
    const post = adaptBriefing(briefing({ headline: null, body: null }), match);
    expect(post?.title).toBe("Deportivo La Coruna vs Elche");
    expect(post?.body).toBe("Deportivo arrive ninth on 34 points.");
  });

  it("hides the card while generation is pending or unavailable", () => {
    expect(adaptBriefing(briefing({ status: "pending" }), match)).toBeNull();
    expect(adaptBriefing(briefing({ status: "unavailable" }), match)).toBeNull();
    expect(adaptBriefing(undefined, match)).toBeNull();
  });

  it("has nothing bettable to render — no selection, no odds", () => {
    const post = adaptBriefing(briefing(), match);
    expect(Object.keys(post ?? {})).toEqual(["title", "body", "fullBody", "image"]);
  });

  it("drops a preview with neither headline nor excerpt", () => {
    expect(adaptBriefing(briefing({ headline: null, excerpt: null, body: null }), match)).toBeNull();
  });
});

