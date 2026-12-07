import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSmartWrite } from "@/hooks/useSmartWrite";

/**
 * What a player sees when a send fails. The CDP bundler reports every failure with one generic
 * line, so `write` must turn it into: a paymaster-policy sentence, the simulated revert reason,
 * or a plain "stake was not taken" line — never the raw bundler dump. The external-wallet (EOA)
 * fallback sends one call at a time and only surfaces wallet rejections when asked to.
 */
const SMART_ACCOUNT = "0x3333333333333333333333333333333333333333";
let smartAccounts: string[] = [SMART_ACCOUNT];
const sendUserOperation = vi.fn<(args: unknown) => Promise<void>>(async () => {});
const simulateCalls = vi.fn<(args: unknown) => Promise<unknown>>();
const writeContract = vi.fn();
const writeContractAsync = vi.fn<(args: unknown) => Promise<void>>(async () => {});
const captureException = vi.fn();

vi.mock("@sentry/react", () => ({ captureException: (...args: unknown[]) => captureException(...args) }));
vi.mock("wagmi", () => ({
  useWriteContract: () => ({ writeContract, writeContractAsync, data: undefined, isPending: false, error: null, reset: vi.fn() }),
  usePublicClient: () => ({ simulateCalls }),
  useWaitForTransactionReceipt: () => ({ isSuccess: false }),
}));
vi.mock("wagmi/chains", () => ({ baseSepolia: { id: 84532 } }));
vi.mock("@coinbase/cdp-hooks", () => ({
  useCurrentUser: () => ({ currentUser: { evmSmartAccounts: smartAccounts } }),
  useSendUserOperation: () => ({ sendUserOperation, data: undefined, status: "idle", error: null }),
}));

const setup = () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useSmartWrite(), { wrapper });
};

const TARGET = "0x4444444444444444444444444444444444444444" as const;
const call = {
  address: TARGET,
  abi: [{ type: "function", name: "ping", inputs: [], outputs: [], stateMutability: "nonpayable" }] as const,
  functionName: "ping",
  args: [],
};

const BUNDLER_LINE = "failed to prepare calls: failed to estimate gas for user operation: useroperation reverted: execution reverted";

beforeEach(() => {
  smartAccounts = [SMART_ACCOUNT];
  sendUserOperation.mockReset().mockResolvedValue(undefined);
  simulateCalls.mockReset();
  writeContract.mockReset();
  writeContractAsync.mockReset().mockResolvedValue(undefined);
  captureException.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("useSmartWrite via the smart account", () => {
  it("sends every call in one sponsored user operation, encoded, with zero value by default", async () => {
    const { result } = setup();
    await result.current.write([call, { ...call, value: 5n }]);

    expect(sendUserOperation).toHaveBeenCalledTimes(1);
    const op = sendUserOperation.mock.calls[0][0] as {
      evmSmartAccount: string;
      useCdpPaymaster: boolean;
      calls: Array<{ to: string; data: string; value: bigint }>;
    };
    expect(op.evmSmartAccount).toBe(SMART_ACCOUNT);
    expect(op.useCdpPaymaster).toBe(true);
    expect(op.calls).toHaveLength(2);
    expect(op.calls[0]).toMatchObject({ to: TARGET, value: 0n });
    expect(op.calls[0].data).toMatch(/^0x[0-9a-f]{8}$/); // selector only: ping() takes no args
    expect(op.calls[1].value).toBe(5n);
  });

  it("does nothing for an empty call list", async () => {
    const { result } = setup();
    await result.current.write([]);
    expect(sendUserOperation).not.toHaveBeenCalled();
    expect(writeContract).not.toHaveBeenCalled();
  });

  it("names a paymaster allowlist refusal without simulating", async () => {
    sendUserOperation.mockRejectedValue(new Error(`request denied - policy rejected: called address not in allowlist: ${TARGET}`));
    const { result } = setup();

    const err = await result.current.write(call).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("paymaster allowlist");
    expect((err as Error).message).toContain(TARGET);
    expect((err as Error & { cause?: unknown }).cause).toBeInstanceOf(Error);
    expect(simulateCalls).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it("names the simulated revert when the bundler only says 'reverted'", async () => {
    sendUserOperation.mockRejectedValue(new Error(BUNDLER_LINE));
    simulateCalls.mockResolvedValue({ results: [{ status: "failure", error: new Error("BetExpired") }] });
    const { result } = setup();

    await expect(result.current.write(call)).rejects.toThrow("ping would revert: BetExpired");
    expect(captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ tags: expect.objectContaining({ simulated: "revert-found", reverted_call: "ping" }) }),
    );
  });

  it("falls back to a plain sentence, never the bundler dump, when simulation finds nothing", async () => {
    sendUserOperation.mockRejectedValue(new Error(BUNDLER_LINE));
    simulateCalls.mockResolvedValue({ results: [{ status: "success" }] });
    const { result } = setup();

    const err = (await result.current.write(call).catch((e: unknown) => e)) as Error;
    expect(err.message).toMatch(/stake was not taken/i);
    expect(err.message).not.toMatch(/useroperation|estimate gas/i);
  });

  it("still gives the plain sentence when the simulation RPC itself fails", async () => {
    sendUserOperation.mockRejectedValue(new Error(BUNDLER_LINE));
    simulateCalls.mockRejectedValue(new Error("method not found"));
    const { result } = setup();
    await expect(result.current.write(call)).rejects.toThrow(/stake was not taken/i);
  });

  it("rethrows an unrecognised error untouched (e.g. the user closing the prompt)", async () => {
    const rejection = new Error("User rejected the request");
    sendUserOperation.mockRejectedValue(rejection);
    simulateCalls.mockResolvedValue({ results: [{ status: "success" }] });
    const { result } = setup();
    await expect(result.current.write(call)).rejects.toBe(rejection);
  });
});

describe("useSmartWrite via an external wallet (EOA)", () => {
  beforeEach(() => {
    smartAccounts = [];
  });

  it("sends a single call through wagmi without waiting for the wallet by default", async () => {
    const { result } = setup();
    await result.current.write(call);
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract.mock.calls[0][0]).toMatchObject({ address: TARGET, functionName: "ping", value: 0n });
    expect(writeContractAsync).not.toHaveBeenCalled();
    expect(sendUserOperation).not.toHaveBeenCalled();
  });

  it("awaits the wallet and propagates a rejection when awaitWallet is set", async () => {
    writeContractAsync.mockRejectedValue(new Error("User rejected"));
    const { result } = setup();
    await expect(result.current.write(call, { awaitWallet: true })).rejects.toThrow("User rejected");
    expect(writeContract).not.toHaveBeenCalled();
  });

  it("refuses a batch, since an EOA cannot send several calls atomically", async () => {
    const { result } = setup();
    await expect(result.current.write([call, call])).rejects.toThrow(/multiple calls/);
    expect(writeContract).not.toHaveBeenCalled();
    expect(writeContractAsync).not.toHaveBeenCalled();
  });
});
