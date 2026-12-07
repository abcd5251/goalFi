import { describe, expect, it, vi } from "vitest";
import { describePaymasterPolicyError, diagnoseFailedCalls } from "@/lib/cdpDiagnostics";
import { ERC20_ABI } from "@/config/vault";

type SimClient = NonNullable<Parameters<typeof diagnoseFailedCalls>[0]>;
const client = (simulateCalls: () => Promise<unknown>) => ({ simulateCalls }) as unknown as SimClient;

vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));

const account = "0x3333333333333333333333333333333333333333" as const;
const usdc = "0x4444444444444444444444444444444444444444" as const;
const call = { address: usdc, abi: ERC20_ABI, functionName: "approve", args: [account, 1n] };

describe("diagnoseFailedCalls", () => {
  it("names the first reverting call and its reason", async () => {
    const simulateCalls = vi.fn(async () => ({
      results: [{ status: "success" }, { status: "failure", error: new Error("BetExpired") }],
    }));
    const out = await diagnoseFailedCalls(client(simulateCalls), account, [call, { ...call, functionName: "approve" }]);
    expect(out).toMatchObject({ callIndex: 1, functionName: "approve", reason: "BetExpired" });
  });

  it("is null when nothing reverts, the RPC cannot simulate, or there is no client", async () => {
    expect(await diagnoseFailedCalls(client(async () => ({ results: [{ status: "success" }] })), account, [call])).toBeNull();
    expect(await diagnoseFailedCalls(client(async () => { throw new Error("method not found"); }), account, [call])).toBeNull();
    expect(await diagnoseFailedCalls(undefined, account, [call])).toBeNull();
  });
});

describe("describePaymasterPolicyError", () => {
  it("names the address the allowlist refused", () => {
    const msg = describePaymasterPolicyError(new Error("request denied - policy rejected: called address not in allowlist: 0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C"));
    expect(msg).toContain("0x3eCAF8258b41D35F15E8a1EafC690116B011cf1C");
    expect(msg).toContain("allowlist");
  });
  it("ignores unrelated errors", () => {
    expect(describePaymasterPolicyError(new Error("useroperation reverted: execution reverted"))).toBeNull();
  });
});

import { describeBundlerFailure } from "@/lib/cdpDiagnostics";
describe("describeBundlerFailure", () => {
  it("hides the raw bundler line", () => {
    const msg = describeBundlerFailure(new Error("failed to prepare calls: failed to estimate gas for user operation: useroperation reverted: execution reverted"));
    expect(msg).toMatch(/stake was not taken/);
    expect(msg).not.toMatch(/useroperation/i);
  });
  it("ignores other errors", () => {
    expect(describeBundlerFailure(new Error("User rejected"))).toBeNull();
  });
});
