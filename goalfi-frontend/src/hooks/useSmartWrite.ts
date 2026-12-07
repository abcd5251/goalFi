import { useEffect, useState } from "react";
import { useWriteContract, useWaitForTransactionReceipt, usePublicClient } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { baseSepolia } from "wagmi/chains";
import { useCurrentUser, useSendUserOperation } from "@coinbase/cdp-hooks";
import { encodeFunctionData, type Abi } from "viem";
import { describeBundlerFailure, describePaymasterPolicyError, diagnoseFailedCalls, reportCdpFailure } from "@/lib/cdpDiagnostics";

export type SmartWriteCall = {
  address: `0x${string}`;
  abi: Abi | readonly unknown[];
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
};

/** wagmi keys every contract read `["readContract", …]` or `["readContracts", …]`. */
export function isWagmiContractRead(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === "readContract" || queryKey[0] === "readContracts";
}

// The first re-read can land on an RPC node still a block behind the one that served the
// receipt, so it is repeated — the same cadence the Profile wallet refresh already uses.
const REFRESH_FOLLOWUPS_MS = [2_000, 6_000];

export function useSmartWrite() {
  const queryClient = useQueryClient();
  const publicClient = usePublicClient();
  const { currentUser } = useCurrentUser();
  const { writeContract, writeContractAsync, data: wagmiHash, isPending: wagmiPending, error: wagmiError, reset: wagmiReset } = useWriteContract();
  const { sendUserOperation, data: userOpData, status: userOpStatus, error: userOpError } = useSendUserOperation();

  const smartAccount = currentUser?.evmSmartAccounts?.[0] as `0x${string}` | undefined;
  const isSmartAccount = !!smartAccount;

  // The CDP hook keeps the PREVIOUS operation's `data` and `error` until the next one resolves.
  // Handed straight to callers, a second bet or deposit in one session was matched against the
  // old hash (whose receipt is cached as a success, so "Bet placed" showed before the new tx was
  // mined) or the old error. `write` snapshots whatever result is on display when it starts, and
  // `hash` / `error` below hide exactly that snapshot until a different one arrives.
  //
  // A user operation that reverts inside a bundle still lands in a *successful* bundle
  // transaction, and the CDP hook keeps that transaction's hash in `data` while it reports the
  // operation as failed. Handing that hash out would let a receipt watcher celebrate a reverted
  // bet, trade or deposit, so it is only exposed once the operation itself completed.
  const rawHash = isSmartAccount
    ? (userOpStatus === "success" ? (userOpData?.transactionHash as `0x${string}` | undefined) : undefined)
    : wagmiHash;
  const rawError = isSmartAccount ? (userOpError as Error | null) : (wagmiError as Error | null);
  const [previous, setPrevious] = useState<{ hash?: `0x${string}`; error?: Error | null }>({});

  /**
   * `awaitWallet` only matters for an external wallet: by default `write` returns as soon as the
   * request is handed to the wallet, so a rejection never throws. A caller that sequences a
   * follow-up on the result (an approve, then the swap) sets it, so rejecting the prompt
   * rejects this call instead of leaving the caller waiting on a transaction that never exists.
   */
  const write = async (calls: SmartWriteCall | SmartWriteCall[], options: { awaitWallet?: boolean } = {}) => {
    const callArray = Array.isArray(calls) ? calls : [calls];

    if (callArray.length === 0) return;

    setPrevious({ hash: rawHash, error: rawError });

    if (isSmartAccount) {
      const formattedCalls = callArray.map(c => ({
        to: c.address,
        data: encodeFunctionData({ abi: c.abi, functionName: c.functionName, args: c.args }),
        value: c.value ?? 0n
      }));
      
      try {
        console.log(`[SmartWrite] Sending UserOp (${formattedCalls.length} calls, Paymaster: true)`);
        await sendUserOperation({
          evmSmartAccount: smartAccount,
          network: "base-sepolia",
          calls: formattedCalls,
          useCdpPaymaster: true,
          dataSuffix: "0x62617365617070070080218021802180218021802180218021", // ERC-8021 attribution
        });
      } catch (err: unknown) {
        console.error("useSmartWrite: sendUserOperation failed", err);
        // CDP reports every revert as the same generic line; simulate the calls on our own RPC
        // to name the real reason, and tag the Sentry event so CDP outages and reverts split.
        const policy = describePaymasterPolicyError(err);
        if (policy) {
          reportCdpFailure(err, { account: smartAccount, calls: callArray, diagnosis: null });
          const refused = new Error(policy);
          (refused as Error & { cause?: unknown }).cause = err;
          throw refused;
        }
        const diagnosis = await diagnoseFailedCalls(publicClient, smartAccount, callArray);
        reportCdpFailure(err, { account: smartAccount, calls: callArray, diagnosis });
        if (diagnosis) {
          console.error(`[SmartWrite] simulation: call #${diagnosis.callIndex} (${diagnosis.functionName}) reverts — ${diagnosis.reason}`);
          const detailed = new Error(`${diagnosis.functionName} would revert: ${diagnosis.reason}`);
          (detailed as Error & { cause?: unknown }).cause = err;
          throw detailed;
        }
        // Simulation found nothing to name: never show the bundler's raw line to a player.
        const generic = describeBundlerFailure(err);
        if (generic) {
          const friendly = new Error(generic);
          (friendly as Error & { cause?: unknown }).cause = err;
          throw friendly;
        }
        throw err;
      }
    } else {
      if (callArray.length > 1) {
        throw new Error("EOA does not support multiple calls in a single transaction via useSmartWrite yet.");
      }
      const c = callArray[0];
      console.log(`[SmartWrite] Falling back to EOA writeContract for ${c.address}.${c.functionName}`);
      const request = { 
        address: c.address, 
        abi: c.abi, 
        functionName: c.functionName, 
        args: c.args, 
        chain: baseSepolia, 
        value: c.value ?? 0n, 
        account: undefined 
      } as unknown as Parameters<typeof writeContract>[0];
      if (options.awaitWallet) await writeContractAsync(request);
      else writeContract(request);
    }
  };

  const hash = rawHash !== undefined && rawHash === previous.hash ? undefined : rawHash;
  const error = rawError && rawError === previous.error ? null : rawError;

  const isPending = isSmartAccount ? userOpStatus === "pending" : wagmiPending;

  // Every wagmi read is cached for 30s and the USDC balance is otherwise re-read only by a
  // 15s poll, so without this the stake sheets show the pre-transaction balance after any
  // bet, trade or deposit. Not cancelled on unmount: the sheet that sent the write usually
  // closes on success, and the follow-ups are still wanted.
  const confirmed = useWaitForTransactionReceipt({ hash }).isSuccess;
  useEffect(() => {
    if (!confirmed) return;
    const refresh = () => void queryClient.invalidateQueries({ predicate: (q) => isWagmiContractRead(q.queryKey) });
    refresh();
    REFRESH_FOLLOWUPS_MS.forEach((delay) => window.setTimeout(refresh, delay));
  }, [confirmed, hash, queryClient]);

  return { write, isPending, error, hash, reset: wagmiReset };
}
