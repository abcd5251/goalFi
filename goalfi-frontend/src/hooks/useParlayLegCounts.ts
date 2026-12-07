import { useSyncExternalStore } from "react";
import { getAllowedParlayLegCounts, subscribeParlayLegCounts, type ParlaySize } from "@/lib/parlayUtils";

/** The allowed parlay leg counts, re-rendering if a served value replaces the default. */
export function useParlayLegCounts(): readonly ParlaySize[] {
  return useSyncExternalStore(subscribeParlayLegCounts, getAllowedParlayLegCounts, getAllowedParlayLegCounts);
}
