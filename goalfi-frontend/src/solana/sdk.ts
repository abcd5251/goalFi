/**
 * GoalFi on Solana: one SDK shared by the web app and the keeper (`solana/keeper`).
 * Relative imports only, so Bun can load it outside Vite.
 */
import {
  AccountRole,
  address,
  getBase58Decoder,
  getBase64Encoder,
  type Address,
  type Base58EncodedBytes,
  type ReadonlyUint8Array,
  type Instruction,
  type Rpc,
  type SolanaRpcApi,
  type TransactionSigner,
} from "@solana/kit";
import {
  TOKEN_PROGRAM_ADDRESS,
  fetchMaybeToken,
  fetchMint,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
} from "@solana-program/token";
import {
  BET_DISCRIMINATOR,
  GOALFI_VAULT_PROGRAM_ADDRESS,
  MARKET_DISCRIMINATOR,
  fetchMaybeMarket,
  fetchMaybeVault,
  findBetPda,
  findMarketPda,
  findShareMintPda,
  findVaultPda,
  findVaultTokenPda,
  getBetDecoder,
  getClaimInstructionAsync,
  getDepositInstructionAsync,
  getFaucetInstructionAsync,
  getMarketDecoder,
  getPlaceBetInstructionAsync,
  getPlaceParlayInstructionAsync,
  getSettleParlayInstructionAsync,
  getWithdrawInstructionAsync,
  type Bet,
  type Market,
  type Vault,
} from "./client";
import deployment from "./deployment.json";
import { exitFeeBps, reserveTier } from "./risk";

export * from "./client";
export { deployment };

export type GoalFiRpc = Rpc<SolanaRpcApi>;

export const PROGRAM_ID = GOALFI_VAULT_PROGRAM_ADDRESS;
export const USDC_MINT = address(deployment.usdcMint);
export const USDC_DECIMALS = 6;

export const MARKET_STATUS = ["open", "suspended", "settled", "voided"] as const;
export const BET_STATUS = ["open", "won", "lost", "refunded"] as const;
/** Match ids at or above this are sandbox markets made by the e2e walkthrough, never real fixtures. */
export const SANDBOX_MATCH_ID = 1_000_000_000_000_000n;
export const isSandboxMarket = (matchId: bigint) => matchId >= SANDBOX_MATCH_ID;

// ───────────────────────── addresses ─────────────────────────

export const vaultAddress = async () => (await findVaultPda())[0];
export const vaultTokenAddress = async () => (await findVaultTokenPda())[0];
export const shareMintAddress = async () => (await findShareMintPda())[0];
export const marketAddress = async (matchId: bigint | number | string) =>
  (await findMarketPda({ matchId: BigInt(matchId) }))[0];
export const betAddress = async (user: Address, nonce: bigint) => (await findBetPda({ user, nonce }))[0];

export async function ata(owner: Address, mint: Address): Promise<Address> {
  const [a] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return a;
}

/** A u64 ticket nonce: ms timestamp x 1000 + random, unique per wallet in practice. */
export function newNonce(): bigint {
  return BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
}

// ───────────────────────── instructions ─────────────────────────

async function createAtaIx(payer: TransactionSigner, owner: Address, mint: Address): Promise<Instruction> {
  return getCreateAssociatedTokenIdempotentInstructionAsync({ payer, owner, mint });
}

export async function faucetIxs(user: TransactionSigner): Promise<Instruction[]> {
  const userUsdc = await ata(user.address, USDC_MINT);
  return [
    await createAtaIx(user, user.address, USDC_MINT),
    await getFaucetInstructionAsync({ user, usdcMint: USDC_MINT, userUsdc }),
  ];
}

export async function depositIxs(user: TransactionSigner, amount: bigint): Promise<Instruction[]> {
  const shareMint = await shareMintAddress();
  return [
    await createAtaIx(user, user.address, shareMint),
    await getDepositInstructionAsync({
      user,
      shareMint,
      vaultToken: await vaultTokenAddress(),
      userUsdc: await ata(user.address, USDC_MINT),
      userShares: await ata(user.address, shareMint),
      amount,
    }),
  ];
}

export async function withdrawIxs(user: TransactionSigner, shares: bigint): Promise<Instruction[]> {
  const shareMint = await shareMintAddress();
  return [
    await createAtaIx(user, user.address, USDC_MINT),
    await getWithdrawInstructionAsync({
      user,
      shareMint,
      vaultToken: await vaultTokenAddress(),
      userUsdc: await ata(user.address, USDC_MINT),
      userShares: await ata(user.address, shareMint),
      shares,
    }),
  ];
}

export interface Selection {
  matchId: bigint | number | string;
  /** 0 1X2, 1 Over/Under, 2 Handicap */
  marketType: number;
  selectionIndex: number;
  /** goals x1000, from the picked side's perspective */
  line: number;
  /** odds x1000 the user saw; the program refuses a worse price */
  minOdds: number;
}

export async function placeBetIxs(
  user: TransactionSigner,
  sel: Selection,
  stake: bigint,
): Promise<{ instructions: Instruction[]; nonce: bigint; bet: Address }> {
  const nonce = newNonce();
  const ix = await getPlaceBetInstructionAsync({
    user,
    vaultToken: await vaultTokenAddress(),
    market: await marketAddress(sel.matchId),
    userUsdc: await ata(user.address, USDC_MINT),
    nonce,
    marketType: sel.marketType,
    selection: sel.selectionIndex,
    line: sel.line,
    stake,
    minOdds: sel.minOdds,
  });
  return { instructions: [ix], nonce, bet: await betAddress(user.address, nonce) };
}

export async function placeParlayIxs(
  user: TransactionSigner,
  legs: Selection[],
  stake: bigint,
  minCombinedOdds: bigint,
): Promise<{ instructions: Instruction[]; nonce: bigint; bet: Address }> {
  const nonce = newNonce();
  const ix = await getPlaceParlayInstructionAsync({
    user,
    vaultToken: await vaultTokenAddress(),
    userUsdc: await ata(user.address, USDC_MINT),
    nonce,
    legs: legs.map((l) => ({ marketType: l.marketType, selection: l.selectionIndex, line: l.line, minOdds: l.minOdds })),
    stake,
    minCombinedOdds,
  });
  const markets = await Promise.all(legs.map((l) => marketAddress(l.matchId)));
  const withLegs: Instruction = {
    ...ix,
    accounts: [...ix.accounts, ...markets.map((a) => ({ address: a, role: AccountRole.WRITABLE }))],
  };
  return { instructions: [withLegs], nonce, bet: await betAddress(user.address, nonce) };
}

/** Pay out a settled bet. Anyone may send it; funds only go to the owner's USDC account. */
export async function claimIxs(payer: TransactionSigner, betAddr: Address, bet: Bet): Promise<Instruction[]> {
  const ownerUsdc = await ata(bet.owner, USDC_MINT);
  const ensureAta = await createAtaIx(payer, bet.owner, USDC_MINT);
  if (bet.kind === 0) {
    return [
      ensureAta,
      await getClaimInstructionAsync({
        vaultToken: await vaultTokenAddress(),
        market: bet.legs[0].market,
        bet: betAddr,
        ownerUsdc,
      }),
    ];
  }
  const ix = await getSettleParlayInstructionAsync({ vaultToken: await vaultTokenAddress(), bet: betAddr, ownerUsdc });
  const legs = bet.legs.slice(0, bet.legCount).map((l) => ({ address: l.market, role: AccountRole.READONLY }));
  return [ensureAta, { ...ix, accounts: [...ix.accounts, ...legs] }];
}

// ───────────────────────── reads ─────────────────────────

export interface VaultState {
  vault: Vault;
  balance: bigint;
  shareSupply: bigint;
  /** LP equity = balance - open stakes - unclaimed - reserve */
  lpEquity: bigint;
  /** Active TVL used by the red line = LP equity + reserve */
  tvl: bigint;
  free: bigint;
  /** NAV per gUSDC share (human, e.g. 1.0123) */
  nav: number;
  utilizationPct: number;
  exitFeeBps: number;
  reserveHealthPct: number;
  protectionTier: ReturnType<typeof reserveTier>["tier"];
  reserveCapBps: number;
}

export async function fetchVaultState(rpc: GoalFiRpc): Promise<VaultState | null> {
  const [vaultAddr, vaultToken, shareMint] = await Promise.all([vaultAddress(), vaultTokenAddress(), shareMintAddress()]);
  const [maybeVault, token, mint] = await Promise.all([
    fetchMaybeVault(rpc, vaultAddr),
    fetchMaybeToken(rpc, vaultToken),
    fetchMint(rpc, shareMint).catch(() => null),
  ]);
  if (!maybeVault.exists || !token.exists || !mint) return null;
  const vault = maybeVault.data;
  const balance = token.data.amount;
  const shareSupply = mint.data.supply;
  const owed = vault.openStakes + vault.unclaimed + vault.reserve;
  const lpEquity = balance > owed ? balance - owed : 0n;
  const tvl = lpEquity + vault.reserve;
  const free = tvl > vault.locked ? tvl - vault.locked : 0n;
  const tier = reserveTier(vault.reserve, tvl);
  return {
    vault,
    balance,
    shareSupply,
    lpEquity,
    tvl,
    free,
    nav: shareSupply === 0n ? 1 : Number((lpEquity * 1_000_000n) / shareSupply) / 1_000_000,
    utilizationPct: tvl === 0n ? 0 : Number((vault.locked * 10_000n) / tvl) / 100,
    exitFeeBps: exitFeeBps(vault.locked, tvl),
    reserveHealthPct: tier.healthPct,
    protectionTier: tier.tier,
    reserveCapBps: tier.capBps,
  };
}

export async function fetchMarket(rpc: GoalFiRpc, matchId: bigint | number | string): Promise<Market | null> {
  const m = await fetchMaybeMarket(rpc, await marketAddress(matchId));
  return m.exists ? m.data : null;
}

const b58 = getBase58Decoder();
const b64 = getBase64Encoder();

async function programAccounts<T>(
  rpc: GoalFiRpc,
  discriminator: ReadonlyUint8Array,
  decode: (bytes: Uint8Array) => T,
  extra: { offset: bigint; bytes: string }[] = [],
): Promise<{ address: Address; data: T }[]> {
  const filters = [
    { memcmp: { offset: 0n, bytes: b58.decode(discriminator) as Base58EncodedBytes, encoding: "base58" as const } },
    ...extra.map((f) => ({ memcmp: { offset: f.offset, bytes: f.bytes as Base58EncodedBytes, encoding: "base58" as const } })),
  ];
  const res = await rpc.getProgramAccounts(PROGRAM_ID, { encoding: "base64", filters }).send();
  const list = Array.isArray(res) ? res : (res as { value: typeof res }).value;
  return (list as unknown as { pubkey: Address; account: { data: [string, string] } }[]).map((r) => ({
    address: r.pubkey,
    data: decode(new Uint8Array(b64.encode(r.account.data[0]))),
  }));
}

export async function fetchAllMarkets(rpc: GoalFiRpc): Promise<{ address: Address; data: Market }[]> {
  return programAccounts(rpc, MARKET_DISCRIMINATOR, (b) => getMarketDecoder().decode(b));
}

export async function fetchBetsByOwner(rpc: GoalFiRpc, owner: Address): Promise<{ address: Address; data: Bet }[]> {
  return programAccounts(rpc, BET_DISCRIMINATOR, (b) => getBetDecoder().decode(b), [{ offset: 8n, bytes: owner }]);
}

export async function fetchAllBets(rpc: GoalFiRpc): Promise<{ address: Address; data: Bet }[]> {
  return programAccounts(rpc, BET_DISCRIMINATOR, (b) => getBetDecoder().decode(b));
}

export async function fetchTokenBalance(rpc: GoalFiRpc, owner: Address, mint: Address): Promise<bigint> {
  const acc = await fetchMaybeToken(rpc, await ata(owner, mint));
  return acc.exists ? acc.data.amount : 0n;
}

export function formatUsdc(base: bigint, digits = 2): string {
  const n = Number(base) / 1_000_000;
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function explorerTx(sig: string): string {
  const cluster = deployment.cluster === "devnet" ? "?cluster=devnet" : `?cluster=custom&customUrl=${encodeURIComponent(deployment.rpcUrl)}`;
  return `https://explorer.solana.com/tx/${sig}${cluster}`;
}

export function explorerAddress(addr: string): string {
  const cluster = deployment.cluster === "devnet" ? "?cluster=devnet" : `?cluster=custom&customUrl=${encodeURIComponent(deployment.rpcUrl)}`;
  return `https://explorer.solana.com/address/${addr}${cluster}`;
}

/** Walk a Kit error's cause chain for the program's custom error code (6000+), if any. */
export function programErrorCode(e: unknown): number | null {
  let c: unknown = e;
  for (let i = 0; c && i < 10; i++) {
    const ctx = (c as { context?: { code?: unknown } }).context;
    if (ctx && typeof ctx.code === "number" && ctx.code >= 6000) return ctx.code;
    c = (c as { cause?: unknown }).cause;
  }
  const m = /custom program error: 0x([0-9a-f]+)/i.exec(String((e as Error)?.message ?? ""));
  return m ? parseInt(m[1], 16) : null;
}

const FRIENDLY: Record<number, string> = {
  6000: "Betting is paused",
  6001: "Amount is too small",
  6003: "Not enough free liquidity in the House Pool right now",
  6008: "Betting is closed for this match",
  6009: "Odds are refreshing, try again in a moment",
  6010: "This selection is not offered right now",
  6011: "The odds moved, review the new price",
  6014: "This bet would push the match past its risk red line. Try a smaller stake",
  6015: "Parlays need 2 to 5 legs",
  6016: "Parlay legs must be on different matches",
  6018: "Payout exceeds the parlay cap. Lower the stake",
};

/** A user-facing message for a failed GoalFi transaction. */
export function friendlyError(e: unknown): string {
  const code = programErrorCode(e);
  if (code != null && FRIENDLY[code]) return FRIENDLY[code];
  const msg = String((e as Error)?.message ?? e);
  if (/reject|denied|cancel/i.test(msg)) return "Request cancelled in wallet";
  if (/insufficient (funds|lamports)|0x1\b/i.test(msg)) return "Insufficient balance";
  return msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}

/** The wallet's tickets in the EVM-era `BetTicket` shape (portfolio tiles). */
export async function getUserBetTickets(rpc: GoalFiRpc, owner: Address) {
  const bets = await fetchBetsByOwner(rpc, owner);
  return bets.map(({ address: a, data: b }) => ({
    ticketId: a,
    user: owner,
    matchIds: b.legs.slice(0, b.legCount).map((l) => String(l.matchId)),
    amount: String(b.stake),
    odds: String(b.odds),
    status: BET_STATUS[b.status] === "open" ? "pending" : BET_STATUS[b.status],
    createdAt: Number(b.placedAt) * 1000,
    isParlay: b.kind === 1,
  }));
}
