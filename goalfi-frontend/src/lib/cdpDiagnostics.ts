import * as Sentry from "@sentry/react";
import { BaseError, encodeFunctionData, type Abi, type PublicClient } from "viem";
import { describeContractError } from "@/lib/contractErrors";

/**
 * Coinbase's bundler answers a reverting user operation with one generic line
 * ("failed to estimate gas for user operation: useroperation reverted: execution reverted")
 * and no revert data. The same calls simulated against our own RPC from the smart account
 * return the real revert, so a failed send is re-run as a simulation to name the cause.
 */
export interface DiagnosableCall {
  address: `0x${string}`;
  abi: Abi | readonly unknown[];
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
}

export interface CallDiagnosis {
  /** Index of the call that reverted, in submission order. */
  callIndex: number;
  functionName: string;
  /** One readable line: the decoded custom error, or viem's short message. */
  reason: string;
}

/**
 * Simulates `calls` in order from `account` (so an `approve` is in effect for the call after
 * it) and reports the first one that reverts. Resolves `null` when nothing reverts or the RPC
 * cannot simulate — this runs inside an error path and must never throw or hang the UI.
 */
export async function diagnoseFailedCalls(
  client: Pick<PublicClient, "simulateCalls"> | undefined,
  account: `0x${string}`,
  calls: DiagnosableCall[],
): Promise<CallDiagnosis | null> {
  if (!client || calls.length === 0) return null;
  try {
    const { results } = await client.simulateCalls({
      account,
      calls: calls.map((c) => ({
        to: c.address,
        data: encodeFunctionData({ abi: c.abi, functionName: c.functionName, args: c.args }),
        value: c.value ?? 0n,
      })),
    });
    const callIndex = results.findIndex((r) => r.status === "failure");
    if (callIndex === -1) return null;
    const failed = results[callIndex] as { error?: unknown };
    const reason = failed.error instanceof BaseError || failed.error instanceof Error
      ? describeContractError(failed.error, "execution reverted", { keepSelector: true })
      : "execution reverted";
    return { callIndex, functionName: calls[callIndex].functionName, reason };
  } catch {
    return null;
  }
}

/** Sentry capture for a failed smart-wallet send, tagged so CDP outages and our reverts split. */
export function reportCdpFailure(
  error: unknown,
  context: { account: `0x${string}`; calls: DiagnosableCall[]; diagnosis: CallDiagnosis | null },
): void {
  try {
    Sentry.captureException(error, {
      tags: {
        area: "cdp-send-user-operation",
        reverted_call: context.diagnosis?.functionName ?? "unknown",
        simulated: context.diagnosis ? "revert-found" : "no-revert-found",
      },
      extra: {
        account: context.account,
        calls: context.calls.map((c) => ({ to: c.address, fn: c.functionName, value: String(c.value ?? 0n) })),
        reason: context.diagnosis?.reason,
        original: error instanceof Error ? error.message : String(error),
      },
    });
  } catch {
    /* telemetry must never break the send path */
  }
}

/**
 * The paymaster's policy refusals ("policy rejected: called address not in allowlist: 0x…",
 * global budget spent) are our CDP configuration, not a revert, so a simulation cannot see them.
 * Returns a plain sentence for the player and names the cause for whoever reads the logs.
 */
export function describePaymasterPolicyError(error: unknown): string | null {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const allow = text.match(/not in allowlist:?\s*(0x[0-9a-fA-F]{40})/i);
  if (allow) {
    return `Gas sponsorship refused: contract ${allow[1]} is not on the paymaster allowlist. Nothing was sent; please contact support.`;
  }
  if (/policy rejected|request denied/i.test(text)) {
    return "Gas sponsorship was refused by the paymaster policy. Nothing was sent; please try again shortly or contact support.";
  }
  return null;
}

/**
 * The bundler's "failed to prepare calls: failed to estimate gas for user operation: ... reverted"
 * line when our own simulation could not name the revert. Plain sentence, nothing was sent.
 */
export function describeBundlerFailure(error: unknown): string | null {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/failed to (prepare calls|estimate gas)|useroperation reverted/i.test(text)) {
    return "The bet could not be placed: the network rejected the transaction before sending it. Your stake was not taken. Please try again, and if it keeps happening contact support.";
  }
  return null;
}
