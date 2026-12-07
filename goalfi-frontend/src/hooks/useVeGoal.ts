import { useReadContract, useReadContracts, useWaitForTransactionReceipt, usePublicClient } from "wagmi";
import { useSmartWrite, SmartWriteCall } from "@/hooks/useSmartWrite";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { GOAL_ADDRESS, VEGOAL_ADDRESS, VAULT_ADDRESS, GOAL_DECIMALS } from "@/config/constants";
import { VeGoalLockABI } from "@/data/abis/VeGoalLock";
import { GoalTokenABI } from "@/data/abis/GoalToken";
import { VaultABI } from "@/data/VaultABI";
import { parseTokenAmount } from "@/lib/tokenAmount";
import { deriveLockEligibility, type LockEligibility } from "@/lib/lockEligibility";
import { readContract, type ReadContractClient } from "@/lib/readContract";

/** Lock terms the contract accepts, with their veGOAL ratio in bps. */
export const LOCK_YEARS = [1, 2, 3, 4] as const;
export type LockYears = (typeof LOCK_YEARS)[number];

/** Mirrors `VeGoalLock.statusOf`. */
export enum LockStatus {
  None = 0,
  Active = 1,
  ExpiredPendingAction = 2,
}

export type VeGoalLock = {
  amount: bigint;
  veAmount: bigint;
  start: bigint;
  end: bigint;
  ratioBps: number;
};

/** $GOAL balance of a wallet (18 decimals). */
export function useGoalBalance(user: `0x${string}` | undefined) {
  return useReadContract({
    address: GOAL_ADDRESS,
    abi: GoalTokenABI,
    functionName: "balanceOf",
    args: user ? [user] : undefined,
    query: { enabled: !!user },
  });
}

/**
 * Everything the staking screen needs about a wallet's lock, in one batch:
 * the lock tuple, its status, and current voting weight.
 */
export function useVeGoalPosition(user: `0x${string}` | undefined) {
  const result = useReadContracts({
    contracts: [
      { address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "locks", args: user ? [user] : undefined },
      { address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "statusOf", args: user ? [user] : undefined },
      { address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "votingWeight", args: user ? [user] : undefined },
    ],
    query: { enabled: !!user },
  });

  const [locksResult, statusResult, weightResult] = result.data ?? [];

  const raw = locksResult?.status === "success"
    ? (locksResult.result as readonly [bigint, bigint, bigint, bigint, number])
    : undefined;

  const lock: VeGoalLock | undefined = raw
    ? { amount: raw[0], veAmount: raw[1], start: raw[2], end: raw[3], ratioBps: Number(raw[4]) }
    : undefined;

  const status = statusResult?.status === "success"
    ? (Number(statusResult.result) as LockStatus)
    : undefined;

  const votingWeight = weightResult?.status === "success"
    ? (weightResult.result as bigint)
    : undefined;

  return { ...result, lock, status, votingWeight };
}

/**
 * Whether this wallet may open a lock at all.
 *
 * `lock()` is LP-only on-chain, so this batches the two reads the contract's own check
 * uses: the lock's wired vault (zero = gate off) and the wallet's gUSDC share balance.
 */
export function useLockEligibility(user: `0x${string}` | undefined): LockEligibility & { isLoading: boolean } {
  const result = useReadContracts({
    contracts: [
      { address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "vault" },
      { address: VAULT_ADDRESS, abi: VaultABI, functionName: "balanceOf", args: user ? [user] : undefined },
    ],
    query: { enabled: !!user },
  });

  const [vaultResult, sharesResult] = result.data ?? [];

  return {
    ...deriveLockEligibility({
      lockVault: vaultResult?.status === "success" ? (vaultResult.result as string) : undefined,
      lpShares: sharesResult?.status === "success" ? (sharesResult.result as bigint) : undefined,
    }),
    isLoading: result.isLoading,
  };
}

/** veGOAL ratio in bps for each supported term (4y=10000, 3y=8000, 2y=6000, 1y=3500). */
export function useLockRatios() {
  const result = useReadContracts({
    contracts: LOCK_YEARS.map((yrs) => ({
      address: VEGOAL_ADDRESS,
      abi: VeGoalLockABI,
      functionName: "ratioForYears" as const,
      args: [BigInt(yrs)],
    })),
  });

  const ratios = {} as Record<LockYears, number | undefined>;
  LOCK_YEARS.forEach((yrs, i) => {
    const entry = result.data?.[i];
    ratios[yrs] = entry?.status === "success" ? Number(entry.result) : undefined;
  });

  return { ...result, ratios };
}

/** Early-unlock penalty in bps, read from the contract rather than hardcoded. */
export function useEarlyUnlockPenaltyBps() {
  return useReadContract({
    address: VEGOAL_ADDRESS,
    abi: VeGoalLockABI,
    functionName: "EARLY_UNLOCK_PENALTY_BPS",
  });
}

/**
 * `VeGoalLock.YEAR()` — seconds the contract counts as a year.
 *
 * Read rather than assumed to be 365 days so the lock sheets' expiry preview lands on the
 * same timestamp the contract will actually store.
 */
export function useLockYearSeconds() {
  return useReadContract({
    address: VEGOAL_ADDRESS,
    abi: VeGoalLockABI,
    functionName: "YEAR",
  });
}

/**
 * veGOAL lock lifecycle writes.
 *
 * `lock` batches approve + lock into one UserOp for smart accounts. EOAs can't
 * batch through `useSmartWrite`, so they get a sequential approve-then-lock:
 * the approve is submitted and awaited before the lock is sent.
 */
export function useVeGoalWrites() {
  const { address, isSmartAccount } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const lock = async (amountInput: string, yrs: LockYears) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");

    const amount = parseTokenAmount(amountInput, GOAL_DECIMALS);
    if (amount <= 0n) throw new Error("Amount must be greater than 0");

    const [balance, allowance] = await Promise.all([
      readContract<bigint>(publicClient, {
        address: GOAL_ADDRESS,
        abi: GoalTokenABI,
        functionName: "balanceOf",
        args: [address],
      }),
      readContract<bigint>(publicClient, {
        address: GOAL_ADDRESS,
        abi: GoalTokenABI,
        functionName: "allowance",
        args: [address, VEGOAL_ADDRESS],
      }),
    ]);

    if (balance < amount) throw new Error("Insufficient $GOAL balance");

    const approveCall: SmartWriteCall = {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "approve",
      args: [VEGOAL_ADDRESS, amount],
    };
    const lockCall: SmartWriteCall = {
      address: VEGOAL_ADDRESS,
      abi: VeGoalLockABI,
      functionName: "lock",
      args: [amount, BigInt(yrs)],
    };

    if (allowance >= amount) {
      await smartWrite.write(lockCall);
      return;
    }

    if (isSmartAccount) {
      await smartWrite.write([approveCall, lockCall]);
      return;
    }

    // EOA: approve first, wait for it to land, then lock.
    await smartWrite.write(approveCall);
    await waitForAllowance(publicClient, address, amount);
    await smartWrite.write(lockCall);
  };

  const increaseAmount = async (amountInput: string) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");

    const amount = parseTokenAmount(amountInput, GOAL_DECIMALS);
    if (amount <= 0n) throw new Error("Amount must be greater than 0");

    const allowance = await readContract<bigint>(publicClient, {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "allowance",
      args: [address, VEGOAL_ADDRESS],
    });

    const approveCall: SmartWriteCall = {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "approve",
      args: [VEGOAL_ADDRESS, amount],
    };
    const increaseCall: SmartWriteCall = {
      address: VEGOAL_ADDRESS,
      abi: VeGoalLockABI,
      functionName: "increaseAmount",
      args: [amount],
    };

    if (allowance >= amount) {
      await smartWrite.write(increaseCall);
    } else if (isSmartAccount) {
      await smartWrite.write([approveCall, increaseCall]);
    } else {
      await smartWrite.write(approveCall);
      await waitForAllowance(publicClient, address, amount);
      await smartWrite.write(increaseCall);
    }
  };

  const unlock = () =>
    smartWrite.write({ address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "unlock", args: [] });

  const earlyUnlock = () =>
    smartWrite.write({ address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "earlyUnlock", args: [] });

  const relock = (yrs: LockYears) =>
    smartWrite.write({ address: VEGOAL_ADDRESS, abi: VeGoalLockABI, functionName: "relock", args: [BigInt(yrs)] });

  /**
   * Re-lock, optionally topping the position up in the same action.
   *
   * The Manage Lock sheet exposes "add $GOAL (optional)" alongside a new term, but the
   * contract splits those across `increaseAmount` and `relock`. A smart account batches
   * both (plus any approve) into one UserOp so the user signs once; an EOA can't batch
   * through `useSmartWrite`, so it walks the same steps in sequence.
   *
   * Order matters: `increaseAmount` first, so the extended term applies to the topped-up
   * principal rather than re-locking the old amount and leaving the addition on the short
   * clock.
   *
   * Except once the lock has ended: `increaseAmount` reverts `NoActiveLock` on an expired
   * position, so a completed lock is re-locked first (which makes it ACTIVE again) and topped
   * up second. Sent in the same batch the top-up still lands with the whole fresh term left,
   * so it earns the full ratio either way.
   */
  const relockWithAmount = async (
    amountInput: string,
    yrs: LockYears,
    { expired = false }: { expired?: boolean } = {},
  ) => {
    const trimmed = amountInput.trim();
    const amount = trimmed ? parseTokenAmount(trimmed, GOAL_DECIMALS) : 0n;

    if (amount <= 0n) {
      await relock(yrs);
      return;
    }

    if (!address || !publicClient) throw new Error("Wallet not connected");

    const allowance = await readContract<bigint>(publicClient, {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "allowance",
      args: [address, VEGOAL_ADDRESS],
    });

    const approveCall: SmartWriteCall = {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "approve",
      args: [VEGOAL_ADDRESS, amount],
    };
    const increaseCall: SmartWriteCall = {
      address: VEGOAL_ADDRESS,
      abi: VeGoalLockABI,
      functionName: "increaseAmount",
      args: [amount],
    };
    const relockCall: SmartWriteCall = {
      address: VEGOAL_ADDRESS,
      abi: VeGoalLockABI,
      functionName: "relock",
      args: [BigInt(yrs)],
    };

    const ordered = expired ? [relockCall, increaseCall] : [increaseCall, relockCall];

    if (isSmartAccount) {
      await smartWrite.write(allowance >= amount ? ordered : [approveCall, ...ordered]);
      return;
    }

    if (allowance < amount) {
      await smartWrite.write(approveCall);
      await waitForAllowance(publicClient, address, amount);
    }
    for (const call of ordered) await smartWrite.write(call);
  };

  return {
    lock,
    increaseAmount,
    unlock,
    earlyUnlock,
    relock,
    relockWithAmount,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

/** Poll until the veGOAL allowance covers `amount`, so the follow-up lock can't revert. */
async function waitForAllowance(
  publicClient: ReadContractClient,
  owner: `0x${string}`,
  amount: bigint,
  attempts = 30,
) {
  for (let i = 0; i < attempts; i++) {
    const allowance = await readContract<bigint>(publicClient, {
      address: GOAL_ADDRESS,
      abi: GoalTokenABI,
      functionName: "allowance",
      args: [owner, VEGOAL_ADDRESS],
    });
    if (allowance >= amount) return;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("Approval did not confirm in time — please retry the lock");
}
