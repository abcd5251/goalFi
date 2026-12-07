/**
 * esGOAL claim epoch resolution.
 *
 * `SubLedgerADistributor` exposes no `currentEpoch()` — only `roots(epoch)` and
 * `isClaimed(epoch, account)`. The risk-engine allocation endpoint
 * (`GET /esgoal/allocation?epoch=&wallet=`) needs an explicit epoch, so we take the engine's
 * own `currentEpoch` and probe backwards from it against the contract.
 *
 * ⚠️ An epoch is a **WEEK index since programme start**, not a day index. This file used to
 * compute `floor(unixSeconds / 86400)` on the assumption that roots were published daily. They
 * are not: Sub-Ledger A §5.3 accrues daily but *batches weekly*, precisely so each LP ends up
 * with one 365-day unlock clock per week instead of one per day. The day index put the probe
 * around epoch 20,700 while the live programme was on epoch 5, so no allocation could ever be
 * found and the claim UI was permanently empty.
 *
 * The origin is `SUBLEDGER_A_START_UNIX`, which is engine-side config and not published, so the
 * index cannot be derived client-side at all — it has to be read from `/esgoal/status` or
 * `/esgoal/position` (both carry `currentEpoch`). That is why `candidateEpochs` now takes it
 * rather than computing it.
 */

/** How many weekly epochs back to probe. Each costs two on-chain reads. */
export const EPOCH_LOOKBACK = 14;

const ZERO_ROOT = "0x0000000000000000000000000000000000000000000000000000000000000000";

/**
 * Newest-first list of epochs worth probing, counting back from the engine's current one.
 *
 * `currentEpoch` comes from `/esgoal/status` or `/esgoal/position`. Passing `undefined` — the
 * engine unreachable, or a response that predates the field — yields an empty list rather than
 * a guess: a guessed origin probes the wrong epochs entirely, which is the failure this
 * function was rewritten to remove. Nothing to probe is the honest answer, and it costs the
 * user nothing but an empty claim list.
 */
export function candidateEpochs(
  currentEpoch: number | undefined,
  lookback: number = EPOCH_LOOKBACK,
): number[] {
  if (typeof currentEpoch !== "number" || !Number.isFinite(currentEpoch) || currentEpoch < 0) {
    return [];
  }
  const latest = Math.floor(currentEpoch);
  const epochs: number[] = [];
  for (let e = latest; e > latest - lookback && e >= 0; e--) {
    epochs.push(e);
  }
  return epochs;
}

/** A root is published when it is non-zero. */
export function hasPublishedRoot(root: string | undefined | null): boolean {
  if (!root) return false;
  return root.toLowerCase() !== ZERO_ROOT;
}

export type EpochProbe = {
  epoch: number;
  /** Merkle root from `roots(epoch)`, or undefined if the read failed. */
  root?: string;
  /** Result of `isClaimed(epoch, wallet)`, or undefined if the read failed. */
  claimed?: boolean;
};

/**
 * Narrow probed epochs down to those actually worth fetching an allocation for:
 * a root must be published, and the wallet must not have claimed it yet.
 *
 * Failed reads (`root`/`claimed` undefined) are excluded rather than assumed
 * claimable — offering a claim that reverts is worse than showing nothing.
 */
export function selectUnclaimedEpochs(probes: EpochProbe[]): number[] {
  return probes
    .filter((p) => hasPublishedRoot(p.root) && p.claimed === false)
    .map((p) => p.epoch)
    .sort((a, b) => b - a);
}
