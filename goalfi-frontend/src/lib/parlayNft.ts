import { PARLAY_NFT_ADDRESS } from "@/config/constants";

/**
 * Every parlay is minted as an NFT whose token id IS the ticket id: `placeBet` calls
 * `PARLAY_NFT.mintWithId(player, ticketId)` when `isParlay` (singles mint nothing). The
 * token cannot be transferred (`TransfersDisabled`), so resale needs a contract change.
 *
 * Whether the ticket screen surfaces this link is Tomas's call (parlay spec §4, D-P1);
 * this is the link if it does. Base Sepolia until mainnet.
 */
const EXPLORER_NFT_BASE = "https://sepolia.basescan.org/nft";

export function parlayNftExplorerUrl(ticketId: string | bigint): string | null {
  const id = String(ticketId).trim();
  if (!/^\d+$/.test(id)) return null;
  return `${EXPLORER_NFT_BASE}/${PARLAY_NFT_ADDRESS}/${id}`;
}
