import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { SmartWriteCall } from "@/hooks/useSmartWrite";
import { VAULT_ADDRESS, USDC_ADDRESS } from "@/config/constants";
import { GOALFI_VAULT_ABI, ERC20_ABI } from "@/config/vault";
import {
  generateTicketId,
  parseUsdcUnits,
  uuidToBigInt,
  useEffectiveUser,
  useVaultPlaceBet,
  useVaultExecuteSettlement,
  useVaultLPDeposit,
  useWithdrawUsdc,
  useVaultLPInstantWithdraw,
  useVaultLPBlastDoor,
} from "@/hooks/useVaultWrites";

/**
 * `useVaultWrites` builds every on-chain write that moves user money. These tests pin down the
 * exact contract calls each hook hands to the write transport — target, function, arguments and
 * ordering — plus the guards that must refuse to send anything at all.
 */

const EOA = "0x1111111111111111111111111111111111111111" as const;
const SMART = "0x2222222222222222222222222222222222222222" as const;
// Deliberately different from USDC_ADDRESS so tests prove the vault's `asset()` is what gets used.
const VAULT_ASSET = "0x5555555555555555555555555555555555555555" as const;
const DEST = "0x6666666666666666666666666666666666666666" as const;

type ReadArgs = { address: `0x${string}`; functionName: string; args?: readonly unknown[] };

let account: { address?: `0x${string}` } = {};
let currentUser: { evmSmartAccounts?: string[] } | null = null;
let publicClient: { readContract: ReturnType<typeof vi.fn> } | undefined;
let chain: Record<string, bigint | `0x${string}`>;

const write = vi.fn<(calls: SmartWriteCall | SmartWriteCall[]) => Promise<void>>(async () => {});
const reset = vi.fn();
const receiptHashes: Array<string | undefined> = [];
let smartWriteState: { hash?: `0x${string}`; isPending: boolean; error: Error | null } = { isPending: false, error: null };

vi.mock("wagmi", () => ({
  useAccount: () => account,
  usePublicClient: () => publicClient,
  useWaitForTransactionReceipt: ({ hash }: { hash?: string }) => {
    receiptHashes.push(hash);
    return { isSuccess: false, hash };
  },
}));
vi.mock("@coinbase/cdp-hooks", () => ({
  useCurrentUser: () => ({ currentUser }),
}));
vi.mock("@/hooks/useSmartWrite", () => ({
  useSmartWrite: () => ({ write, reset, ...smartWriteState }),
}));

/** Answer reads from a simple key → value table: "asset", "balanceOf:<addr>", "allowance:<owner>:<spender>"… */
function makePublicClient() {
  return {
    readContract: vi.fn(async ({ address, functionName, args }: ReadArgs) => {
      const key = [functionName, ...(args ?? []).map(String)].join(":");
      if (functionName === "balanceOf" || functionName === "allowance") {
        // Reads must hit the token the hook resolved, never some other contract.
        const token = chain.__token;
        if (address !== token) throw new Error(`read ${functionName} on unexpected token ${address}`);
      } else if (address !== VAULT_ADDRESS) {
        throw new Error(`read ${functionName} on unexpected contract ${address}`);
      }
      if (!(key in chain)) throw new Error(`unmocked read ${key}`);
      return chain[key];
    }),
  };
}

const asEoa = () => {
  account = { address: EOA };
  currentUser = null;
};
const asSmart = () => {
  account = { address: EOA };
  currentUser = { evmSmartAccounts: [SMART] };
};

/** The calls passed to the Nth `write` invocation, always as an array. */
const sent = (n = 0): SmartWriteCall[] => {
  const arg = write.mock.calls[n][0];
  return Array.isArray(arg) ? arg : [arg];
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  account = {};
  currentUser = null;
  publicClient = makePublicClient();
  chain = { __token: VAULT_ASSET, asset: VAULT_ASSET };
  write.mockReset();
  write.mockImplementation(async () => {});
  reset.mockReset();
  receiptHashes.length = 0;
  smartWriteState = { isPending: false, error: null };
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── Pure helpers ─────────────────────────────────────────────────────────────

describe("generateTicketId", () => {
  it("always yields a 12-digit decimal string that survives uuidToBigInt", () => {
    for (let i = 0; i < 500; i++) {
      const id = generateTicketId();
      expect(id).toMatch(/^[1-9]\d{11}$/);
      const n = uuidToBigInt(id);
      expect(n).toBeGreaterThanOrEqual(100_000_000_000n);
      expect(n).toBeLessThan(1_000_000_000_000n);
    }
  });

  it("maps the extremes of the UUID prefix into the 12-digit range", () => {
    const spy = vi.spyOn(crypto, "randomUUID");
    spy.mockReturnValueOnce("00000000-0000-4000-8000-000000000000");
    expect(generateTicketId()).toBe("100000000000");
    spy.mockReturnValueOnce("ffffffff-ffff-4fff-bfff-ffffffffffff");
    // 0xffffffffffff = 281474976710655; % 9e11 + 1e11
    expect(generateTicketId()).toBe(String((281474976710655 % 900000000000) + 100000000000));
  });

  it("derives the id from the first 12 hex characters of the UUID", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0001-4000-8000-000000000000");
    // "000000000001" → 1 → 1 % 9e11 + 1e11
    expect(generateTicketId()).toBe("100000000001");
  });

  it("produces distinct ids across calls", () => {
    const ids = new Set(Array.from({ length: 200 }, () => generateTicketId()));
    expect(ids.size).toBe(200);
  });

  it("falls back to Math.random when crypto.randomUUID is unavailable", () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true, writable: true });
    try {
      const rnd = vi.spyOn(Math, "random");
      rnd.mockReturnValueOnce(0);
      // 1e11 % 9e11 + 1e11
      expect(generateTicketId()).toBe("200000000000");
      rnd.mockReturnValueOnce(0.999999999999);
      expect(generateTicketId()).toMatch(/^[1-9]\d{11}$/);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true, writable: true });
    }
  });
});

describe("uuidToBigInt", () => {
  it("converts decimal and hex strings exactly, beyond Number precision", () => {
    expect(uuidToBigInt("123456789012")).toBe(123456789012n);
    expect(uuidToBigInt("0x1f")).toBe(31n);
    expect(uuidToBigInt("340282366920938463463374607431768211455")).toBe(2n ** 128n - 1n);
  });

  it("throws on a dashed UUID rather than silently producing a wrong id", () => {
    expect(() => uuidToBigInt("550e8400-e29b-41d4-a716-446655440000")).toThrow(SyntaxError);
  });
});

// ─── useEffectiveUser ─────────────────────────────────────────────────────────

describe("useEffectiveUser", () => {
  it("prefers the CDP smart account over the EOA", () => {
    asSmart();
    const { result } = renderHook(() => useEffectiveUser());
    expect(result.current).toEqual({ address: SMART, eoa: EOA, smartAccount: SMART, isSmartAccount: true });
  });

  it("falls back to the EOA when there is no smart account", () => {
    asEoa();
    currentUser = { evmSmartAccounts: [] };
    const { result } = renderHook(() => useEffectiveUser());
    expect(result.current).toEqual({ address: EOA, eoa: EOA, smartAccount: undefined, isSmartAccount: false });
  });

  it("reports no address when nothing is connected", () => {
    const { result } = renderHook(() => useEffectiveUser());
    expect(result.current.address).toBeUndefined();
    expect(result.current.isSmartAccount).toBe(false);
  });
});

// ─── placeBet ─────────────────────────────────────────────────────────────────

const SIG = "0xdeadbeef" as const;
type PlaceBetArgs = Parameters<ReturnType<typeof useVaultPlaceBet>["placeBet"]>;
const betArgs = (amount: bigint): PlaceBetArgs =>
  [77n, [1n, 2n], amount, 1_850_000n, 3, 1, -25n, 1_900_000_000n, true, SIG];
const expectedPlaceBet = (amount: bigint): SmartWriteCall => ({
  address: VAULT_ADDRESS,
  abi: GOALFI_VAULT_ABI,
  functionName: "placeBet",
  args: [77n, [1n, 2n], amount, 1_850_000n, 3, 1, -25n, 1_900_000_000n, true, SIG],
});

describe("useVaultPlaceBet (smart account)", () => {
  beforeEach(asSmart);

  it("approves exactly the stake on the vault's asset, then places the bet, in one batch", async () => {
    chain[`balanceOf:${SMART}`] = 10_000_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 0n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(5_000_000n)));

    expect(write).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([
      { address: VAULT_ASSET, abi: ERC20_ABI, functionName: "approve", args: [VAULT_ADDRESS, 5_000_000n] },
      expectedPlaceBet(5_000_000n),
    ]);
  });

  it("skips the approval when the allowance already covers the stake (including exactly equal)", async () => {
    chain[`balanceOf:${SMART}`] = 5_000_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 5_000_000n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(5_000_000n)));

    expect(sent()).toEqual([expectedPlaceBet(5_000_000n)]);
  });

  it("approves when the allowance is one unit short", async () => {
    chain[`balanceOf:${SMART}`] = 5_000_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 4_999_999n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(5_000_000n)));

    expect(sent().map((c) => c.functionName)).toEqual(["approve", "placeBet"]);
  });

  it("reads balance and allowance for the smart account against the vault as spender", async () => {
    chain[`balanceOf:${SMART}`] = 5_000_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 5_000_000n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(1n)));

    const reads = publicClient!.readContract.mock.calls.map(([r]) => r as ReadArgs);
    expect(reads.map((r) => r.functionName)).toEqual(["asset", "balanceOf", "allowance"]);
    expect(reads[1]).toMatchObject({ address: VAULT_ASSET, args: [SMART] });
    expect(reads[2]).toMatchObject({ address: VAULT_ASSET, args: [SMART, VAULT_ADDRESS] });
  });

  it("refuses to send when the balance is short and states both amounts", async () => {
    chain[`balanceOf:${SMART}`] = 1_500_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 0n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await expect(result.current.placeBet(...betArgs(2_000_001n))).rejects.toThrow(
      "Insufficient USDC balance: 1.5 USDC available, 2.000001 USDC needed",
    );
    expect(write).not.toHaveBeenCalled();
  });

  it("allows a stake equal to the full balance", async () => {
    chain[`balanceOf:${SMART}`] = 2_000_000n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 0n;
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(2_000_000n)));
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("refuses without a public client", async () => {
    publicClient = undefined;
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(1n))).rejects.toThrow("Public client not available");
    expect(write).not.toHaveBeenCalled();
  });

  it("propagates a failed RPC read without sending", async () => {
    publicClient!.readContract.mockRejectedValueOnce(new Error("rpc down"));
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(1n))).rejects.toThrow("rpc down");
    expect(write).not.toHaveBeenCalled();
  });

  it("propagates the transport's error to the caller", async () => {
    chain[`balanceOf:${SMART}`] = 5n;
    chain[`allowance:${SMART}:${VAULT_ADDRESS}`] = 5n;
    write.mockRejectedValueOnce(new Error("placeBet would revert: OddsExpired"));
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(5n))).rejects.toThrow("placeBet would revert: OddsExpired");
  });

  it("exposes the smart account and transport state", () => {
    smartWriteState = { hash: "0xabc", isPending: true, error: null };
    const { result } = renderHook(() => useVaultPlaceBet());
    expect(result.current.smartAccount).toBe(SMART);
    expect(result.current.hash).toBe("0xabc");
    expect(result.current.isPending).toBe(true);
    expect(result.current.reset).toBe(reset);
    expect(receiptHashes.at(-1)).toBe("0xabc");
  });
});

describe("useVaultPlaceBet guards (any account)", () => {
  it.each([
    ["zero", 0n],
    ["negative", -1n],
  ])("refuses a %s stake before touching the chain", async (_label, amount) => {
    asSmart();
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(amount))).rejects.toThrow("Bet amount must be greater than 0");
    expect(publicClient!.readContract).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses a zero stake on an EOA too", async () => {
    asEoa();
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(0n))).rejects.toThrow("Bet amount must be greater than 0");
    expect(write).not.toHaveBeenCalled();
  });
});

describe("useVaultPlaceBet (EOA)", () => {
  beforeEach(asEoa);

  it("sends a single placeBet call with the arguments in contract order and no RPC reads", async () => {
    const { result } = renderHook(() => useVaultPlaceBet());

    await act(() => result.current.placeBet(...betArgs(3_000_000n)));

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toEqual(expectedPlaceBet(3_000_000n));
    expect(publicClient!.readContract).not.toHaveBeenCalled();
    expect(result.current.smartAccount).toBeUndefined();
  });

  it("passes very large stakes through untouched", async () => {
    const max = 2n ** 256n - 1n;
    const { result } = renderHook(() => useVaultPlaceBet());
    await act(() => result.current.placeBet(...betArgs(max)));
    expect(sent()[0].args[2]).toBe(max);
  });

  it("propagates the transport's error", async () => {
    write.mockRejectedValueOnce(new Error("user rejected"));
    const { result } = renderHook(() => useVaultPlaceBet());
    await expect(result.current.placeBet(...betArgs(1n))).rejects.toThrow("user rejected");
  });
});

// ─── executeSettlement ────────────────────────────────────────────────────────

describe("useVaultExecuteSettlement", () => {
  it("drops the caller argument and sends the settlement args in contract order", async () => {
    asEoa();
    const { result } = renderHook(() => useVaultExecuteSettlement());

    await act(() => result.current.executeSettlement(EOA, 9n, 42n, DEST, 1_000_000n, 2_500_000n, true));

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toEqual({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "executeSettlement",
      args: [9n, 42n, DEST, 1_000_000n, 2_500_000n, true],
    });
  });

  it("rejects to the caller when the send fails, instead of an unhandled rejection", async () => {
    asEoa();
    write.mockRejectedValueOnce(new Error("send failed"));
    const { result } = renderHook(() => useVaultExecuteSettlement());

    await expect(result.current.executeSettlement(EOA, 1n, 1n, DEST, 1n, 1n, true)).rejects.toThrow("send failed");
  });
});

// ─── LP deposit ───────────────────────────────────────────────────────────────

describe("useVaultLPDeposit", () => {
  const setBalances = (owner: string, balance: bigint, allowance: bigint) => {
    chain[`balanceOf:${owner}`] = balance;
    chain[`allowance:${owner}:${VAULT_ADDRESS}`] = allowance;
  };

  it("approves the exact amount and deposits with the smart account as receiver", async () => {
    asSmart();
    setBalances(SMART, 1_000_000_000n, 0n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit("250.5"));

    expect(write).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([
      { address: VAULT_ASSET, abi: ERC20_ABI, functionName: "approve", args: [VAULT_ADDRESS, 250_500_000n] },
      { address: VAULT_ADDRESS, abi: GOALFI_VAULT_ABI, functionName: "deposit", args: [250_500_000n, SMART] },
    ]);
  });

  it("deposits without an approval when the allowance covers it", async () => {
    asSmart();
    setBalances(SMART, 10_000_000n, 10_000_000n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit("10"));

    expect(sent()).toEqual([
      { address: VAULT_ADDRESS, abi: GOALFI_VAULT_ABI, functionName: "deposit", args: [10_000_000n, SMART] },
    ]);
  });

  it("uses the EOA as owner and receiver when there is no smart account", async () => {
    asEoa();
    setBalances(EOA, 10_000_000n, 10_000_000n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit("1"));

    expect(sent()).toEqual([
      { address: VAULT_ADDRESS, abi: GOALFI_VAULT_ABI, functionName: "deposit", args: [1_000_000n, EOA] },
    ]);
  });

  it.each([
    ["0.1", 100_000n],
    ["0.3", 300_000n], // 0.1 + 0.2 territory: float noise must not leak into units
    ["0.29", 290_000n],
    ["4.35", 4_350_000n],
    ["1.005", 1_005_000n],
    ["0.000001", 1n],
    ["1234567.123456", 1_234_567_123_456n],
    ["1000000000", 1_000_000_000_000_000n],
  ])("converts %s USDC to %s on-chain units", async (human, units) => {
    asSmart();
    setBalances(SMART, 2n ** 128n, 2n ** 128n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit(human));

    expect(sent()[0].args).toEqual([units, SMART]);
  });

  it("converts the float sum 0.1 + 0.2 to exactly 300000 units", async () => {
    asSmart();
    setBalances(SMART, 2n ** 128n, 2n ** 128n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit(String(0.1 + 0.2)));

    expect(sent()[0].args[0]).toBe(300_000n);
  });

  it("rounds sub-unit precision to the nearest micro-USDC", async () => {
    asSmart();
    setBalances(SMART, 2n ** 128n, 2n ** 128n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await act(() => result.current.deposit("1.2345674"));
    await act(() => result.current.deposit("1.2345676"));

    expect(sent(0)[0].args[0]).toBe(1_234_567n);
    expect(sent(1)[0].args[0]).toBe(1_234_568n);
  });

  it.each(["0", "-5", "0.0000004", "", "abc", "1,000", "12abc", "1e3", "1.2.3", "."])("refuses to send for amount %j", async (amount) => {
    asSmart();
    setBalances(SMART, 2n ** 128n, 0n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await expect(result.current.deposit(amount)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });

  it("names the reason for a non-positive amount and does no RPC reads", async () => {
    asSmart();
    const { result } = renderHook(() => useVaultLPDeposit());
    await expect(result.current.deposit("0")).rejects.toThrow("Amount must be greater than 0");
    expect(publicClient!.readContract).not.toHaveBeenCalled();
  });

  it("refuses when no wallet is connected", async () => {
    const { result } = renderHook(() => useVaultLPDeposit());
    await expect(result.current.deposit("1")).rejects.toThrow("Wallet not connected");
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses without a public client", async () => {
    asSmart();
    publicClient = undefined;
    const { result } = renderHook(() => useVaultLPDeposit());
    await expect(result.current.deposit("1")).rejects.toThrow("Wallet not connected");
  });

  it("refuses when the balance is short, even by one unit", async () => {
    asSmart();
    setBalances(SMART, 9_999_999n, 2n ** 128n);
    const { result } = renderHook(() => useVaultLPDeposit());

    await expect(result.current.deposit("10")).rejects.toThrow("Insufficient USDC: 9.999999 available, 10 needed");
    expect(write).not.toHaveBeenCalled();
  });

  it("propagates the transport's error", async () => {
    asSmart();
    setBalances(SMART, 10_000_000n, 0n);
    write.mockRejectedValueOnce(new Error("deposit would revert: paused"));
    const { result } = renderHook(() => useVaultLPDeposit());
    await expect(result.current.deposit("1")).rejects.toThrow("deposit would revert: paused");
  });
});

// ─── Withdraw USDC to an external address ─────────────────────────────────────

describe("useWithdrawUsdc", () => {
  beforeEach(() => {
    chain.__token = USDC_ADDRESS;
  });

  it("transfers the exact amount of USDC from the smart account to the destination", async () => {
    asSmart();
    chain[`balanceOf:${SMART}`] = 50_000_000n;
    const { result } = renderHook(() => useWithdrawUsdc());

    await act(() => result.current.withdraw("12.34", DEST));

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toEqual({
      address: USDC_ADDRESS,
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [DEST, 12_340_000n],
    });
    const [read] = publicClient!.readContract.mock.calls[0] as [ReadArgs];
    expect(read).toMatchObject({ address: USDC_ADDRESS, functionName: "balanceOf", args: [SMART] });
  });

  it("allows withdrawing the full balance", async () => {
    asEoa();
    chain[`balanceOf:${EOA}`] = 12_340_000n;
    const { result } = renderHook(() => useWithdrawUsdc());
    await act(() => result.current.withdraw("12.34", DEST));
    expect(sent()[0].args).toEqual([DEST, 12_340_000n]);
  });

  it("accepts an all-lowercase destination", async () => {
    asSmart();
    chain[`balanceOf:${SMART}`] = 50_000_000n;
    const lower = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const { result } = renderHook(() => useWithdrawUsdc());
    await act(() => result.current.withdraw("1", lower));
    expect(sent()[0].args[0]).toBe(lower);
  });

  it.each([
    ["empty", ""],
    ["too short", "0x1234"],
    ["missing 0x", "6666666666666666666666666666666666666666"],
    ["non-hex", "0xZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ"],
    ["bad checksum", "0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd"],
    ["ENS name", "vitalik.eth"],
  ])("refuses an invalid destination (%s) before reading anything", async (_label, to) => {
    asSmart();
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw("1", to)).rejects.toThrow("Invalid destination address");
    expect(publicClient!.readContract).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it.each([
    ["0", "Amount must be greater than 0"],
    ["0.0000001", "Amount must be greater than 0"],
    ["-1", "Enter a valid amount"],
  ])("refuses a non-positive amount %j", async (amount, message) => {
    asSmart();
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw(amount, DEST)).rejects.toThrow(message);
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses a non-numeric amount without sending", async () => {
    asSmart();
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw("abc", DEST)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses when no wallet is connected", async () => {
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw("1", DEST)).rejects.toThrow("Wallet not connected");
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses when the balance is short and states both amounts", async () => {
    asSmart();
    chain[`balanceOf:${SMART}`] = 500_000n;
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw("0.500001", DEST)).rejects.toThrow(
      "Insufficient USDC: 0.5 available, 0.500001 needed",
    );
    expect(write).not.toHaveBeenCalled();
  });

  it("propagates the transport's error", async () => {
    asSmart();
    chain[`balanceOf:${SMART}`] = 5_000_000n;
    write.mockRejectedValueOnce(new Error("transfer would revert"));
    const { result } = renderHook(() => useWithdrawUsdc());
    await expect(result.current.withdraw("1", DEST)).rejects.toThrow("transfer would revert");
  });
});

// ─── LP instant withdraw ──────────────────────────────────────────────────────

describe("useVaultLPInstantWithdraw", () => {
  const setVault = (shares: bigint, assets: bigint, free: bigint, locked: bigint, alphaBps: bigint) => {
    chain[`previewRedeem:${shares}`] = assets;
    chain.freeAssets = free;
    chain.lockedAssets = locked;
    chain.dynamicAlphaBps = alphaBps;
  };

  it("redeems at current NAV and charges alpha × utilisation as the fee", async () => {
    asSmart();
    // 100 gUSDC → 110 USDC; 25% locked; alpha 200 bps → fee = 110 × 0.02 × 0.25 = 0.55 USDC
    setVault(100_000_000n, 110_000_000n, 750_000_000n, 250_000_000n, 200n);
    const { result } = renderHook(() => useVaultLPInstantWithdraw());

    await act(() => result.current.withdrawInstant("100"));

    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toEqual({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "executeSecureWithdraw",
      args: [SMART, 110_000_000n, 550_000n],
    });
  });

  it("charges no fee when nothing is locked", async () => {
    asEoa();
    setVault(1_000_000n, 1_000_000n, 500_000_000n, 0n, 500n);
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await act(() => result.current.withdrawInstant("1"));
    expect(sent()[0].args).toEqual([EOA, 1_000_000n, 0n]);
  });

  it("charges no fee (and does not divide by zero) when the pool is empty", async () => {
    asSmart();
    setVault(1_000_000n, 1_000_000n, 0n, 0n, 500n);
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await act(() => result.current.withdrawInstant("1"));
    expect(sent()[0].args).toEqual([SMART, 1_000_000n, 0n]);
  });

  it("rounds the fee down (in the LP's favour)", async () => {
    asSmart();
    // 1 × 1 × 1 / (3 × 10000) → 0
    setVault(1n, 1n, 2n, 1n, 1n);
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await act(() => result.current.withdrawInstant("0.000001"));
    expect(sent()[0].args).toEqual([SMART, 1n, 0n]);
  });

  it("converts the human share amount to 6-decimal shares for previewRedeem", async () => {
    asSmart();
    setVault(2_500_001n, 2_600_000n, 1n, 0n, 0n);
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await act(() => result.current.withdrawInstant("2.500001"));
    const [first] = publicClient!.readContract.mock.calls[0] as [ReadArgs];
    expect(first).toMatchObject({ address: VAULT_ADDRESS, functionName: "previewRedeem", args: [2_500_001n] });
  });

  it.each([
    ["0", "Amount must be greater than 0"],
    ["0.0000004", "Amount must be greater than 0"],
    ["-1", "Enter a valid amount"],
  ])("refuses a non-positive share amount %j", async (shares, message) => {
    asSmart();
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await expect(result.current.withdrawInstant(shares)).rejects.toThrow(message);
    expect(publicClient!.readContract).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses when no wallet is connected", async () => {
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await expect(result.current.withdrawInstant("1")).rejects.toThrow("Wallet not connected");
    expect(write).not.toHaveBeenCalled();
  });

  it("propagates a failed vault read without sending", async () => {
    asSmart();
    setVault(1_000_000n, 1_000_000n, 1n, 1n, 1n);
    delete chain.dynamicAlphaBps;
    const { result } = renderHook(() => useVaultLPInstantWithdraw());
    await expect(result.current.withdrawInstant("1")).rejects.toThrow("unmocked read dynamicAlphaBps");
    expect(write).not.toHaveBeenCalled();
  });
});

// ─── Blast door ───────────────────────────────────────────────────────────────

describe("useVaultLPBlastDoor", () => {
  it("triggers the 24h escrow on the vault", async () => {
    asSmart();
    const { result } = renderHook(() => useVaultLPBlastDoor());
    await act(() => result.current.triggerEscrow());
    expect(write.mock.calls[0][0]).toEqual({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "triggerBlastDoor",
      args: [true],
    });
  });

  it("propagates the transport's error", async () => {
    write.mockRejectedValueOnce(new Error("escrow already active"));
    const { result } = renderHook(() => useVaultLPBlastDoor());
    await expect(result.current.triggerEscrow()).rejects.toThrow("escrow already active");
  });
});

// ─── Amount parsing ──────────────────────────────────────────────────────────

describe("parseUsdcUnits", () => {
  it.each([
    ["25", 25_000_000n],
    ["0.5", 500_000n],
    [".5", 500_000n],
    ["12.", 12_000_000n],
    ["  7.25 ", 7_250_000n],
    ["0.000001", 1n],
    ["1.0000005", 1_000_001n], // half-up past the 6th decimal, as before
    ["1.0000004", 1_000_000n],
    ["999999999999.999999", 999_999_999_999_999_999n], // exact well beyond float precision
  ])("reads %j as %s base units", (input, expected) => {
    expect(parseUsdcUnits(input)).toBe(expected);
  });

  // parseFloat read "1,000" as 1 and "12abc" as 12: a different amount than the one on screen.
  it.each(["", " ", ".", "abc", "1,000", "12abc", "1e3", "-5", "+5", "1.2.3", "0x10", "Infinity", "NaN"])(
    "refuses %j instead of guessing",
    (input) => {
      expect(() => parseUsdcUnits(input)).toThrow("Enter a valid amount");
    },
  );
});
