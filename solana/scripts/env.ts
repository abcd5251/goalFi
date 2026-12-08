// Shared script environment: cluster selection, keypairs, Kit clients.
import { createClient, createKeyPairSignerFromBytes, getBase58Encoder, type KeyPairSigner } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer } from "@solana/kit-plugin-signer";
import { readFileSync } from "node:fs";

export const ROOT = new URL("..", import.meta.url).pathname;
export const FRONTEND_SOLANA = new URL("../../goalfi-frontend/src/solana/", import.meta.url).pathname;

export const CLUSTER = (process.env.CLUSTER ?? "localnet") as "localnet" | "devnet";
// A QuickNode endpoint can be given as QUICK_NODE_BASE_URL + QUICK_NODE_AUTH_TOKEN (solana/.env, gitignored;
// Bun loads it automatically). It is used for devnet unless RPC_URL is set, and never written to deployment.json.
const QUICK_NODE =
  process.env.QUICK_NODE_BASE_URL && process.env.QUICK_NODE_AUTH_TOKEN
    ? `${process.env.QUICK_NODE_BASE_URL.replace(/\/+$/, "")}/${process.env.QUICK_NODE_AUTH_TOKEN.replace(/^\/+|\/+$/g, "")}/`
    : undefined;
const PUBLIC_DEVNET_RPC = "https://api.devnet.solana.com";
const PUBLIC_DEVNET_WS = "wss://api.devnet.solana.com";
const QUOTA_COOLDOWN_MS = 15 * 60_000;

/** False when the endpoint answers 429 / 5xx (e.g. QuickNode's daily request quota is used up) or not at all. */
async function rpcUsable(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"jsonrpc":"2.0","id":1,"method":"getHealth"}',
      signal: AbortSignal.timeout(8_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

const QUICK_NODE_ON = CLUSTER === "devnet" && !!QUICK_NODE && !process.env.RPC_URL && (await rpcUsable(QUICK_NODE));
if (CLUSTER === "devnet" && QUICK_NODE && !process.env.RPC_URL && !QUICK_NODE_ON) {
  console.warn("QuickNode is over quota or unreachable: using the public devnet RPC");
}
const DEVNET_RPC = QUICK_NODE_ON ? QUICK_NODE : undefined;

// Runtime fallback: once QuickNode answers 429 / 5xx (quota used up mid-run), JSON-RPC calls go to the public
// devnet RPC for QUOTA_COOLDOWN_MS, then QuickNode is tried again. Only HTTP calls to the QuickNode URL are touched.
if (DEVNET_RPC) {
  const realFetch = globalThis.fetch;
  let publicUntil = 0;
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
    if (!url || !url.startsWith(DEVNET_RPC)) return realFetch(input, init);
    if (Date.now() < publicUntil) return realFetch(PUBLIC_DEVNET_RPC, init);
    const res = await realFetch(input, init).catch(() => null);
    if (res && res.status !== 429 && res.status < 500) return res;
    if (Date.now() >= publicUntil) console.warn(`QuickNode ${res ? `HTTP ${res.status}` : "unreachable"}: public devnet RPC for 15 min`);
    publicUntil = Date.now() + QUOTA_COOLDOWN_MS;
    return realFetch(PUBLIC_DEVNET_RPC, init);
  };
  globalThis.fetch = Object.assign(wrapped, realFetch) as typeof fetch;
}

export const RPC_URL =
  process.env.RPC_URL ?? DEVNET_RPC ?? (CLUSTER === "devnet" ? PUBLIC_DEVNET_RPC : "http://127.0.0.1:8899");
// Subscriptions (transaction confirmations) use the public devnet websocket: they are few, and it keeps them
// working when the QuickNode quota is used up.
export const WS_URL = process.env.WS_URL ?? (CLUSTER === "devnet" ? PUBLIC_DEVNET_WS : "ws://127.0.0.1:8900");
export const GOALFI_API = process.env.GOALFI_API ?? "https://dev.goalfi.io/matches/api/v1";

/** Parse a secret key given as a JSON byte array ("[1,2,...]") or base58 (64-byte keypair). */
function parseKey(raw: string): Uint8Array {
  const t = raw.trim();
  if (t.startsWith("[")) return new Uint8Array(JSON.parse(t));
  return new Uint8Array(getBase58Encoder().encode(t));
}

/**
 * Key lookup order for `name` (e.g. "oracle"):
 *   1. env `<NAME>_KEY`      JSON byte array or base58 secret (VPS-friendly)
 *   2. env `<NAME>_KEYPATH`  path to a Solana keypair JSON file
 *   3. `<KEYS_DIR or solana/.keys>/<name>.json`
 * A name containing "/" is treated as a file path.
 */
export async function loadSigner(name: "deployer" | "oracle" | string): Promise<KeyPairSigner> {
  const up = name.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const inline = !name.includes("/") ? process.env[`${up}_KEY`] : undefined;
  if (inline) return createKeyPairSignerFromBytes(parseKey(inline));
  const envPath = !name.includes("/") ? process.env[`${up}_KEYPATH`] : undefined;
  const dir = process.env.KEYS_DIR ? process.env.KEYS_DIR.replace(/\/?$/, "/") : `${ROOT}.keys/`;
  const path = envPath ?? (name.includes("/") ? name : `${dir}${name}.json`);
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, "utf8"))));
}

/** True when a key for `name` is configured through env (inline or path). */
export function hasEnvKey(name: string): boolean {
  const up = name.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  return !!(process.env[`${up}_KEY`] || process.env[`${up}_KEYPATH`]);
}

export function makeClient(s: KeyPairSigner) {
  return createClient()
    .use(signer(s))
    .use(solanaRpc({ rpcUrl: RPC_URL, rpcSubscriptionsUrl: WS_URL, transactionConfig: { version: 0 } }));
}

export type ScriptClient = ReturnType<typeof makeClient>;
