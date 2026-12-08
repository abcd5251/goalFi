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
const DEVNET_RPC = CLUSTER === "devnet" ? QUICK_NODE : undefined;
export const RPC_URL =
  process.env.RPC_URL ?? DEVNET_RPC ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899");
export const WS_URL =
  process.env.WS_URL ?? DEVNET_RPC?.replace(/^http/, "ws") ?? (CLUSTER === "devnet" ? "wss://api.devnet.solana.com" : "ws://127.0.0.1:8900");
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
