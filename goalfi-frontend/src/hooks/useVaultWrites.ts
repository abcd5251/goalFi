import { useWaitForTransactionReceipt, usePublicClient } from "wagmi";
import { useAccount } from "wagmi";
import { useCurrentUser } from "@coinbase/cdp-hooks";
import { isAddress, parseUnits } from "viem";
import { useSmartWrite, SmartWriteCall } from "@/hooks/useSmartWrite";
import { VAULT_ADDRESS, USDC_ADDRESS, USDC_DECIMALS } from "@/config/constants";
import { GOALFI_VAULT_ABI, ERC20_ABI } from "@/config/vault";

/**
 * A typed amount ("25", "0.5", ".5", "12.") as 6-decimal base units, rounded half-up past the 6th
 * decimal. Strict on purpose: `parseFloat` read "1,000" as 1 and "12abc" as 12, so the hook would
 * have sent a different amount than the one on screen. Anything that is not a plain decimal is
 * refused here rather than guessed at.
 */
export function parseUsdcUnits(input: string): bigint {
  const trimmed = input.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) throw new Error("Enter a valid amount");
  return parseUnits(trimmed, USDC_DECIMALS);
}

export function generateTicketId(): string {
  const num = crypto.randomUUID
    ? parseInt(crypto.randomUUID().replace(/-/g, "").slice(0, 12), 16)
    : Math.floor(Math.random() * 900000000000) + 100000000000;
  return String(num % 900000000000 + 100000000000);
}

export function uuidToBigInt(uuid: string): bigint {
  return BigInt(uuid);
}

export function useEffectiveUser() {
  const { address: eoa } = useAccount();
  const { currentUser } = useCurrentUser();
  const smartAccount = currentUser?.evmSmartAccounts?.[0] as `0x${string}` | undefined;
  const address = (smartAccount ?? eoa) as `0x${string}` | undefined;
  return { address, eoa, smartAccount, isSmartAccount: !!smartAccount };
}

export function useVaultPlaceBet() {
  const { isSmartAccount, smartAccount } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();

  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const placeBet = async (
    ticketId:   bigint,
    matchIds:   bigint[],
    amount:     bigint,
    odds:       bigint,
    marketType: number,
    selectionIndex: number,
    lineValue: bigint,
    expiration: bigint,
    isParlay:   boolean,
    signature:  `0x${string}`,
  ) => {
    // Defense-in-depth: a zero amount emits a BetPlaced event the indexer
    // rejects, so the bet silently never shows up in the user's bet list.
    if (amount <= 0n) {
      throw new Error("Bet amount must be greater than 0");
    }

    if (isSmartAccount) {
      if (!publicClient) throw new Error("Public client not available");

      const usdcAddress = (await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "asset",
      })) as `0x${string}`;

      const balance = await publicClient.readContract({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [smartAccount as `0x${string}`],
      }) as bigint;
      if (balance < amount) {
        throw new Error(`Insufficient USDC balance: ${formatUnitsDisplay(balance, 6)} USDC available, ${formatUnitsDisplay(amount, 6)} USDC needed`);
      }

      const allowance = await publicClient.readContract({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [smartAccount as `0x${string}`, VAULT_ADDRESS],
      }) as bigint;

      console.log("═══════════════════════════════════════════");
      console.log("🔍 placeBet (Smart) debug info:");
      console.log("smartAccount:", smartAccount);
      console.log("vault:", VAULT_ADDRESS);
      console.log("ticketId:", ticketId.toString());
      console.log("amount:", amount.toString(), `(${formatUnitsDisplay(amount, 6)} USDC)`);
      console.log("═══════════════════════════════════════════");

      const calls: SmartWriteCall[] = [];

      if (allowance < amount) {
        calls.push({
          address: usdcAddress,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [VAULT_ADDRESS, amount],
        });
      }

      calls.push({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "placeBet",
        args: [ticketId, matchIds, amount, odds, marketType, selectionIndex, lineValue, expiration, isParlay, signature],
      });

      await smartWrite.write(calls);
    } else {
      console.log("═══════════════════════════════════════════");
      console.log("🔍 placeBet (EOA) debug info:");
      console.log("vault:", VAULT_ADDRESS);
      console.log("ticketId:", ticketId.toString());
      console.log("amount:", amount.toString(), `(${formatUnitsDisplay(amount, 6)} USDC)`);
      console.log("═══════════════════════════════════════════");

      await smartWrite.write({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "placeBet",
        args: [ticketId, matchIds, amount, odds, marketType, selectionIndex, lineValue, expiration, isParlay, signature],
      });
    }
  };

  return { 
    placeBet, 
    hash: smartWrite.hash, 
    isPending: smartWrite.isPending, 
    error: smartWrite.error, 
    receipt, 
    reset: smartWrite.reset, 
    smartAccount: smartAccount 
  };
}

function formatUnitsDisplay(value: bigint, decimals: number): string {
  const divisor = BigInt(10 ** decimals);
  const integer = value / divisor;
  const fraction = value % divisor;
  const fractionStr = fraction.toString().padStart(decimals, "0").replace(/0+$/, "");
  return fractionStr ? `${integer}.${fractionStr}` : `${integer}`;
}

export function useVaultExecuteSettlement() {
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const executeSettlement = (
    _caller:   `0x${string}`,
    ticketId:  bigint,
    matchId:   bigint,
    player:    `0x${string}`,
    betAmount: bigint,
    winnings:  bigint,
    isVerified: boolean,
  ) =>
    // Returned so a failed send rejects to the caller instead of becoming an unhandled rejection.
    smartWrite.write({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "executeSettlement",
      args: [ticketId, matchId, player, betAmount, winnings, isVerified],
    });

  return { executeSettlement, hash: smartWrite.hash, isPending: smartWrite.isPending, error: smartWrite.error, receipt, reset: smartWrite.reset };
}


// ─── House Pool (LP) Hooks ────────────────────────────────────────────────────

/** LP Deposit: approve USDC if needed → vault.deposit(assets, receiver) → mint gUSDC shares */
export function useVaultLPDeposit() {
  const { address, isSmartAccount } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const deposit = async (amountUsdc: string) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");

    const assets = parseUsdcUnits(amountUsdc);
    if (assets <= 0n) throw new Error("Amount must be greater than 0");

    const usdcAddress = (await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "asset",
    })) as `0x${string}`;

    const [balance, allowance] = await Promise.all([
      publicClient.readContract({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [address],
      }) as Promise<bigint>,
      publicClient.readContract({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [address, VAULT_ADDRESS],
      }) as Promise<bigint>,
    ]);

    if (balance < assets) {
      throw new Error(
        `Insufficient USDC: ${formatUnitsDisplay(balance, 6)} available, ${formatUnitsDisplay(assets, 6)} needed`,
      );
    }

    console.log("═══════════════════════════════════════════");
    console.log("🏦 LP Deposit debug:");
    console.log("user:", address);
    console.log("assets:", assets.toString(), `(${formatUnitsDisplay(assets, 6)} USDC)`);
    console.log("allowance:", allowance.toString());
    console.log("═══════════════════════════════════════════");

    const calls: SmartWriteCall[] = [];

    if (allowance < assets) {
      calls.push({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [VAULT_ADDRESS, assets],
      });
    }

    calls.push({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "deposit",
      args: [assets, address],
    });

    await smartWrite.write(calls);
  };

  return {
    deposit,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

/** Withdraw USDC: on-chain ERC-20 transfer of USDC from the user's wallet to a Base address */
export function useWithdrawUsdc() {
  const { address } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const withdraw = async (amountUsdc: string, to: string) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");
    if (!isAddress(to)) throw new Error("Invalid destination address");

    const assets = parseUsdcUnits(amountUsdc);
    if (assets <= 0n) throw new Error("Amount must be greater than 0");

    const balance = (await publicClient.readContract({
      address: USDC_ADDRESS,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [address],
    })) as bigint;

    if (balance < assets) {
      throw new Error(
        `Insufficient USDC: ${formatUnitsDisplay(balance, 6)} available, ${formatUnitsDisplay(assets, 6)} needed`,
      );
    }

    console.log("═══════════════════════════════════════════");
    console.log("💸 Withdraw USDC debug:");
    console.log("from:", address);
    console.log("to:", to);
    console.log("assets:", assets.toString(), `(${formatUnitsDisplay(assets, 6)} USDC)`);
    console.log("═══════════════════════════════════════════");

    await smartWrite.write({
      address: USDC_ADDRESS,
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [to as `0x${string}`, assets],
    });
  };

  return {
    withdraw,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

/** LP Instant Withdraw: compute dynamic UR-fee → executeSecureWithdraw */
export function useVaultLPInstantWithdraw() {
  const { address } = useEffectiveUser();
  const publicClient = usePublicClient();
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const withdrawInstant = async (sharesHuman: string) => {
    if (!address || !publicClient) throw new Error("Wallet not connected");

    const shares = parseUsdcUnits(sharesHuman);
    if (shares <= 0n) throw new Error("Amount must be greater than 0");

    // Convert gUSDC shares → USDC assets at current NAV
    const assets = (await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "previewRedeem",
      args: [shares],
    })) as bigint;

    // Read vault state for fee computation
    const [freeVal, lockedVal, alphaBps] = await Promise.all([
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "freeAssets",
      }) as Promise<bigint>,
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "lockedAssets",
      }) as Promise<bigint>,
      publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: GOALFI_VAULT_ABI,
        functionName: "dynamicAlphaBps",
      }) as Promise<bigint>,
    ]);

    // fee = assets × (alphaBps / 10 000) × (locked / total)
    const totalPool = freeVal + lockedVal;
    const fee =
      totalPool > 0n
        ? (assets * alphaBps * lockedVal) / (totalPool * 10000n)
        : 0n;

    console.log("═══════════════════════════════════════════");
    console.log("⚡ LP Instant Withdraw debug:");
    console.log("user:", address);
    console.log("shares:", shares.toString(), `(${formatUnitsDisplay(shares, 6)} gUSDC)`);
    console.log("assets:", assets.toString(), `(${formatUnitsDisplay(assets, 6)} USDC)`);
    console.log("fee:", fee.toString(), `(${formatUnitsDisplay(fee, 6)} USDC)`);
    console.log("receive:", (assets - fee).toString(), `(${formatUnitsDisplay(assets - fee, 6)} USDC)`);
    console.log("═══════════════════════════════════════════");

    await smartWrite.write({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "executeSecureWithdraw",
      args: [address, assets, fee],
    });
  };

  return {
    withdrawInstant,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}

/** LP Zero-Fee Withdraw: triggerBlastDoor(true) to enter 24-hour escrow */
export function useVaultLPBlastDoor() {
  const smartWrite = useSmartWrite();
  const receipt = useWaitForTransactionReceipt({ hash: smartWrite.hash });

  const triggerEscrow = async () => {
    console.log("🔒 Triggering Blast Door — 24h escrow initiated");
    await smartWrite.write({
      address: VAULT_ADDRESS,
      abi: GOALFI_VAULT_ABI,
      functionName: "triggerBlastDoor",
      args: [true],
    });
  };

  return {
    triggerEscrow,
    hash: smartWrite.hash,
    isPending: smartWrite.isPending,
    error: smartWrite.error,
    receipt,
    reset: smartWrite.reset,
  };
}
