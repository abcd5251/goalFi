import { describe, expect, it } from "vitest";
import { getBase64Decoder } from "@solana/kit";
import { getBetPlacedEventEncoder, getParlayPlacedEventEncoder } from "./client";
import { ERROR_NAMES, decodeBetEvents } from "./sdk";

const b64 = getBase64Decoder();
const A = "11111111111111111111111111111111";

describe("decodeBetEvents (simulation logs -> program verdict)", () => {
  it("reads BetPlaced and ParlayPlaced from Anchor `Program data:` lines and skips the rest", () => {
    const single = getBetPlacedEventEncoder().encode({
      user: A as never, bet: A as never, matchId: 7n, marketType: 0, selection: 2, line: 0, stake: 100_000_000n, odds: 2_370n,
      maxLossBefore: 149_100_000n, maxLossAfter: 136_100_000n, redLine: 5_000_000_000n, rebateBps: 12, payout: 237_320_000n,
    });
    const parlay = getParlayPlacedEventEncoder().encode({
      user: A as never, bet: A as never, legs: 3, stake: 10_000_000n, combinedOdds: 6_000n, payout: 60_000_000n,
      maxLossBefore: 1n, maxLossAfter: 2n, redLine: 3n,
    });
    const logs = [
      "Program 3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae invoke [1]",
      "Program log: Instruction: PlaceBet",
      `Program data: ${b64.decode(single)}`,
      "Program data: AAAAAAAAAAA=",
      `Program data: ${b64.decode(parlay)}`,
    ];
    expect(decodeBetEvents(logs)).toEqual([
      { kind: "single", payout: 237_320_000n, maxLossBefore: 149_100_000n, maxLossAfter: 136_100_000n, redLine: 5_000_000_000n, rebateBps: 12 },
      { kind: "parlay", payout: 60_000_000n, maxLossBefore: 1n, maxLossAfter: 2n, redLine: 3n, rebateBps: 0 },
    ]);
  });

  it("error name table follows lib.rs order", () => {
    expect(ERROR_NAMES[6009 - 6000]).toBe("OddsStale");
    expect(ERROR_NAMES[6014 - 6000]).toBe("RedLineExceeded");
    expect(ERROR_NAMES[6021 - 6000]).toBe("KickoffLocked");
  });
});
