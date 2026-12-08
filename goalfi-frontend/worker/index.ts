/**
 * Cloudflare Worker in front of the static GoalFi app (goalfi.fulinlabs.com).
 *
 * It replaces the nginx vhost / vercel.json rewrites:
 *   /matches/api/v1/*        -> GoalFi data API (dev.goalfi.io sends no CORS headers, so it must be same-origin)
 *   /vault/v6/risk-engine/*  -> GoalFi risk engine
 *   /rpc  (HTTP + WebSocket) -> Solana devnet RPC (QuickNode). The upstream URL embeds the auth token, so it is
 *                               a Worker secret and never reaches the bundle; the public devnet RPC rate-limits hard.
 * Everything else is a static asset with SPA fallback (see wrangler.jsonc).
 */
interface Env {
  ASSETS: Fetcher;
  GOALFI_BACKEND: string;
  /** e.g. https://<name>.solana-devnet.quiknode.pro/<token>/  (wrangler secret put SOLANA_RPC_UPSTREAM) */
  SOLANA_RPC_UPSTREAM?: string;
}

const BACKEND_PREFIXES = ["/matches/api/v1/", "/vault/v6/risk-engine/"];
const MAX_RPC_BODY = 256 * 1024;

async function proxyBackend(req: Request, url: URL, env: Env): Promise<Response> {
  const target = new URL(url.pathname + url.search, env.GOALFI_BACKEND);
  const headers = new Headers(req.headers);
  headers.delete("cookie");
  headers.delete("origin");
  headers.set("x-forwarded-host", url.host);
  return fetch(target, {
    method: req.method,
    headers,
    body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
    redirect: "manual",
  });
}

async function proxyRpc(req: Request, env: Env): Promise<Response> {
  const upstream = env.SOLANA_RPC_UPSTREAM;
  if (!upstream) return new Response("rpc upstream not configured", { status: 503 });

  // Subscriptions (signature confirmations): hand the upgrade straight to the upstream.
  if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
    return fetch(upstream, { headers: { upgrade: "websocket" } });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: { allow: "POST" } });

  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_RPC_BODY) return new Response("body too large", { status: 413 });
  const res = await fetch(upstream, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body,
  });
  // Never echo upstream headers (they can name the endpoint); keep only what the client needs.
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": res.headers.get("content-type") ?? "application/json", "cache-control": "no-store" },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/rpc" || url.pathname === "/rpc/") return proxyRpc(req, env);
    if (BACKEND_PREFIXES.some((p) => url.pathname.startsWith(p))) return proxyBackend(req, url, env);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
