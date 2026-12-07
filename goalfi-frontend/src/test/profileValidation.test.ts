import { describe, expect, it } from "vitest";
import { parseProfileResponse, profileSchemas } from "@/lib/profileValidation";

describe("profile API response validation", () => {
  it("accepts and normalizes a complete risk-engine wallet response", () => {
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      success: true,
      wallet: "0x1111111111111111111111111111111111111111",
      availableCash: 12.5,
      portfolio: { totalValue: "20.00", totalWon: "3.00", pnl: "1.00" },
      activeBets: { totalValue: "2.50", count: 1 },
      vault: { currentValue: "5.00", totalShares: "4.00", sharePrice: "1.25" },
      vaultHealth: { globalTvl: "1000", safetyMeter: "99%", activeNav: "1.25", smoothingBuffer: "40" },
    }, "GET /profile/wallet/0x111");

    expect(result.availableCash).toBe("12.5");
    expect(result.vault.sharePrice).toBe("1.25");
    expect(result.vaultHealth.safetyMeter).toBe("99%");
  });

  it("normalizes the zero-fee withdrawal queue (V5 atomic vault)", () => {
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      wallet: "0x1111111111111111111111111111111111111111",
      availableCash: "12.5",
      availableBalance: 30,
      frozenTotal: "10",
      withdrawals: [
        { id: 42, amount: 10, releaseAt: "2026-07-09T00:00:00.000Z", secondsRemaining: 3600, status: "PENDING", cancellable: true },
        { id: "43", amount: "5.5", releaseAt: "2026-07-08T00:00:00.000Z", status: "RELEASING", cancellable: false },
      ],
      recentWithdrawals: [
        { id: "44", amount: "550.00", status: "COMPLETED", completedAt: "2026-07-08T19:16:02.857Z", txHash: "0xabc" },
        { id: "45", amount: 3750, status: "CANCELLED", completedAt: "2026-07-08T19:15:02.948Z", txHash: null },
      ],
      portfolio: { totalValue: "20.00", totalWon: "3.00", pnl: "1.00" },
      activeBets: { totalValue: "2.50", count: 1 },
      vault: { currentValue: "5.00", totalShares: "4.00", sharePrice: "1.25" },
      vaultHealth: { globalTvl: "1000", safetyMeter: "99%", activeNav: "1.25", smoothingBuffer: "40" },
    }, "GET /profile/wallet/0x111");

    // Both queues are optional on the schema; default them so the assertions below
    // stay non-optional reads. A missing queue still fails the length assertions.
    const { withdrawals = [], recentWithdrawals = [] } = result;

    expect(result.availableBalance).toBe("30");
    expect(result.frozenTotal).toBe("10");
    expect(withdrawals).toHaveLength(2);
    expect(withdrawals[0]).toMatchObject({ id: "42", amount: "10", status: "PENDING", cancellable: true });
    expect(withdrawals[1]).toMatchObject({ id: "43", status: "RELEASING", cancellable: false, secondsRemaining: 0 });
    expect(recentWithdrawals).toHaveLength(2);
    expect(recentWithdrawals[0]).toMatchObject({ id: "44", amount: "550.00", status: "COMPLETED" });
    expect(recentWithdrawals[1]).toMatchObject({ id: "45", amount: "3750", status: "CANCELLED", txHash: null });
  });

  it("defaults the withdrawal queue fields when the backend omits them", () => {
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      wallet: "0x1111111111111111111111111111111111111111",
      availableCash: "12.5",
      portfolio: { totalValue: "20.00", totalWon: "3.00", pnl: "1.00" },
      activeBets: { totalValue: "2.50", count: 1 },
      vault: { currentValue: "5.00", totalShares: "4.00", sharePrice: "1.25" },
      vaultHealth: { globalTvl: "1000", safetyMeter: "99%", activeNav: "1.25", smoothingBuffer: "40" },
    }, "GET /profile/wallet/0x111");

    expect(result.availableBalance).toBe("0");
    expect(result.frozenTotal).toBe("0");
    expect(result.withdrawals).toEqual([]);
    expect(result.recentWithdrawals).toEqual([]);
  });

  it("returns an endpoint-specific error for a partial wallet response", () => {
    expect(() => parseProfileResponse(
      profileSchemas.riskWallet,
      { success: true, wallet: "0x111", availableCash: "1.00" },
      "GET /profile/wallet/0x111",
    )).toThrow(/Invalid response from GET \/profile\/wallet\/0x111: portfolio: Required/);
  });

  it("rejects a malformed optional collection before React receives it", () => {
    expect(() => parseProfileResponse(
      profileSchemas.quests,
      { quests: null },
      "GET /api/v1/profile/quests",
    )).toThrow(/quests: Expected array, received null/);
  });

  it("identifies the exact malformed bet and field", () => {
    expect(() => parseProfileResponse(profileSchemas.riskBets, {
      active: { singles: [{ ticketId: "7", odds: "2.1" }], parlays: [] },
      finished: { singles: [], parlays: [] },
    }, "GET /profile/bets/0x111")).toThrow(
      /active\.singles\.0\.stake: Expected stake or amount/,
    );
  });

  it("accepts profile overview with nullable auth fields (cold-start response)", () => {
    const result = parseProfileResponse(profileSchemas.overview, {
      profile: { displayName: "Test", walletAddress: "0x123", badge: null, rankLabel: null, progressToNextTierPct: null },
      wallet: { usdcAvailable: 10, roiPct: null },
      social: { followers: 0, following: 0 },
    }, "GET /api/v1/profile/overview");

    expect(result.profile.badge).toBe("");
    expect(result.profile.rankLabel).toBe("");
    expect(result.profile.progressToNextTierPct).toBe(0);
    expect(result.wallet.roiPct).toBe(0);
  });
});

describe("vaultHealth — V6.3 protection tier fields", () => {
  const base = {
    wallet: "0x1111111111111111111111111111111111111111",
    availableCash: "0",
    portfolio: { totalValue: "0", totalWon: "0", pnl: "0" },
    activeBets: { totalValue: "0", count: 0 },
    vault: { currentValue: "0", totalShares: "0", sharePrice: "1.00" },
  };

  it("accepts the new protectionLevel / reserveRatioBps / tValueBps fields", () => {
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      ...base,
      vaultHealth: {
        globalTvl: "1000",
        safetyMeter: "0.23%",
        activeNav: "1.00",
        smoothingBuffer: "0.00",
        protectionLevel: "Highest Protection",
        reserveRatioBps: 23,
        tValueBps: 1500,
      },
    }, "GET /profile/wallet/0x111");

    expect(result.vaultHealth.protectionLevel).toBe("Highest Protection");
    expect(result.vaultHealth.reserveRatioBps).toBe(23);
    expect(result.vaultHealth.tValueBps).toBe(1500);
  });

  it("parses a payload with no smoothingBuffer at all (Yield Buffer removed)", () => {
    // The engine stops sending smoothingBuffer once the Yield Buffer is gone. A required
    // field would have failed the entire profile payload — every tile, not just the buffer.
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      ...base,
      vaultHealth: {
        globalTvl: "1000",
        safetyMeter: "42%",
        activeNav: "1.07",
        protectionLevel: "Standard",
        reserveRatioBps: 4200,
      },
    }, "GET /profile/wallet/0x111");

    expect(result.vaultHealth.smoothingBuffer).toBeUndefined();
    expect(result.vaultHealth.activeNav).toBe("1.07");
    expect(result.vaultHealth.protectionLevel).toBe("Standard");
  });

  it("still parses a pre-V6.3 payload that omits them", () => {
    // A backend that hasn't been upgraded must not fail the whole profile.
    const result = parseProfileResponse(profileSchemas.riskWallet, {
      ...base,
      vaultHealth: { globalTvl: "1000", safetyMeter: "99%", activeNav: "1.25", smoothingBuffer: "40" },
    }, "GET /profile/wallet/0x111");

    expect(result.vaultHealth.protectionLevel).toBeUndefined();
    expect(result.vaultHealth.reserveRatioBps).toBeUndefined();
  });
});

describe("vault — the retired APR fields (api-issues #2)", () => {
  const payload = (vault: Record<string, unknown>) => ({
    wallet: "0x1111111111111111111111111111111111111111",
    availableCash: "0",
    portfolio: { totalValue: "0", totalWon: "0", pnl: "0" },
    activeBets: { totalValue: "0", count: 0 },
    vault: { currentValue: "5.00", totalShares: "4.00", sharePrice: "1.25", ...vault },
    vaultHealth: { globalTvl: "1000", safetyMeter: "99%", activeNav: "1.25" },
  });

  it("parses a vault payload with no estApy at all", () => {
    // The regression that mattered: `estApy` was REQUIRED, so the engine dropping it would have
    // failed the entire profile payload — every tile on the page, not just the retired one.
    const result = parseProfileResponse(profileSchemas.riskWallet, payload({}), "GET /profile/wallet/0x111");

    expect(result.vault.sharePrice).toBe("1.25");
    expect(result.vault.currentValue).toBe("5.00");
  });

  it("still parses an older engine that sends estApy / estApyBoosted / rewardApr, and strips them", () => {
    const result = parseProfileResponse(
      profileSchemas.riskWallet,
      payload({ estApy: "0.00", estApyBoosted: "0.00", rewardApr: "0.00" }),
      "GET /profile/wallet/0x111",
    );

    expect(result.vault).not.toHaveProperty("estApy");
    expect(result.vault).not.toHaveProperty("estApyBoosted");
    expect(result.vault).not.toHaveProperty("rewardApr");
    expect(result.vault.sharePrice).toBe("1.25");
  });
});
