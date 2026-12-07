import { getSmartParlay } from "@/lib/api";
import { isSmartParlayLive, smartParlayBundleLegs, toFeedSmartParlay } from "@/lib/smartParlay";
import type { FeedItem } from "@/types/domain";

/**
 * The current smart parlay, or null when there is none worth showing: no parlay served
 * (`INSUFFICIENT_CANDIDATES`), already past its earliest betting lock, or a leg count the
 * signer would refuse.
 */
export const fetchLiveSmartParlay = async (): Promise<FeedItem | null> => {
  const [fresh] = toFeedSmartParlay(await getSmartParlay(3));
  if (!fresh || !isSmartParlayLive(fresh.bettingClosesAt, Date.now())) return null;
  return smartParlayBundleLegs(fresh) ? fresh : null;
};
