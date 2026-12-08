// One-time bootstrap for a cluster:
//   1. mock USDC mint whose mint authority is the program's faucet PDA (anyone can faucet on devnet)
//   2. initialize the vault (oracle = keeper key, 40% of house profit -> Platform Reserve)
//   3. seed the House Pool with LP liquidity from the deployer
//   4. write goalfi-frontend/src/solana/deployment.json
import { generateKeyPairSigner, createKeyPairSignerFromBytes, lamports } from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import { getInitializeMint2Instruction, getMintSize, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CLUSTER, FRONTEND_SOLANA, ROOT, RPC_URL, loadSigner, makeClient } from "./env";

const SEED_LP_USDC = BigInt(process.env.SEED_LP ?? "25000");

const deployer = await loadSigner("deployer");
const oracle = await loadSigner("oracle");
const client = makeClient(deployer);
const rpc = client.rpc;

// 1. mock USDC
const mintPath = `${ROOT}.keys/usdc-mint-${CLUSTER}.json`;
let mintSigner;
if (existsSync(mintPath)) {
  mintSigner = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(mintPath, "utf8"))));
} else {
  mintSigner = await generateKeyPairSigner(true);
  const bytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", mintSigner.keyPair.privateKey)).slice(-32);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", mintSigner.keyPair.publicKey));
  writeFileSync(mintPath, JSON.stringify([...bytes, ...pub]));
}
const usdcMint = mintSigner.address;

// deployment.json must exist before the SDK (which reads it) is imported
const deploymentPath = `${FRONTEND_SOLANA}deployment.json`;
writeFileSync(
  deploymentPath,
  JSON.stringify(
    {
      cluster: CLUSTER,
      // deployment.json ships in the public web bundle: set PUBLIC_RPC_URL if RPC_URL carries an API key
      rpcUrl: process.env.PUBLIC_RPC_URL ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : RPC_URL),
      programId: "3YGNQXegT7ALx2tnxqsPbeXmW1DfMcNvczhmPbQv7Fae",
      usdcMint,
      oracle: oracle.address,
    },
    null,
    2,
  ) + "\n",
);
const sdk = await import("../../goalfi-frontend/src/solana/sdk");

const mintInfo = await rpc.getAccountInfo(usdcMint, { encoding: "base64" }).send();
if (!mintInfo.value) {
  const [faucetAuthority] = await sdk.findFaucetAuthorityPda();
  const space = getMintSize();
  const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(space)).send();
  await client.sendTransaction([
    getCreateAccountInstruction({
      payer: deployer,
      newAccount: mintSigner,
      lamports: lamports(rent),
      space,
      programAddress: TOKEN_PROGRAM_ADDRESS,
    }),
    getInitializeMint2Instruction({ mint: usdcMint, decimals: 6, mintAuthority: faucetAuthority }),
  ]);
  console.log("✓ mock USDC mint", usdcMint);
} else console.log("• mock USDC mint exists", usdcMint);

// 2. vault
const vaultAddr = await sdk.vaultAddress();
const vaultInfo = await rpc.getAccountInfo(vaultAddr, { encoding: "base64" }).send();
if (!vaultInfo.value) {
  const ix = await sdk.getInitializeInstructionAsync({
    authority: deployer,
    usdcMint,
    oracle: oracle.address, reserveShareBps: 4000, maxOddsAge: 1800n, faucetEnabled: true,
  });
  await client.sendTransaction([ix]);
  console.log("✓ vault initialized", vaultAddr);
} else console.log("• vault exists", vaultAddr);

// fund the oracle so it can pay rent for markets
const oracleBal = await rpc.getBalance(oracle.address).send();
if (oracleBal.value < 500_000_000n) {
  const { getTransferSolInstruction } = await import("@solana-program/system");
  await client.sendTransaction([
    getTransferSolInstruction({ source: deployer, destination: oracle.address, amount: lamports(1_000_000_000n) }),
  ]);
  console.log("✓ funded oracle with 1 SOL");
}

// 3. seed LP
const state = await sdk.fetchVaultState(rpc);
if (state && state.shareSupply === 0n && SEED_LP_USDC > 0n) {
  const calls = Number(SEED_LP_USDC / 1000n);
  for (let i = 0; i < calls; i += 5) {
    const batch = [];
    for (let j = i; j < Math.min(calls, i + 5); j++) batch.push(...(await sdk.faucetIxs(deployer)));
    await client.sendTransaction(batch);
  }
  await client.sendTransaction(await sdk.depositIxs(deployer, SEED_LP_USDC * 1_000_000n));
  console.log(`✓ seeded House Pool with ${SEED_LP_USDC} USDC`);
}

const after = await sdk.fetchVaultState(rpc);
console.log("vault:", {
  tvl: after && sdk.formatUsdc(after.tvl),
  nav: after?.nav,
  shares: after && sdk.formatUsdc(after.shareSupply),
});
console.log("deployment.json ->", deploymentPath);
