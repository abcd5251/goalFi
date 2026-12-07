import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { address as toAddress, isAddress, type Address, type Instruction } from "@solana/kit";
import { getTransferInstruction, getCreateAssociatedTokenIdempotentInstructionAsync } from "@solana-program/token";
import { useSolanaWallet, currentSigner, sendInstructions } from "@/solana/wallet";
import {
  USDC_MINT,
  ata,
  depositIxs,
  faucetIxs,
  placeBetIxs,
  placeParlayIxs,
  withdrawIxs,
  claimIxs,
  type Selection,
  type Bet,
} from "@/solana/sdk";
import { SOLANA_BALANCE_KEY, SOLANA_SHARES_KEY, SOLANA_VAULT_KEY } from "@/hooks/useVaultReads";
import { PROFILE_BETS_QUERY_KEY } from "@/lib/profileBetsQuery";

/**
 * A typed amount ("25", "0.5", ".5", "12.") as 6-decimal base units. Strict on purpose: anything
 * that is not a plain decimal is refused rather than guessed at.
 */
export function parseUsdcUnits(input: string): bigint {
  const trimmed = input.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) throw new Error("Enter a valid amount");
  const [whole, frac = ""] = trimmed.split(".");
  const padded = (frac + "000000").slice(0, 6);
  const roundUp = frac.length > 6 && Number(frac[6]) >= 5 ? 1n : 0n;
  return BigInt(whole || "0") * 1_000_000n + BigInt(padded || "0") + roundUp;
}

export function generateTicketId(): string {
  return String(Date.now());
}

export function uuidToBigInt(uuid: string): bigint {
  return BigInt(uuid);
}

/** The connected Solana wallet (Wallet Standard or the in-app Demo Wallet). */
export function useEffectiveUser() {
  const address = useSolanaWallet((s) => s.address) ?? undefined;
  return { address, eoa: address, smartAccount: undefined as string | undefined, isSmartAccount: false };
}

/** Transaction state in the shape the EVM-era screens expect (`hash`, `receipt`, `reset`). */
function useSolanaTx() {
  const queryClient = useQueryClient();
  const [hash, setHash] = useState<string | undefined>();
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const run = useCallback(
    async (build: () => Promise<Instruction[]>): Promise<string> => {
      setPending(true);
      setError(null);
      try {
        const sig = await sendInstructions(await build());
        setHash(sig);
        void queryClient.invalidateQueries({ queryKey: [SOLANA_BALANCE_KEY] });
        void queryClient.invalidateQueries({ queryKey: [SOLANA_SHARES_KEY] });
        void queryClient.invalidateQueries({ queryKey: [SOLANA_VAULT_KEY] });
        void queryClient.invalidateQueries({ queryKey: [PROFILE_BETS_QUERY_KEY] });
        void queryClient.invalidateQueries({ queryKey: ["solana-market"] });
        return sig;
      } catch (e) {
        setError(e as Error);
        throw e;
      } finally {
        setPending(false);
      }
    },
    [queryClient],
  );

  const reset = useCallback(() => {
    setHash(undefined);
    setError(null);
  }, []);

  // `sendTransaction` resolves only once the transaction is confirmed, so a hash is a receipt.
  const receipt = useMemo(
    () => ({
      isSuccess: !!hash,
      isError: false,
      isLoading: isPending,
      data: hash ? { status: "success" as const, transactionHash: hash } : undefined,
    }),
    [hash, isPending],
  );
  return { run, hash, isPending, error, receipt, reset };
}

export interface PlaceBetInput {
  isParlay: boolean;
  selections: Selection[];
  stake: bigint;
  /** Parlays: the combined odds (x1000) the player accepted. */
  minCombinedOdds?: number;
}

export function useVaultPlaceBet() {
  const tx = useSolanaTx();
  const placeBet = async (input: PlaceBetInput): Promise<{ bet: Address; signature: string }> => {
    if (input.stake <= 0n) throw new Error("Bet amount must be greater than 0");
    let bet: Address | undefined;
    const signature = await tx.run(async () => {
      const user = currentSigner();
      const res = input.isParlay
        ? await placeParlayIxs(user, input.selections, input.stake, BigInt(input.minCombinedOdds ?? 0))
        : await placeBetIxs(user, input.selections[0], input.stake);
      bet = res.bet;
      return res.instructions;
    });
    return { bet: bet!, signature };
  };
  return { placeBet, hash: tx.hash, isPending: tx.isPending, error: tx.error, receipt: tx.receipt, reset: tx.reset, smartAccount: undefined };
}

/** Test USDC from the devnet faucet (1,000 per call). */
export function useFaucet() {
  const tx = useSolanaTx();
  const claim = () => tx.run(async () => faucetIxs(currentSigner()));
  return { claim, hash: tx.hash, isPending: tx.isPending, error: tx.error, reset: tx.reset };
}

/** Pay out a settled bet now (the keeper also cranks these automatically). */
export function useClaimBet() {
  const tx = useSolanaTx();
  const claim = (betAddress: Address, bet: Bet) => tx.run(async () => claimIxs(currentSigner(), betAddress, bet));
  return { claim, hash: tx.hash, isPending: tx.isPending, error: tx.error, reset: tx.reset };
}

// ─── House Pool (LP) ─────────────────────────────────────────────────────────

/** LP deposit: USDC -> House Pool, mints gUSDC shares at the current NAV. */
export function useVaultLPDeposit() {
  const tx = useSolanaTx();
  const deposit = async (amountUsdc: string) => {
    const assets = parseUsdcUnits(amountUsdc);
    if (assets <= 0n) throw new Error("Amount must be greater than 0");
    return tx.run(async () => depositIxs(currentSigner(), assets));
  };
  return { deposit, hash: tx.hash, isPending: tx.isPending, error: tx.error, receipt: tx.receipt, reset: tx.reset };
}

/** LP instant exit: burns gUSDC at NAV minus the utilisation-driven exit fee (stays in the pool). */
export function useVaultLPInstantWithdraw() {
  const tx = useSolanaTx();
  const withdrawInstant = async (sharesHuman: string) => {
    const shares = parseUsdcUnits(sharesHuman);
    if (shares <= 0n) throw new Error("Amount must be greater than 0");
    return tx.run(async () => withdrawIxs(currentSigner(), shares));
  };
  return { withdrawInstant, hash: tx.hash, isPending: tx.isPending, error: tx.error, receipt: tx.receipt, reset: tx.reset };
}

/** Send USDC to another Solana address. */
export function useWithdrawUsdc() {
  const tx = useSolanaTx();
  const withdraw = async (amountUsdc: string, to: string) => {
    if (!isAddress(to)) throw new Error("Invalid Solana address");
    const amount = parseUsdcUnits(amountUsdc);
    if (amount <= 0n) throw new Error("Amount must be greater than 0");
    await tx.run(async () => {
      const user = currentSigner();
      const dest = toAddress(to);
      return [
        await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: user, owner: dest, mint: USDC_MINT }),
        getTransferInstruction({ source: await ata(user.address, USDC_MINT), destination: await ata(dest, USDC_MINT), authority: user, amount }),
      ];
    });
  };
  return { withdraw, hash: tx.hash, isPending: tx.isPending, error: tx.error, receipt: tx.receipt, reset: tx.reset };
}
