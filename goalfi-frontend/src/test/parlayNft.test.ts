import { describe, expect, it } from "vitest";
import { parlayNftExplorerUrl } from "@/lib/parlayNft";
import { PARLAY_NFT_ADDRESS } from "@/config/constants";

describe("parlayNftExplorerUrl", () => {
  it("links the ticket's NFT — its token id is the ticket id", () => {
    expect(parlayNftExplorerUrl("950000000001")).toBe(
      `https://sepolia.basescan.org/nft/${PARLAY_NFT_ADDRESS}/950000000001`,
    );
  });

  it("refuses anything that is not a numeric ticket id", () => {
    expect(parlayNftExplorerUrl("")).toBeNull();
    expect(parlayNftExplorerUrl("pl-123")).toBeNull();
  });
});
