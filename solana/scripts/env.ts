// Shared script environment: cluster selection, keypairs, Kit clients.
import { createClient, createKeyPairSignerFromBytes, type KeyPairSigner } from "@solana/kit";
import { solanaRpc } from "@solana/kit-plugin-rpc";
import { signer } from "@solana/kit-plugin-signer";
import { readFileSync } from "node:fs";

export const ROOT = new URL("..", import.meta.url).pathname;
export const FRONTEND_SOLANA = new URL("../../goalfi-frontend/src/solana/", import.meta.url).pathname;

export const CLUSTER = (process.env.CLUSTER ?? "localnet") as "localnet" | "devnet";
export const RPC_URL =
  process.env.RPC_URL ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899");
export const WS_URL =
  process.env.WS_URL ?? (CLUSTER === "devnet" ? "wss://api.devnet.solana.com" : "ws://127.0.0.1:8900");
export const GOALFI_API = process.env.GOALFI_API ?? "https://dev.goalfi.io/matches/api/v1";

export async function loadSigner(name: "deployer" | "oracle" | string): Promise<KeyPairSigner> {
  const path = name.includes("/") ? name : `${ROOT}.keys/${name}.json`;
  return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path, "utf8"))));
}

export function makeClient(s: KeyPairSigner) {
  return createClient()
    .use(signer(s))
    .use(solanaRpc({ rpcUrl: RPC_URL, rpcSubscriptionsUrl: WS_URL, transactionConfig: { version: 0 } }));
}

export type ScriptClient = ReturnType<typeof makeClient>;
