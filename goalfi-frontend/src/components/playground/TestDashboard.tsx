import { useState, useEffect } from "react";
import { 
  useAccount, 
  useSignTypedData, 
  useWaitForTransactionReceipt, 
  useReadContract,
  useSignMessage,
} from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { TxStatus } from "./TxStatus";
import { VAULT_ADDRESS, USDC_ADDRESS, USDC_DECIMALS } from "@/config/constants";
import { GOALFI_VAULT_ABI } from "@/config/vault";
import {
  useVaultDecimals,
  useVaultSymbol,
} from "@/hooks/useVaultReads";
import { generateTicketId, uuidToBigInt, useEffectiveUser, useVaultPlaceBet } from "@/hooks/useVaultWrites";
import {
  postBetQuote,
  getInstantExitQuote,
  postOracleSettle,
  type BetQuoteResponse,
  type InstantExitQuoteResponse,
  type OracleSettleResponse,
  getProfileOverview,
  getProfileBets,
  patchProfile,
  getFavorites,
  getMatchesData,
  getFeedData,
  postMatchPrediction,
} from "@/lib/api";

import {
  signBet,
  postRelayedBet,
  resolveBetContextFromResponse,
  parseSignBetPayloadInput,
} from "@/services/riskEngine";
import { marketTypeToContractValue } from "@/lib/betMarketEncoding";

import {
  requestNonce,
  loginWeb3,
  getMe,
  logoutServer,
  getAccessToken,
} from "@/lib/auth";

import { keccak256, toHex, concat, hexToBytes, pad, encodePacked, encodeAbiParameters } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { Loader2, Key, Info, CheckCircle2, AlertTriangle, ExternalLink } from "lucide-react";

import { useSmartWrite } from "@/hooks/useSmartWrite";
import { errorMessage } from "@/lib/utils";
import { MOCK_USDC_ABI } from "@/config/vault";

const VAULT_BET_ADDRESS = VAULT_ADDRESS;

type EditablePlaceBetParams = {
  ticketId: string;
  matchIds: string;
  amount: string;
  odds: string;
  marketType: string;
  selectionIndex: string;
  lineValue: string;
  expiration: string;
  isParlay: boolean;
  signature: string;
};

function editableParamsFromBetContext(
  ctx: ReturnType<typeof resolveBetContextFromResponse>,
): EditablePlaceBetParams {
  return {
    ticketId: ctx.ticketId.toString(),
    matchIds: ctx.matchIds.map((id) => id.toString()).join(", "),
    amount: ctx.amount.toString(),
    odds: ctx.odds.toString(),
    marketType: String(ctx.marketType),
    selectionIndex: String(ctx.selectionIndex),
    lineValue: ctx.lineValue.toString(),
    expiration: ctx.expiration.toString(),
    isParlay: ctx.isParlay,
    signature: ctx.signature,
  };
}

function parseBigIntField(label: string, value: string): bigint {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required`);
  try {
    return BigInt(trimmed);
  } catch {
    throw new Error(`${label} must be an integer`);
  }
}

function parseMatchIds(value: string): bigint[] {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("matchIds is required");

  const values = trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : trimmed.split(/[,\n]/).map((item) => item.trim()).filter(Boolean);

  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("matchIds must contain at least one id");
  }

  return values.map((id, index) => parseBigIntField(`matchIds[${index}]`, String(id)));
}

function parseEditablePlaceBetParams(params: EditablePlaceBetParams) {
  const signature = params.signature.trim();
  if (!/^0x[0-9a-fA-F]*$/.test(signature)) {
    throw new Error("signature must be a 0x-prefixed hex string");
  }

  return {
    ticketId: parseBigIntField("ticketId", params.ticketId),
    matchIds: parseMatchIds(params.matchIds),
    amount: parseBigIntField("amount", params.amount),
    odds: parseBigIntField("odds", params.odds),
    marketType: Number(parseBigIntField("marketType", params.marketType)),
    selectionIndex: Number(parseBigIntField("selectionIndex", params.selectionIndex)),
    lineValue: parseBigIntField("lineValue", params.lineValue),
    expiration: parseBigIntField("expiration", params.expiration),
    isParlay: params.isParlay,
    signature: signature as `0x${string}`,
  };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}


// ─────────────────────────────────────────────────────────────────────────────
// 1. Wallet Info
// ─────────────────────────────────────────────────────────────────────────────
function WalletInfo() {
  const { address, isConnected, chain, connector } = useAccount();

  if (!isConnected || !address) {
    return (
      <Card>
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-sm text-foreground">🔗 Connect required</CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-2">
          <p className="text-sm text-muted-foreground">Connect a wallet via CDP</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="p-4 flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm text-foreground">🔗 Wallet Info</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Address</span>
          <span className="font-mono text-foreground">{address.slice(0, 6)}…{address.slice(-4)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Network</span>
          <Badge variant="secondary">{chain?.name ?? "Unknown"}</Badge>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Chain ID</span>
          <span className="text-foreground">{chain?.id}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Wallet Type</span>
          <Badge variant="outline">{connector?.name || "Unknown"}</Badge>
        </div>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. EIP-712 Off-chain Signing (test only)
// ─────────────────────────────────────────────────────────────────────────────
function EIP712SigningTest() {
  const { address } = useAccount();
  const { signTypedData, data: signature, isPending, error, reset } = useSignTypedData();
  const [message, setMessage] = useState("Hello from GoalFi!");

  const handleSign = () => {
    if (!address) return;
    signTypedData({
      domain: {
        name: "GoalFiVault",
        version: "2",
        chainId: baseSepolia.id,
        verifyingContract: VAULT_ADDRESS,
      },
      types: {
        Message: [
          { name: "from",      type: "address" },
          { name: "content",   type: "string"  },
          { name: "timestamp", type: "uint256" },
        ],
      },
      primaryType: "Message",
      message: {
        from: address,
        content: message,
        timestamp: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">✍️ EIP-712 Off-chain Signing</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <Input placeholder="Enter a message to sign" value={message} onChange={(e) => setMessage(e.target.value)} />
        <Button onClick={handleSign} disabled={isPending || !message} className="w-full">
          {isPending ? "Signing…" : "Sign Message (Gasless)"}
        </Button>
        {error && <p className="text-xs text-destructive break-all">Error: {error.message.slice(0, 200)}</p>}
        {signature && (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">✅ Signature:</p>
            <p className="text-xs font-mono text-foreground break-all bg-muted p-2 rounded-md">{signature}</p>
            <Button variant="ghost" size="sm" onClick={reset} className="text-xs">Clear</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Gasless Tx Test (Mint MockUSDC)
// ─────────────────────────────────────────────────────────────────────────────
function GaslessTransactionTest() {
  const { address, connector } = useAccount();
  const [amount, setAmount] = useState("1");
  const { write, hash, isPending, error, reset } = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash });

  const handleMint = () => {
    if (!address || !amount) return;
    write({
      address: USDC_ADDRESS,
      abi: MOCK_USDC_ABI,
      functionName: "mint",
      args: [address, BigInt(Math.round(parseFloat(amount) * 10 ** USDC_DECIMALS))],
    });
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">⛽ Gasless Tx Test (Mint MockUSDC)</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2">
          <Input type="number" placeholder="Amount (USDC)" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Button onClick={handleMint} disabled={isPending || !amount}>{isPending ? "…" : "Mint"}</Button>
        </div>
        <TxStatus hash={hash} receipt={receipt} error={error} />
        {receipt.isSuccess && <Button variant="ghost" size="sm" onClick={reset} className="text-xs">Reset</Button>}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Vault Info (Read)
// ─────────────────────────────────────────────────────────────────────────────
function VaultInteraction() {
  const { address } = useAccount();

  const { data: riskEngine } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "riskEngineSigner",
  });

  const { data: usdcAddr } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "asset",
  });

  const { data: betTypehash } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "BET_TYPEHASH",
  });

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">🏦 Vault Info (V5 Atomic Vault)</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Vault</span>
          <span className="font-mono text-foreground text-xs">{VAULT_ADDRESS.slice(0, 10)}…{VAULT_ADDRESS.slice(-6)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">USDC (on-chain)</span>
          <span className="font-mono text-foreground text-xs">
            {usdcAddr ? `${(usdcAddr as string).slice(0, 10)}…${(usdcAddr as string).slice(-6)}` : "—"}
          </span>
        </div>
        <div className="flex justify-between items-start">
          <span className="text-muted-foreground shrink-0">Risk Engine Signer</span>
          <span className="font-mono text-foreground text-[10px] break-all text-right max-w-[240px]">
            {riskEngine ? (riskEngine as string) : "—"}
          </span>
        </div>
        {betTypehash && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">BET_TYPEHASH</span>
            <span className="font-mono text-foreground text-[10px] break-all">{betTypehash as string}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Bet Quote (POST /bet/quote)
// ─────────────────────────────────────────────────────────────────────────────
function BetQuoteTest() {
  const { address } = useAccount();
  const [matchId,   setMatchId]   = useState("1");
  const [market,    setMarket]    = useState("1X2");
  const [selection, setSelection] = useState("Home");
  const [odds,      setOdds]      = useState("2.10");
  const [stake,     setStake]     = useState("10");
  const [loading,   setLoading]   = useState(false);
  const [result,    setResult]    = useState<BetQuoteResponse | null>(null);
  const [error,     setError]     = useState<string | null>(null);

  const handleQuote = async () => {
    if (!address) return;
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await postBetQuote({ walletAddress: address, matchId, market, selection, odds: Number(odds), stake: Number(stake), chainId: baseSepolia.id });
      setResult(res);
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">📋 Bet Quote</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="matchId"   value={matchId}   onChange={(e) => setMatchId(e.target.value)} />
          <Input placeholder="market"    value={market}    onChange={(e) => setMarket(e.target.value)} />
          <Input placeholder="selection" value={selection} onChange={(e) => setSelection(e.target.value)} />
          <Input type="number" placeholder="odds"  value={odds}  onChange={(e) => setOdds(e.target.value)} />
          <Input type="number" placeholder="stake" value={stake} onChange={(e) => setStake(e.target.value)} />
        </div>
        <Button onClick={handleQuote} disabled={loading || !address} className="w-full">
          {loading ? "Fetching…" : "Get Quote"}
        </Button>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ Quote received</p>
            <p className="font-mono bg-muted p-2 rounded-md break-all text-foreground">
              sig: {result.engineSignature?.slice(0, 40)}…
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Instant Exit Quote
// ─────────────────────────────────────────────────────────────────────────────
function InstantExitQuoteTest() {
  const [shares,   setShares]   = useState("100");
  const [slippage, setSlippage] = useState("50");
  const [loading,  setLoading]  = useState(false);
  const [result,   setResult]   = useState<InstantExitQuoteResponse | null>(null);
  const [error,    setError]    = useState<string | null>(null);

  const handleQuote = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      // NOTE: API param is `slippageToleranceBps`, not `slippageBps`
      const res = await getInstantExitQuote({ shares: Number(shares), slippageToleranceBps: Number(slippage) });
      setResult(res);
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">⚡ Instant Exit Quote</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2">
          <Input placeholder="shares"          type="number" value={shares}   onChange={(e) => setShares(e.target.value)} />
          <Input placeholder="slippageBps"     type="number" value={slippage} onChange={(e) => setSlippage(e.target.value)} />
        </div>
        <Button onClick={handleQuote} disabled={loading} className="w-full">
          {loading ? "Fetching…" : "Get Exit Quote"}
        </Button>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ Exit quote received</p>
            <p className="font-mono bg-muted p-2 rounded-md break-all text-foreground">
              gross: {result.grossAssets} | penalty: {result.penaltyBps}bps ({result.penaltyAssets})<br />
              net: {result.netAssets} | min out: {result.minAssetsOut}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Oracle Settle (POST /oracle/settle)
// ─────────────────────────────────────────────────────────────────────────────
function OracleSettleTest() {
  const [matchId,  setMatchId]  = useState("1");
  const [outcome,  setOutcome]  = useState("1");
  const [loading,  setLoading]  = useState(false);
  const [result,   setResult]   = useState<OracleSettleResponse | null>(null);
  const [error,    setError]    = useState<string | null>(null);

  const handleSettle = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await postOracleSettle({ matchId, winningOutcome: Number(outcome) });
      setResult(res);
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">🧑‍⚖️ Oracle Settle</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2">
          <Input placeholder="matchId"                value={matchId} onChange={(e) => setMatchId(e.target.value)} />
          <Input placeholder="winningOutcome (0-2)" type="number" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
        </div>
        <Button onClick={handleSettle} disabled={loading} className="w-full">
          {loading ? "Settling…" : "Settle Match"}
        </Button>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ Settlement submitted</p>
            <p className="font-mono bg-muted p-2 rounded-md break-all text-foreground">
              txHash: {result.txHash.slice(0, 20)}…<br />
              settled: {result.settledAt}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Execute Settlement (on-chain)
// Note: function is `executeSettlement`, NOT `processSettlement`
// ─────────────────────────────────────────────────────────────────────────────
function ExecuteSettlementTest() {
  const { address } = useAccount();
  const [ticketId,  setTicketId]  = useState("");
  const [matchId,   setMatchId]   = useState("1");
  const [player,    setPlayer]    = useState("");
  const [betAmount, setBetAmount] = useState("10000000");
  const [winnings,  setWinnings]  = useState("21000000");
  const [isVerified, setIsVerified] = useState(true);
  const { write, hash, isPending, error, reset } = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash });

  const handle = () => {
    if (!ticketId || !player) return;
    write({
      address: VAULT_BET_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "executeSettlement",
      args: [BigInt(ticketId), BigInt(matchId), player as `0x${string}`, BigInt(betAmount), BigInt(winnings), isVerified],
    });
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">⚖️ Execute Settlement (on-chain)</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Input type="number" placeholder="ticketId"     value={ticketId}  onChange={(e) => setTicketId(e.target.value)} />
          <Input type="number" placeholder="matchId"      value={matchId}   onChange={(e) => setMatchId(e.target.value)} />
          <Input placeholder="player (0x…)"               value={player}    onChange={(e) => setPlayer(e.target.value)} className="font-mono text-xs" />
          <Input type="number" placeholder="betAmount (raw USDC)" value={betAmount} onChange={(e) => setBetAmount(e.target.value)} />
          <Input type="number" placeholder="winnings (raw USDC)"  value={winnings}  onChange={(e) => setWinnings(e.target.value)} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={isVerified} onChange={(e) => setIsVerified(e.target.checked)} className="accent-green-500" />
            isVerified
          </label>
        </div>
        <Button onClick={handle} disabled={!ticketId || !player || isPending} className="w-full">
          {isPending ? "…" : "Execute Settlement"}
        </Button>
        <TxStatus hash={hash} receipt={receipt} error={error} />
        {receipt.isSuccess && <Button variant="ghost" size="sm" onClick={reset} className="text-xs">Reset</Button>}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Mock USDC — Mint & Approve
// ─────────────────────────────────────────────────────────────────────────────
function MockUSDCTest() {
  const { address, isSmartAccount } = useEffectiveUser();
  const [mintAmt,    setMintAmt]    = useState("100");
  const [approveAmt, setApproveAmt] = useState("100");

  const { data: rawBalance, refetch: refetchBalance } = useReadContract({
    address: USDC_ADDRESS,
    abi: MOCK_USDC_ABI,
    functionName: "balanceOf",
    args: [address!],
    query: { enabled: !!address },
  });

  const { data: rawAllowance, refetch: refetchAllowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: MOCK_USDC_ABI,
    functionName: "allowance",
    args: [address!, VAULT_BET_ADDRESS],
    query: { enabled: !!address },
  });

  const formattedBalance =
    rawBalance !== undefined
      ? (Number(rawBalance) / 10 ** USDC_DECIMALS).toFixed(6)
      : "—";

  const mintTx    = useSmartWrite();
  const mintRx    = useWaitForTransactionReceipt({ hash: mintTx.hash });
  const approveTx = useSmartWrite();
  const approveRx = useWaitForTransactionReceipt({ hash: approveTx.hash });

  useEffect(() => {
    if (mintRx.isSuccess || approveRx.isSuccess) {
      refetchBalance();
      refetchAllowance();
    }
  }, [mintRx.isSuccess, approveRx.isSuccess, refetchBalance, refetchAllowance]);

  const handleMint = () => {
    if (!address || !mintAmt) return;
    mintTx.write({
      address: USDC_ADDRESS,
      abi: MOCK_USDC_ABI,
      functionName: "mint",
      args: [address, BigInt(Math.round(parseFloat(mintAmt) * 10 ** USDC_DECIMALS))],
    });
  };

  const handleApprove = () => {
    if (!address || !approveAmt) return;
    approveTx.write({
      address: USDC_ADDRESS,
      abi: MOCK_USDC_ABI,
      functionName: "approve",
      args: [VAULT_BET_ADDRESS, BigInt(Math.round(parseFloat(approveAmt) * 10 ** USDC_DECIMALS))],
    });
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">🪙 Mock USDC</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] text-muted-foreground">
              {isSmartAccount ? "Smart Account" : "EOA"}: {address?.slice(0, 8)}…{address?.slice(-4)}
            </p>
            <p className="text-xs text-muted-foreground">Balance</p>
            <p className="text-lg font-bold text-foreground">{formattedBalance} USDC</p>
            <p className="text-[10px] text-muted-foreground">
              Vault allowance:{" "}
              {rawAllowance !== undefined
                ? (Number(rawAllowance) / 10 ** USDC_DECIMALS).toFixed(2)
                : "—"}{" "}
              USDC
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => { refetchBalance(); refetchAllowance(); }}>Refresh</Button>
        </div>

        <Separator />

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Mint to yourself</p>
          <div className="flex gap-2">
            <Input type="number" placeholder="Amount (USDC)" value={mintAmt} onChange={(e) => setMintAmt(e.target.value)} min="0" />
            <Button onClick={handleMint} disabled={!mintAmt || mintTx.isPending}>{mintTx.isPending ? "…" : "Mint"}</Button>
          </div>
          <TxStatus hash={mintTx.hash} receipt={mintRx} error={mintTx.error} />
          {mintRx.isSuccess && <Button variant="ghost" size="sm" onClick={mintTx.reset} className="text-xs">Reset</Button>}
        </div>

        <Separator />

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Approve Vault to spend USDC</p>
          <div className="flex gap-2">
            <Input type="number" placeholder="Amount (USDC)" value={approveAmt} onChange={(e) => setApproveAmt(e.target.value)} min="0" />
            <Button onClick={handleApprove} disabled={!approveAmt || approveTx.isPending}>{approveTx.isPending ? "…" : "Approve"}</Button>
          </div>
          <TxStatus hash={approveTx.hash} receipt={approveRx} error={approveTx.error} />
          {approveRx.isSuccess && <Button variant="ghost" size="sm" onClick={approveTx.reset} className="text-xs">Reset</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Manual Signature Maker (EIP-712) — V5 Bet struct
// ─────────────────────────────────────────────────────────────────────────────
function ManualSignatureMaker({
  params,
  userAddress,
  onSignatureGenerated
}: {
  params: { ticketId: string, matchIds: string, amount: string, odds: string, marketType: string, selectionIndex: string, lineValue: string, expiration: string, isParlay: boolean },
  userAddress: string | undefined,
  onSignatureGenerated: (sig: string) => void
}) {
  const [pk, setPk] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [customTypeHash, setCustomTypeHash] = useState("");

  // GoalFiVault inherits OZ `EIP712` — pull the domain via EIP-5267 `eip712Domain()`
  const { data: eip712DomainData } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "eip712Domain",
  });

  // Read BET_TYPEHASH from contract
  const { data: onChainTypeHash } = useReadContract({
    address: VAULT_ADDRESS,
    abi: GOALFI_VAULT_ABI,
    functionName: "BET_TYPEHASH",
  });

  const [, domainName, domainVersion, domainChainId, domainVerifying] =
    (eip712DomainData as readonly [
      `0x${string}`, string, string, bigint, `0x${string}`, `0x${string}`, readonly bigint[]
    ] | undefined) ?? [undefined, "GoalFiVault", "5", BigInt(baseSepolia.id), VAULT_ADDRESS, undefined, undefined];

  const DOMAIN_TYPEHASH = "0x8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f";
  const activeTypeHash = customTypeHash || (onChainTypeHash as string) || "";

  const calculatedDomain = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
      ],
      [
        DOMAIN_TYPEHASH as `0x${string}`,
        keccak256(toHex(domainName ?? "GoalFiVault")),
        keccak256(toHex(domainVersion ?? "5")),
        BigInt(domainChainId ?? BigInt(baseSepolia.id)),
        (domainVerifying ?? VAULT_ADDRESS) as `0x${string}`,
      ]
    )
  );

  const activeDomain = customDomain || calculatedDomain;

  const handleManualSign = async () => {
    if (!pk || !userAddress || !params.ticketId || !activeTypeHash) {
      alert("Missing required fields (need private key, ticketId, and BET_TYPEHASH)");
      return;
    }

    try {
      const account = privateKeyToAccount(pk.startsWith("0x") ? (pk as `0x${string}`) : `0x${pk}`);

      const ids = params.matchIds.split(",").map((s) => BigInt(s.trim()));
      const matchIdsHash = keccak256(
        encodeAbiParameters(
          ids.map(() => ({ type: "uint256" as const })),
          ids
        )
      );

      // PlaceBet(uint256 ticketId,address user,uint256[] matchIds,uint256 amount,uint256 odds,uint8 marketType,uint8 selectionIndex,int256 lineValue,uint256 expiration,bool isParlay)
      const structHash = keccak256(
        encodeAbiParameters(
          [
            { type: "bytes32" },
            { type: "uint256" },
            { type: "bytes32" },
            { type: "uint256" },
            { type: "uint256" },
            { type: "uint8" },
            { type: "uint8" },
            { type: "int256" },
            { type: "uint256" },
            { type: "bool" },
          ],
          [
            activeTypeHash as `0x${string}`,
            BigInt(params.ticketId),
            matchIdsHash,
            BigInt(params.amount),
            BigInt(params.odds),
            Number(params.marketType),
            Number(params.selectionIndex),
            BigInt(params.lineValue),
            BigInt(params.expiration),
            params.isParlay,
          ]
        )
      );

      const digest = keccak256(concat(["0x1901", activeDomain as `0x${string}`, structHash]));
      const signature = await account.sign({ hash: digest });
      onSignatureGenerated(signature);
    } catch (e) {
      alert("Signing failed: " + errorMessage(e));
    }
  };

  return (
    <Card className="border-dashed border-orange-500/50 bg-orange-500/5">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm flex items-center gap-2 text-orange-400">
          <Key className="w-4 h-4" /> 🛠️ Manual Signature Maker (V5)
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <Input type="password" placeholder="Risk Engine Private Key" value={pk} onChange={(e) => setPk(e.target.value)} className="text-xs font-mono" />

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-bold">Domain Name (from chain)</p>
            <Input value={domainName ?? "GoalFiVault"} readOnly className="h-7 text-xs" />
          </div>
          <div className="space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-bold">Version (from chain)</p>
            <Input value={domainVersion ?? "5"} readOnly className="h-7 text-xs" />
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-[10px] text-muted-foreground uppercase font-bold">BET_TYPEHASH (from chain)</p>
          <Input value={activeTypeHash} onChange={(e) => setCustomTypeHash(e.target.value)} className="h-7 text-[10px] font-mono" />
          {!onChainTypeHash && <p className="text-[9px] text-orange-500">⚠️ BET_TYPEHASH read pending</p>}
        </div>

        <div className="space-y-1">
          <p className="text-[10px] text-muted-foreground uppercase font-bold">Active Domain Separator</p>
          <Input value={activeDomain} onChange={(e) => setCustomDomain(e.target.value)} className="h-7 text-[10px] font-mono" />
          {!eip712DomainData && <p className="text-[9px] text-orange-500">⚠️ eip712Domain() read pending — using defaults</p>}
        </div>

        <Button variant="outline" size="sm" onClick={handleManualSign} className="w-full h-8 text-xs border-orange-500/30 hover:bg-orange-500/10">
          Generate Signature
        </Button>
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. Place Bet (V5 Atomic Vault)
//
// V5 on-chain signature:
//   placeBet(ticketId, matchIds[], amount, odds, marketType, selectionIndex, lineValue, expiration, isParlay, signature)
//
// The contract uses msg.sender as `user` — there is NO `user` param in calldata.
// `signature` = EIP-712 sig over Bet struct, produced by the riskEngineSigner.
// No nonce management — V5 uses ticketId for uniqueness.
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_SIGN_USER = "0x2A577AA536C542C152E5a753156DdC041B8C9E41";
// Kickoff a few hours out so "GoalFi: Market locked (kickoff imminent)" doesn't trip immediately.
const futureKickoff = () => String(Math.floor(Date.now() / 1000) + 3 * 60 * 60);

function buildSignBodyTemplate(user: string) {
  return JSON.stringify({
    ticketId: "12345678901234567890123456789012345678",
    user,
    matchIds: ["101"],
    amount: "50",
    odds: "2.75",
    marketType: "MATCH_ODDS_1X2",
    selectionIndex: "0",
    lineValue: "0",
    kickoffTimes: [futureKickoff()],
    isParlay: false,
  }, null, 2);
}

function PlaceBetVaultTest() {
  const { address, eoa, isSmartAccount } = useEffectiveUser();
  const { signTypedDataAsync, isPending: isRelayedSigning } = useSignTypedData();

  // Contract params — populated by the risk engine sign endpoint
  const [betCtx, setBetCtx] = useState<ReturnType<typeof resolveBetContextFromResponse> | null>(null);
  const [placeBetParams, setPlaceBetParams] = useState<EditablePlaceBetParams | null>(null);

  // Sign-fetch inputs — use pre-scaled integer values for amount/odds
  const [signBody,     setSignBody]     = useState(() => buildSignBodyTemplate(DEFAULT_SIGN_USER));
  const [signFetching, setSignFetching] = useState(false);
  const [signError,    setSignError]    = useState<string | null>(null);

  // Once the wallet connects, swap the placeholder user into the connected address
  // — but only while the field still holds the placeholder, so manual edits stick.
  useEffect(() => {
    if (!address) return;
    setSignBody((prev) => {
      try {
        const parsed = JSON.parse(prev);
        if (parsed.user && parsed.user !== DEFAULT_SIGN_USER) return prev;
        parsed.user = address;
        return JSON.stringify(parsed, null, 2);
      } catch {
        return prev;
      }
    });
  }, [address]);

  const [isRelayedPending, setIsRelayedPending] = useState(false);
  const [relayedError, setRelayedError] = useState<string | null>(null);
  const [relayedResponse, setRelayedResponse] = useState<Record<string, unknown> | null>(null);

  const { placeBet, hash, isPending, error, receipt, reset } = useVaultPlaceBet();

  // ── Fetch signature from risk engine ──────────────────────────────────────
  const handleFetchSignature = async () => {
    if (!address) return;
    setSignFetching(true);
    setSignError(null);
    setRelayedError(null);
    setRelayedResponse(null);
    setBetCtx(null);
    setPlaceBetParams(null);
    try {
      const body = JSON.parse(signBody);
      const payload = parseSignBetPayloadInput(body, {
        defaultTicketId: uuidToBigInt(generateTicketId()).toString(),
      });

      const res = await signBet(payload);
      const marketFallback = {
        marketType: marketTypeToContractValue(payload.marketType),
        selectionIndex: Number(payload.selectionIndex),
        lineValue: BigInt(payload.lineValue),
      };

      // Use the shared resolver — backend-scaled values are the single source of truth
      const ctx = resolveBetContextFromResponse(res, marketFallback);
      setBetCtx(ctx);
      setPlaceBetParams(editableParamsFromBetContext(ctx));
    } catch (e: unknown) {
      setSignError(getErrorMessage(e));
    } finally {
      setSignFetching(false);
    }
  };

  // ── Allowance & Balance Check ──────────────────────────────────────────
  const { data: userUsdcBalance } = useReadContract({
    address: USDC_ADDRESS,
    abi: MOCK_USDC_ABI,
    functionName: "balanceOf",
    args: [address!],
    query: { enabled: !!address },
  });

  const { data: vaultAllowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: MOCK_USDC_ABI,
    functionName: "allowance",
    args: [address!, VAULT_BET_ADDRESS],
    query: { enabled: !!address },
  });

  const hasEnoughBalance = userUsdcBalance !== undefined
    && betCtx !== null
    && BigInt(userUsdcBalance) >= betCtx.amount;
  const hasEnoughAllowance = vaultAllowance !== undefined
    && betCtx !== null
    && BigInt(vaultAllowance) >= betCtx.amount;

  const updatePlaceBetParam = <K extends keyof EditablePlaceBetParams>(
    key: K,
    value: EditablePlaceBetParams[K],
  ) => {
    setPlaceBetParams((prev) => prev ? { ...prev, [key]: value } : prev);
    setSignError(null);
  };

  // ── Place bet on-chain ────────────────────────────────────────────────────
  const handlePlaceBet = async () => {
    if (!placeBetParams) return;

    let parsedParams: ReturnType<typeof parseEditablePlaceBetParams>;
    try {
      parsedParams = parseEditablePlaceBetParams(placeBetParams);
    } catch (e: unknown) {
      setSignError(getErrorMessage(e));
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    const exp = Number(parsedParams.expiration);
    if (!Number.isFinite(exp) || now >= exp) {
      setSignError("Signature expired — fetch a fresh one.");
      return;
    }
    if (!address) return;

    try {
      await placeBet(
        parsedParams.ticketId,
        parsedParams.matchIds,
        parsedParams.amount,
        parsedParams.odds,
        parsedParams.marketType,
        parsedParams.selectionIndex,
        parsedParams.lineValue,
        parsedParams.expiration,
        parsedParams.isParlay,
        parsedParams.signature,
      );
    } catch (e: unknown) {
      setSignError(getErrorMessage(e));
    }
  };

  const handleRelayedBet = async () => {
    if (!placeBetParams || !address) return;

    let parsedParams: ReturnType<typeof parseEditablePlaceBetParams>;
    try {
      parsedParams = parseEditablePlaceBetParams(placeBetParams);
    } catch (e: unknown) {
      setRelayedError(getErrorMessage(e));
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    const exp = Number(parsedParams.expiration);
    if (!Number.isFinite(exp) || now >= exp) {
      setRelayedError("Signature expired — fetch a fresh one.");
      return;
    }

    setIsRelayedPending(true);
    setRelayedError(null);
    setRelayedResponse(null);

    try {
      const userSignature = await signTypedDataAsync({
        domain: {
          name: "GoalFiVault",
          version: "5",
          chainId: baseSepolia.id,
          verifyingContract: VAULT_ADDRESS,
        },
        types: {
          Bet: [
            { name: "ticketId", type: "uint256" },
            { name: "matchIds", type: "uint256[]" },
            { name: "amount", type: "uint256" },
            { name: "odds", type: "uint256" },
            { name: "marketType", type: "uint8" },
            { name: "selectionIndex", type: "uint8" },
            { name: "lineValue", type: "int256" },
            { name: "expiration", type: "uint256" },
            { name: "isParlay", type: "bool" },
          ],
        },
        primaryType: "Bet",
        message: {
          ticketId: parsedParams.ticketId,
          matchIds: parsedParams.matchIds,
          amount: parsedParams.amount,
          odds: parsedParams.odds,
          marketType: parsedParams.marketType,
          selectionIndex: parsedParams.selectionIndex,
          lineValue: parsedParams.lineValue,
          expiration: parsedParams.expiration,
          isParlay: parsedParams.isParlay,
        },
      });

      const relayedPayload = {
        user: address,
        ticketId: parsedParams.ticketId.toString(),
        matchIds: parsedParams.matchIds.map((id) => id.toString()),
        amount: parsedParams.amount.toString(),
        odds: parsedParams.odds.toString(),
        marketType: String(parsedParams.marketType),
        selectionIndex: String(parsedParams.selectionIndex),
        lineValue: parsedParams.lineValue.toString(),
        expiration: parsedParams.expiration.toString(),
        isParlay: parsedParams.isParlay,
        riskEngineSignature: parsedParams.signature,
        userSignature,
      };

      console.log(
        `%c🧪 Relayed Bet curl:\n\ncurl -X POST "https://dev.goalfi.io/vault/v6/risk-engine/relayed-bet" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(relayedPayload)}'`,
        "color: #22c55e; font-weight: bold;"
      );

      const response = await postRelayedBet(relayedPayload);

      setRelayedResponse(response as Record<string, unknown>);
    } catch (e: unknown) {
      setRelayedError(getErrorMessage(e));
    } finally {
      setIsRelayedPending(false);
    }
  };

  // ── Freshness check ───────────────────────────────────────────────────────
  const nowTs   = Math.floor(Date.now() / 1000);
  const expTs   = placeBetParams ? Number(placeBetParams.expiration) : 0;
  const sigFresh = Number.isFinite(expTs) && expTs > 0 && nowTs < expTs;
  const paramsReady = placeBetParams !== null && sigFresh;

  const handleLoadTestData = () => {
    const kickoff = futureKickoff();
    setSignBody(JSON.stringify({
      ticketId: "12345678901234567890123456789012345678",
      user: address || DEFAULT_SIGN_USER,
      matchIds: ["101", "102", "103"],
      amount: "50000000",
      odds: "4500",
      marketType: "MATCH_ODDS_1X2",
      selectionIndex: "0",
      lineValue: "0",
      kickoffTimes: [kickoff, kickoff, kickoff],
      isParlay: true,
    }, null, 2));
    setBetCtx(null);
    setPlaceBetParams(null);
    setSignError(null);
    setRelayedError(null);
    setRelayedResponse(null);
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm flex items-center justify-between text-foreground">
          <span>🎯 Place Bet (V5 Atomic Vault)</span>
          <Button variant="ghost" size="sm" onClick={handleLoadTestData} className="h-6 text-[10px] px-2 border">
            Load Test Data
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">

        {/* User Info */}
        {address && (
          <div className="bg-muted/40 rounded p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Info className="w-3 h-3" /> Effective user (msg.sender)
              </span>
              <span className="text-xs font-mono text-foreground">
                {address.slice(0, 10)}…{address.slice(-6)} {isSmartAccount ? "(Smart Account)" : "(EOA)"}
              </span>
            </div>
            {isSmartAccount && eoa && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-orange-400" /> EOA (signer only — not used for bet)
                </span>
                <span className="text-xs font-mono text-muted-foreground">
                  {eoa.slice(0, 10)}…{eoa.slice(-6)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Paste sign-bet body from Postman */}
        <div className="bg-muted/50 border border-border rounded-md p-3 space-y-2">
          <p className="text-xs font-medium text-foreground">Step 1 — Paste Sign-Bet Body (from Postman)</p>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">sign-bet JSON body</p>
            <textarea
              value={signBody}
              onChange={(e) => setSignBody(e.target.value)}
              className="w-full h-28 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y"
              spellCheck={false}
            />
            <p className="text-[10px] text-muted-foreground">
              Paste the sign-bet body directly using the v6 payload shape. amount/odds must be pre-scaled integers and marketType must be a string (for example MATCH_ODDS_1X2).
            </p>
          </div>
          <Button onClick={handleFetchSignature} disabled={signFetching || !address} className="w-full" variant="secondary">
            {signFetching ? "Fetching…" : "Get Risk Engine Signature"}
          </Button>
          {signError && <p className="text-xs text-destructive">{signError}</p>}
          {paramsReady && <p className="text-xs text-green-500">✅ Signature received — params auto-filled below</p>}
        </div>

        {!sigFresh && placeBetParams && (
          <p className="text-xs text-destructive">⚠️ Signature expired — fetch a new one</p>
        )}

        {/* Step 2: Contract params (editable before transaction submit) */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Step 2 — Review Place Bet Inputs</p>
          {placeBetParams ? (
            <div className="bg-muted/40 rounded p-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">ticketId</span>
                  <Input
                    value={placeBetParams.ticketId}
                    onChange={(e) => updatePlaceBetParam("ticketId", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">amount (raw USDC)</span>
                  <Input
                    value={placeBetParams.amount}
                    onChange={(e) => updatePlaceBetParam("amount", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">odds (x1000)</span>
                  <Input
                    value={placeBetParams.odds}
                    onChange={(e) => updatePlaceBetParam("odds", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">expiration (unix)</span>
                  <Input
                    value={placeBetParams.expiration}
                    onChange={(e) => updatePlaceBetParam("expiration", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">marketType</span>
                  <Input
                    value={placeBetParams.marketType}
                    onChange={(e) => updatePlaceBetParam("marketType", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">selectionIndex</span>
                  <Input
                    value={placeBetParams.selectionIndex}
                    onChange={(e) => updatePlaceBetParam("selectionIndex", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted-foreground">lineValue</span>
                  <Input
                    value={placeBetParams.lineValue}
                    onChange={(e) => updatePlaceBetParam("lineValue", e.target.value)}
                    className="h-8 text-[11px] font-mono"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-xs text-muted-foreground">matchIds</span>
                <textarea
                  value={placeBetParams.matchIds}
                  onChange={(e) => updatePlaceBetParam("matchIds", e.target.value)}
                  className="w-full h-16 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y"
                  spellCheck={false}
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={placeBetParams.isParlay}
                  onChange={(e) => updatePlaceBetParam("isParlay", e.target.checked)}
                  className="h-4 w-4 accent-goalfi-neon-green"
                />
                isParlay
              </label>

              <label className="space-y-1 block">
                <span className="text-xs text-muted-foreground">signature</span>
                <textarea
                  value={placeBetParams.signature}
                  onChange={(e) => updatePlaceBetParam("signature", e.target.value)}
                  className="w-full h-24 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-y"
                  spellCheck={false}
                />
              </label>

              <p className="text-[10px] text-muted-foreground">
                These fields are the actual calldata arguments sent to placeBet. Edits here are used when you tap Place Bet.
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Fetch a risk-engine signature to populate contract params.
            </p>
          )}
        </div>

        {/* Step 3: Place bet */}
        <Button
          onClick={handlePlaceBet}
          disabled={isPending || !address || !paramsReady}
          className="w-full relative overflow-hidden transition-all duration-300"
        >
          {isPending ? (
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Securing your odds...
            </span>
          ) : (
            "Place Bet"
          )}
        </Button>

        {!paramsReady && (
          <p className="text-xs text-muted-foreground text-center">
            Get a risk engine signature first to populate params
          </p>
        )}

        <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-xs font-medium text-foreground">Path B — Relayed Bet (Gasless)</p>
          <Button
            onClick={handleRelayedBet}
            disabled={isRelayedPending || isRelayedSigning || !address || !paramsReady}
            className="w-full"
            variant="outline"
          >
            {(isRelayedPending || isRelayedSigning) ? "Signing & Relaying…" : "Sign & Relay Bet"}
          </Button>
          <p className="text-[10px] text-muted-foreground">
            Uses EIP-712 user signature + risk engine signature, then submits to <code>/relayed-bet</code>.
          </p>
          {relayedError && <p className="text-xs text-destructive break-all">{relayedError}</p>}
          {relayedResponse && (
            <div className="space-y-1">
              <p className="text-xs text-green-500">✅ Relayed request submitted</p>
              {typeof relayedResponse.txHash === "string" && relayedResponse.txHash.startsWith("0x") && (
                <a
                  href={`https://sepolia.basescan.org/tx/${relayedResponse.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-primary underline"
                >
                  View relayed tx on BaseScan
                </a>
              )}
              <pre className="font-mono bg-muted p-2 rounded-md break-all text-foreground text-[10px] overflow-auto max-h-40">
                {JSON.stringify(relayedResponse, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <TxStatus hash={hash} receipt={receipt} error={error} />

        {error && (
          <div className="text-xs space-y-1 mt-2">
            {error.message?.includes("Ticket already used") && (
              <p className="text-destructive font-medium">🎫 Ticket ID already used — get a fresh signature</p>
            )}
            {error.message?.includes("Signature expired") && (
              <p className="text-destructive font-medium">⏰ Expiration has passed — fetch a fresh signature</p>
            )}
            {error.message?.includes("Unauthorized Signer") && (
              <p className="text-destructive font-medium">🔑 Invalid signature — fetch from the risk engine</p>
            )}
            {error.message?.includes("insufficient allowance") && (
              <p className="text-destructive font-medium">💰 Approve MockUSDC for the vault first (use the USDC card above)</p>
            )}
            {error.message?.includes("transfer amount exceeds balance") && (
              <p className="text-destructive font-medium">💰 Not enough MockUSDC — mint more first</p>
            )}
          </div>
        )}

        {receipt.isSuccess && (
          <Button variant="ghost" size="sm" onClick={reset} className="text-xs">Reset</Button>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// The Backend: Auth Test
// ─────────────────────────────────────────────────────────────────────────────
function AuthTest() {
  const { address, chain } = useAccount();
  const { signMessageAsync, isPending: signPending } = useSignMessage();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ action: string; data: unknown } | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const handleLogin = async () => {
    if (!address) return;
    setLoading(true); setError(null); setResult(null);
    try {
      const { message } = await requestNonce(address, chain?.id ?? baseSepolia.id);
      const signature = await signMessageAsync({ message });
      const res = await loginWeb3(message, signature);
      setResult({ action: "Login", data: res });
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  const handleGetMe = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const token = getAccessToken();
      if (!token) throw new Error("No access token");
      const res = await getMe(token);
      setResult({ action: "Get Me", data: res });
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  const handleLogout = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const token = getAccessToken();
      if (!token) throw new Error("No access token");
      await logoutServer(token);
      setResult({ action: "Logout", data: "Success" });
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">🔐 Auth Test</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2">
          <Button onClick={handleLogin} disabled={loading || signPending || !address} className="w-full text-xs" size="sm">
            {(loading || signPending) ? "…" : "Login (SIWE)"}
          </Button>
          <Button onClick={handleGetMe} disabled={loading} className="w-full text-xs" size="sm" variant="outline">
            {loading ? "…" : "Get Me"}
          </Button>
          <Button onClick={handleLogout} disabled={loading} className="w-full text-xs" size="sm" variant="destructive">
            {loading ? "…" : "Logout"}
          </Button>
        </div>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ {result.action} success</p>
            <pre className="font-mono bg-muted p-2 rounded-md break-all text-foreground text-[10px] overflow-auto max-h-40">
              {JSON.stringify(result.data, null, 2)}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The Backend: Profile Test
// ─────────────────────────────────────────────────────────────────────────────
function ProfileTest() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ action: string; data: unknown } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("GoalFiUser");

  const handleCall = async (action: string, fn: () => Promise<unknown>) => {
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await fn();
      setResult({ action, data: res });
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">👤 Profile Test</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2 flex-wrap">
          <Button onClick={() => handleCall("Overview", getProfileOverview)} disabled={loading} className="flex-1 text-xs" size="sm" variant="outline">Overview</Button>
          <Button onClick={() => handleCall("Bets", getProfileBets)} disabled={loading} className="flex-1 text-xs" size="sm" variant="outline">Bets</Button>
          <Button onClick={() => handleCall("Favorites", getFavorites)} disabled={loading} className="flex-1 text-xs" size="sm" variant="outline">Favorites</Button>
        </div>
        <div className="flex gap-2">
          <Input placeholder="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="h-8 text-xs" />
          <Button onClick={() => handleCall("Patch", () => patchProfile({ displayName }))} disabled={loading} size="sm" className="text-xs shrink-0">Patch Profile</Button>
        </div>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ {result.action} success</p>
            <pre className="font-mono bg-muted p-2 rounded-md break-all text-foreground text-[10px] overflow-auto max-h-40">
              {JSON.stringify(result.data, null, 2)}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The Backend: Matches Test
// ─────────────────────────────────────────────────────────────────────────────
function MatchesTest() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ action: string; data: unknown } | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const today = new Date().toISOString().split('T')[0];
  const [date, setDate] = useState(today);
  const [matchId, setMatchId] = useState("1");
  const [selection, setSelection] = useState("Home");

  const handleCall = async (action: string, fn: () => Promise<unknown>) => {
    setLoading(true); setError(null); setResult(null);
    try {
      const res = await fn();
      setResult({ action, data: res });
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };

  return (
    <Card>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm text-foreground">⚽ Matches Test</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2 space-y-3">
        <div className="flex gap-2">
          <Button onClick={() => handleCall("Feed", getFeedData)} disabled={loading} className="w-full text-xs" size="sm" variant="outline">Get Feed</Button>
        </div>
        <div className="flex gap-2">
          <Input placeholder="YYYY-MM-DD" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 text-xs" />
          <Button onClick={() => handleCall("Matches", () => getMatchesData(date))} disabled={loading} size="sm" className="text-xs shrink-0 w-24">Get Matches</Button>
        </div>
        <div className="flex gap-2">
          <Input placeholder="matchId" value={matchId} onChange={(e) => setMatchId(e.target.value)} className="h-8 text-xs w-1/3" />
          <Input placeholder="selection" value={selection} onChange={(e) => setSelection(e.target.value)} className="h-8 text-xs w-1/3" />
          <Button onClick={() => handleCall("Predict", () => postMatchPrediction(matchId, selection))} disabled={loading} size="sm" className="text-xs shrink-0 w-1/3">Predict</Button>
        </div>
        {error && <p className="text-xs text-destructive break-all">{error}</p>}
        {result && (
          <div className="text-xs space-y-1">
            <p className="text-muted-foreground">✅ {result.action} success</p>
            <pre className="font-mono bg-muted p-2 rounded-md break-all text-foreground text-[10px] overflow-auto max-h-40">
              {JSON.stringify(result.data, null, 2)}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function TestDashboard() {
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="space-y-1">
        <h2 className="text-xl font-bold text-foreground">GoalFi Demo Version {__APP_BUILD_TIME__}</h2>
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground font-mono">
            Vault: {VAULT_ADDRESS.slice(0, 10)}…{VAULT_ADDRESS.slice(-6)}
          </p>
          <a href={`https://sepolia.basescan.org/address/${VAULT_ADDRESS}`} target="_blank" rel="noreferrer">
            <ExternalLink className="w-3 h-3 text-muted-foreground hover:text-foreground cursor-pointer" />
          </a>
        </div>
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground font-mono">
            USDC: {USDC_ADDRESS.slice(0, 10)}…{USDC_ADDRESS.slice(-6)}
          </p>
          <a href={`https://sepolia.basescan.org/address/${USDC_ADDRESS}`} target="_blank" rel="noreferrer">
            <ExternalLink className="w-3 h-3 text-muted-foreground hover:text-foreground cursor-pointer" />
          </a>
        </div>
      </div>

      <Separator />
      
      <div className="bg-muted/30 p-4 rounded-xl border border-border">
        <h2 className="text-lg font-bold text-foreground mb-4">The Backend</h2>
        <div className="space-y-4">
          <AuthTest />
          <ProfileTest />
          <MatchesTest />
        </div>
      </div>

      <Separator />

      <div className="bg-muted/30 p-4 rounded-xl border border-border">
        <h2 className="text-lg font-bold text-foreground mb-4">The Backend Smart Contract</h2>
        <div className="space-y-4">
          <WalletInfo />
          <EIP712SigningTest />
          <GaslessTransactionTest />
          <VaultInteraction />
          
          <h3 className="text-sm font-semibold text-foreground pt-2">Risk Engine</h3>
          <BetQuoteTest />
          <InstantExitQuoteTest />
          <OracleSettleTest />

          <h3 className="text-sm font-semibold text-foreground pt-2">Vault Actions</h3>
          <ExecuteSettlementTest />

          <h3 className="text-sm font-semibold text-foreground pt-2">Place Bet</h3>
          <MockUSDCTest />
          <PlaceBetVaultTest />
        </div>
      </div>
    </div>
  );
}
