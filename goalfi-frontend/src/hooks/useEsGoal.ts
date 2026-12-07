import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReadContract, useReadContracts, useWaitForTransactionReceipt, usePublicClient } from "wagmi";
import { useSmartWrite, type SmartWriteCall } from "@/hooks/useSmartWrite";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { ESGOAL_ADDRESS, ESGOAL_VESTER_ADDRESS, SUBLEDGER_A_ADDRESS, GOAL_DECIMALS } from "@/config/constants";
import { EsGoalTokenABI } from "@/data/abis/EsGoalToken";
import { EsGoalVesterABI } from "@/data/abis/EsGoalVester";
import { SubLedgerADistributorABI } from "@/data/abis/SubLedgerADistributor";
import { fetchEsGoalAllocation, type EsGoalAllocation } from "@/services/riskEngine";
import { candidateEpochs, selectUnclaimedEpochs, type EpochProbe } from "@/lib/esgoalEpochs";
import { parseTokenAmount } from "@/lib/tokenAmount";
import { readContract } from "@/lib/readContract";

/** esGOAL balance of a wallet (18 decimals). */
export function useEsGoalBalance(user: `0x${string}` | undefined) {
  return useReadContract({
    address: ESGOAL_ADDRESS,
    abi: EsGoalTokenABI,
    functionName: "balanceOf",
    args: user ? [user] : undefined,
    query: { enabled: !!user },
  });
}

/** Instant cash-out penalty in bps, read from the vester rather than hardcoded at 50%. */
export function useInstantPenaltyBps() {
  return useReadContract({
    address: ESGOAL_VESTER_ADDRESS,
    abi: EsGoalVesterABI,
    functionName: "INSTANT_PENALTY_BPS",
  });
}

/** Linear vesting duration in seconds (365 days). */
export function useVestDuration() {
  return useReadContract({
    address: ESGOAL_VESTER_ADDRESS,
    abi: EsGoalVesterABI,
    functionName: "VEST_DURATION",
  });
}

// ─── Claiming (Sub-Ledger A) ──────────────────────────────────────────────────

export type ClaimableAllocation = EsGoalAllocation & { epoch: number };

/** How often the claimable probe re-runs while the page is visible. */
export const CLAIMABLE_POLL_MS = 60_000;

/**
 * Find every epoch this wallet can still claim.
 *
 * Probes `roots(epoch)` and `isClaimed(epoch, wallet)` across a bounded window of candidate
 * epochs, then fetches allocations for the survivors.
 *
 * `currentEpoch` must come from the engine (`/esgoal/status` or `/esgoal/position`): an epoch is
 * a WEEK index since `SUBLEDGER_A_START_UNIX`, which is engine-side config and not published, so
 * it cannot be derived here. Without it there is nothing to probe and the query returns empty —
 * see `src/lib/esgoalEpochs.ts` for why guessing was worse than that.
 */
export function useClaimableAllocations(
  user: `0x${string}` | undefined,
  currentEpoch: number | undefined,
) {
  const publicClient = usePublicClient();

  return useQuery({
    queryKey: ["esgoal-claimable", user, currentEpoch],
    enabled: !!user && !!publicClient && typeof currentEpoch === "number",
    staleTime: 60_000,
    // A weekly batch publishes its root while the page may be open. Polled, so the new
    // allocation turns claimable without a reload — but only while someone can see it.
    refetchInterval: () =>
      typeof document === "undefined" || document.visibilityState === "visible"
        ? CLAIMABLE_POLL_MS
        : false,
    queryFn: async (): Promise<ClaimableAllocation[]> => {
      if (!user || !publicClient) return [];

      const epochs = candidateEpochs(currentEpoch);

      const probes: EpochProbe[] = await Promise.all(
        epochs.map(async (epoch) => {
          try {
            const [root, claimed] = await Promise.all([
              readContract<`0x${string}`>(publicClient, {
                address: SUBLEDGER_A_ADDRESS,
                abi: SubLedgerADistributorABI,
                functionName: "roots",
                args: [BigInt(epoch)],
              }),
              readContract<boolean>(publicClient, {
                address: SUBLEDGER_A_ADDRESS,
                abi: SubLedgerADistributorABI,
                functionName: "isClaimed",
                args: [BigInt(epoch), user],
              }),
            ]);
            return { epoch, root, claimed };
          } catch {
            // A failed read leaves root/claimed undefined, which
            // selectUnclaimedEpochs excludes rather than assuming claimable.
            return { epoch };
          }
        }),
      );

      const unclaimed = selectUnclaimedEpochs(probes);

      const allocations = await Promise.all(
        unclaimed.map(async (epoch) => {
          try {
            const allocation = await fetchEsGoalAllocation(epoch, user);
            return allocation ? { ...allocation, epoch } : null;
          } catch {
            // One epoch's allocation failing shouldn't hide the others.
            return null;
          }
        }),
      );

      return allocations.filter((a): a is ClaimableAllocation => a !== null && BigInt(a.amount) > 0n);
    },
  });
}

/** `SubLedgerADistributor.claim(epoch, amount, proof)`. */
export function useEsGoalClaim() {
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const claim = (allocation: ClaimableAllocation) =>
    smartWrite.write({
      address: SUBLEDGER_A_ADDRESS,
      abi: SubLedgerADistributorABI,
      functionName: "claim",
      args: [BigInt(allocation.epoch), BigInt(allocation.amount), allocation.proof],
    });

  return {
    claim,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

// ─── Vesting (EsGoalVester) ───────────────────────────────────────────────────

export type VestPosition = {
  id: bigint;
  owner: `0x${string}`;
  esAmount: bigint;
  claimed: bigint;
  start: bigint;
  crisis: boolean;
  closed: boolean;
  claimable: bigint;
};

/** A wallet's vesting positions, each with its currently-withdrawable amount. */
export function useVestPositions(user: `0x${string}` | undefined) {
  const idsResult = useReadContract({
    address: ESGOAL_VESTER_ADDRESS,
    abi: EsGoalVesterABI,
    functionName: "userPositions",
    args: user ? [user] : undefined,
    query: { enabled: !!user },
  });

  const ids = (idsResult.data as readonly bigint[] | undefined) ?? [];

  const detailsResult = useReadContracts({
    contracts: ids.flatMap((id) => [
      { address: ESGOAL_VESTER_ADDRESS, abi: EsGoalVesterABI, functionName: "positions" as const, args: [id] },
      { address: ESGOAL_VESTER_ADDRESS, abi: EsGoalVesterABI, functionName: "claimable" as const, args: [id] },
    ]),
    query: { enabled: ids.length > 0 },
  });

  const positions: VestPosition[] = ids.flatMap((id, i) => {
    const detail = detailsResult.data?.[i * 2];
    const claimable = detailsResult.data?.[i * 2 + 1];
    if (detail?.status !== "success") return [];

    const [owner, esAmount, claimed, start, crisis, closed] =
      detail.result as readonly [`0x${string}`, bigint, bigint, bigint, boolean, boolean];

    return [{
      id,
      owner,
      esAmount,
      claimed,
      start,
      crisis,
      closed,
      claimable: claimable?.status === "success" ? (claimable.result as bigint) : 0n,
    }];
  });

  // Stable identity: consumers list this in effect dependency arrays, and a fresh
  // closure per render would re-run those effects on every parent render.
  const refetchIds = idsResult.refetch;
  const refetchDetails = detailsResult.refetch;
  const refetch = useCallback(async () => {
    await refetchIds();
    await refetchDetails();
  }, [refetchIds, refetchDetails]);

  return {
    positions,
    isLoading: idsResult.isLoading || (ids.length > 0 && detailsResult.isLoading),
    error: idsResult.error ?? detailsResult.error,
    refetch,
  };
}

/**
 * esGOAL → $GOAL conversion writes.
 *
 * The vester pulls the esGOAL from the wallet with a plain ERC-20 spend, so it needs an
 * allowance first. This used to be skipped on the assumption that handler status on the token
 * waives it; the deployed contracts disagree (`ERC20InsufficientAllowance(vester, 0, amount)`
 * on both `startVesting` and `cashOutInstant`, even though `isHandler(vester)` is true), so
 * every call reverted. Both paths now approve exactly the amount being spent when the
 * allowance does not already cover it.
 */
export function useEsGoalVesterWrites() {
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });
  const { address, isSmartAccount } = useEffectiveUser();
  const publicClient = usePublicClient();

  /** Sends `call`, approving the vester for `amount` esGOAL first if it cannot yet spend that. */
  const spendWithApproval = async (call: SmartWriteCall, amount: bigint) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");

    const allowance = await readContract<bigint>(publicClient, {
      address: ESGOAL_ADDRESS,
      abi: EsGoalTokenABI,
      functionName: "allowance",
      args: [address, ESGOAL_VESTER_ADDRESS],
    });
    if (allowance >= amount) return smartWrite.write(call);

    const approve: SmartWriteCall = {
      address: ESGOAL_ADDRESS,
      abi: EsGoalTokenABI,
      functionName: "approve",
      args: [ESGOAL_VESTER_ADDRESS, amount],
    };
    // A smart account batches approve + spend into one user operation: one confirmation.
    if (isSmartAccount) return smartWrite.write([approve, call]);

    // An external wallet cannot batch: approve, wait for it to land, then spend.
    await smartWrite.write(approve, { awaitWallet: true });
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const current = await readContract<bigint>(publicClient, {
        address: ESGOAL_ADDRESS,
        abi: EsGoalTokenABI,
        functionName: "allowance",
        args: [address, ESGOAL_VESTER_ADDRESS],
      });
      if (current >= amount) return smartWrite.write(call);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    throw new Error("Approval did not confirm in time. Please retry.");
  };

  /** Instant exit: pays out the non-penalised share now, burns the rest. */
  // A bigint is the exact on-chain amount; a string is parsed. Callers holding the raw balance
  // must pass it as-is: round-tripping it through a 2-decimal display string truncates it.
  const cashOutInstant = (esAmountInput: string | bigint) => {
    const esAmount = typeof esAmountInput === "bigint" ? esAmountInput : parseTokenAmount(esAmountInput, GOAL_DECIMALS);
    if (esAmount <= 0n) throw new Error("Amount must be greater than 0");

    return spendWithApproval(
      {
        address: ESGOAL_VESTER_ADDRESS,
        abi: EsGoalVesterABI,
        functionName: "cashOutInstant",
        args: [esAmount],
      },
      esAmount,
    );
  };

  /** 365-day linear vest at 100%. `crisis` is owner-driven, always false from the UI. */
  const startVesting = (esAmountInput: string | bigint) => {
    const esAmount = typeof esAmountInput === "bigint" ? esAmountInput : parseTokenAmount(esAmountInput, GOAL_DECIMALS);
    if (esAmount <= 0n) throw new Error("Amount must be greater than 0");

    return spendWithApproval(
      {
        address: ESGOAL_VESTER_ADDRESS,
        abi: EsGoalVesterABI,
        functionName: "startVesting",
        args: [esAmount, false],
      },
      esAmount,
    );
  };

  /** Withdraw the vested $GOAL accrued by a position. */
  const claimPosition = (id: bigint) =>
    smartWrite.write({
      address: ESGOAL_VESTER_ADDRESS,
      abi: EsGoalVesterABI,
      functionName: "claim",
      args: [id],
    });

  return {
    cashOutInstant,
    startVesting,
    claimPosition,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}
