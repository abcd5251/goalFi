import { fallback, http } from "viem";

/**
 * Base Sepolia RPC endpoints, tried in order.
 *
 * Base's own public endpoint (https://sepolia.base.org) sits behind proxyd,
 * which routes by method: eth_chainId / eth_blockNumber / eth_getBlockByNumber
 * come off a cache-and-consensus layer, while anything needing node state
 * (eth_call, eth_getBalance, eth_getCode, eth_estimateGas, eth_gasPrice,
 * eth_getTransactionCount) goes to a backend pool. When that pool is unhealthy
 * it answers -32011 "no backend is currently healthy to serve traffic" for the
 * state methods and keeps serving the cheap ones — so every contract read and
 * balance in the app fails while the wallet still reports a connected chain.
 * It is a free endpoint Base documents as unsuitable for production, and this
 * outage mode is entirely on their side; there is no request pattern of ours
 * that avoids it.
 *
 * Hence a list rather than one URL: viem's `fallback` walks it on any transport
 * or non-user RPC error, so a provider in that state costs one wasted request
 * instead of a broken page. Base's endpoint stays last as a backstop.
 *
 * The real fix is a dedicated provider — set VITE_RPC_URL to a CDP/Alchemy node
 * URL and it becomes the primary, with these public nodes still behind it.
 */
export const baseSepoliaRpcUrls: readonly string[] = [
  import.meta.env.VITE_RPC_URL,
  "https://base-sepolia-rpc.publicnode.com",
  "https://base-sepolia.drpc.org",
  "https://base-sepolia.gateway.tenderly.co",
  "https://sepolia.base.org",
].filter((url): url is string => Boolean(url));

/**
 * Deliberately unranked: viem's `rank` option pings with `net_listening`, which
 * a proxyd in this exact failure state answers happily — so ranking would keep
 * the broken endpoint on top. Fixed order plus per-request failover is what
 * actually survives a method-specific outage.
 */
export const baseSepoliaTransport = fallback(baseSepoliaRpcUrls.map((url) => http(url)));
