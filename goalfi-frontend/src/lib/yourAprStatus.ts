import type { YourApr } from "@/hooks/useYourApr";

/**
 * The copy for every non-`live` state. Each is a real product state, not an error.
 *
 * `pending-deposit-data` used to come back for EVERY wallet — the engine had no per-user
 * ledger at all — so the copy blamed indexing in general. Since api-issues #1 the engine falls
 * back to reading deposits and withdrawals off the vault's own on-chain events, so the state
 * resolves per wallet: seeing it now means no deposit is visible for THIS wallet, not that the
 * feature is off for everyone. The copy says that instead.
 */
export const yourAprStatusNote = (apr: YourApr): string | null => {
  if (apr.unavailableReason) return apr.unavailableReason;
  switch (apr.status) {
    case "building":
      // §4.4: annualizing a 0.1% gain over 2 days reads as several thousand percent, so no
      // figure is shown until the minimum holding period passes.
      return apr.daysUntilLive && apr.daysUntilLive > 0
        ? `Building your track record… ${apr.daysUntilLive} ${
            apr.daysUntilLive === 1 ? "day" : "days"
          } left`
        : "Building your track record…";
    case "no-position":
      return "Add liquidity to start earning a return.";
    case "pending-deposit-data":
      return "No on-chain deposit found for this wallet yet — your return appears once one is indexed.";
    case "live":
      return null;
    default:
      return apr.loading ? "Loading…" : null;
  }
};
