// @vitest-environment node
// Runs in node, not jsdom: viem builds a `new Request(url, init)` with an
// `AbortSignal.timeout` signal, and jsdom's Request rejects node's signal
// object outright — the transport never gets as far as fetch.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPublicClient } from "viem";
import { baseSepolia } from "viem/chains";
import { baseSepoliaRpcUrls, baseSepoliaTransport } from "@/config/rpc";

/**
 * Base's public RPC (https://sepolia.base.org) fronts its nodes with proxyd,
 * which answers -32011 "no backend is currently healthy to serve traffic" when
 * the pool serving state reads is down. When that happens the cheap methods
 * (eth_chainId, eth_blockNumber) keep answering while every eth_call /
 * eth_getBalance fails — so the app looks half-broken rather than offline.
 * A single-transport config has nowhere to go; these tests pin the failover.
 */

const NO_HEALTHY_BACKEND = {
  jsonrpc: "2.0",
  id: 1,
  error: { code: -32011, message: "no backend is currently healthy to serve traffic" },
};

// `new Request(url)` normalises a bare origin to a trailing slash, so the URLs
// that reach fetch are not string-identical to the ones we configured.
const sameEndpoint = (a: string, b: string) => new URL(a).href === new URL(b).href;

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Base Sepolia RPC transport", () => {
  it("has more than one endpoint, so one provider going down is not fatal", () => {
    expect(baseSepoliaRpcUrls.length).toBeGreaterThan(1);
  });

  it("fails over to the next endpoint when one answers -32011", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      seen.push(String(url));
      if (sameEndpoint(String(url), baseSepoliaRpcUrls[0])) return jsonResponse(NO_HEALTHY_BACKEND);
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: "0x2a" });
    }));

    const client = createPublicClient({ chain: baseSepolia, transport: baseSepoliaTransport });

    await expect(client.getBlockNumber({ cacheTime: 0 })).resolves.toBe(42n);
    expect(sameEndpoint(seen[0], baseSepoliaRpcUrls[0])).toBe(true);
    expect(sameEndpoint(seen[1], baseSepoliaRpcUrls[1])).toBe(true);
  });

  it("does not shop a genuine revert around every endpoint", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = createPublicClient({ chain: baseSepolia, transport: baseSepoliaTransport });

    await expect(
      client.call({ to: "0x4200000000000000000000000000000000000006", data: "0x06fdde03" }),
    ).rejects.toThrow(/execution reverted/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // CI passes `VITE_RPC_URL: ${{ secrets.VITE_RPC_URL }}`, which is the empty
  // string when the secret is unset — not undefined. An empty entry would build
  // an `http("")` transport that resolves against the page origin and fails
  // every request, so it has to be dropped rather than merely defaulted.
  it("drops VITE_RPC_URL when the CI secret is unset", async () => {
    vi.stubEnv("VITE_RPC_URL", "");
    vi.resetModules();
    const { baseSepoliaRpcUrls: urls } = await import("@/config/rpc");
    expect(urls).not.toContain("");
    expect(urls.every((url) => url.startsWith("https://"))).toBe(true);
    expect(urls.length).toBeGreaterThan(1);
  });

  it("puts VITE_RPC_URL first when it is set", async () => {
    vi.stubEnv("VITE_RPC_URL", "https://rpc.example.test");
    vi.resetModules();
    const { baseSepoliaRpcUrls: urls } = await import("@/config/rpc");
    expect(urls[0]).toBe("https://rpc.example.test");
    expect(urls.length).toBeGreaterThan(1);
  });
});
