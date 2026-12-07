import { useEffect, useRef, useCallback } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useUsdcBalance } from "@/hooks/useVaultReads";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import type { BetTicket } from "@/services/riskEngine";
import type { Address } from "@solana/kit";
import { rpc } from "@/solana/wallet";
import { getUserBetTickets } from "@/solana/sdk";
import { USDC_DECIMALS } from "@/config/constants";
import { payoutBaseUnits } from "@/lib/odds";

const POLL_INTERVAL_MS = 15_000; // poll every 15s — real-time not critical for MVP

/** Ticket fields arrive as integers in string, number or bigint form. */
function toBaseUnits(v: string | number | bigint): bigint {
  if (typeof v === "bigint") return v;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? BigInt(Math.trunc(parsed)) : 0n;
}

/**
 * Derives portfolio values from on-chain USDC balance + risk-engine bet tickets.
 *
 * - openBetsValue  = sum of `amount` for active/pending tickets (÷1e6)
 * - totalWon       = sum of `amount × odds` for won tickets (÷1e6, odds ÷1000)
 * - totalStaked    = sum of `amount` for all settled tickets (÷1e6)
 * - pnl            = totalWon − totalLost
 */
function derivePortfolio(tickets: BetTicket[]) {
  // Accumulate in base units. `amount` and `odds` are both integers on the ticket, so
  // every payout here is the same figure the vault actually paid — the single float
  // conversion happens once, at the return, because the store tiles take numbers.
  let openBetsRaw = 0n;
  let wonPayoutRaw = 0n;
  let lostStakeRaw = 0n;

  for (const t of tickets) {
    const amount = toBaseUnits(t.amount);
    const status = (t.status ?? "").toLowerCase();

    if (status === "pending" || status === "active") {
      openBetsRaw += amount;
    } else if (status === "won" || status === "finished") {
      // Profit only: the stake came back with the payout.
      wonPayoutRaw += payoutBaseUnits(amount, Number(toBaseUnits(t.odds))) - amount;
    } else if (status === "lost") {
      lostStakeRaw += amount;
    }
    // "refunded" tickets don't affect PnL
  }

  const toUsdc = (value: bigint) => Number(value) / 10 ** USDC_DECIMALS;

  return {
    openBetsValue: toUsdc(openBetsRaw),
    totalWon: toUsdc(wonPayoutRaw),
    pnl: toUsdc(wonPayoutRaw - lostStakeRaw),
  };
}

/**
 * Syncs the Wallet tab's portfolio values from real data sources:
 * - USDC balance: on-chain read (wagmi)
 * - Open bets / PnL: derived from risk-engine GET /profile/bets?wallet=
 */
export function usePortfolioSocket() {
  const { address } = useEffectiveUser();
  const { data: rawUsdcBalance, refetch } = useUsdcBalance(address);
  const setPortfolioValues = useAppStore((s) => s.setPortfolioValues);
  // Only the newest request may write. A mounted flag was not enough: it is re-armed on a wallet
  // switch, so wallet A's late answer landed under wallet B, and a slow poll could overwrite the
  // fresher answer of a refetch that started after it.
  const requestSeqRef = useRef(0);
  // `fetchPortfolio` awaits the bets request, and the balance read can land while it waits.
  // The closure's copy would still be undefined and write `loaded: false` over the real value,
  // leaving the stake sheet on "Available: —" until the next 15s poll.
  const rawUsdcBalanceRef = useRef(rawUsdcBalance);
  rawUsdcBalanceRef.current = rawUsdcBalance;

  // Sync on-chain USDC balance into store whenever it changes. The bet-derived
  // figures are carried over untouched — passing 0 here raced the real values
  // written by `fetchPortfolio` and blanked the open-bets and PnL tiles.
  useEffect(() => {
    const { usdcBalance, openBetsValue, markToMarketPnl } = useAppStore.getState();
    if (rawUsdcBalance === undefined) {
      // The read has not answered (first load, or the address just changed). Writing 0 here
      // made the stake sheet show "Available $0.00 / Insufficient balance" for a few seconds;
      // keep the last figure and mark it as not yet confirmed instead.
      setPortfolioValues(usdcBalance, openBetsValue, markToMarketPnl, false);
      return;
    }

    setPortfolioValues(Number(rawUsdcBalance) / 10 ** USDC_DECIMALS, openBetsValue, markToMarketPnl);
  }, [rawUsdcBalance, setPortfolioValues]);

  const fetchPortfolio = useCallback(async () => {
    if (!address) return;

    // Refresh on-chain USDC balance
    refetch();

    const seq = ++requestSeqRef.current;
    try {
      const tickets = (await getUserBetTickets(rpc, address as Address)) as unknown as BetTicket[];
      if (seq !== requestSeqRef.current) return;

      const { openBetsValue, pnl } = derivePortfolio(tickets);
      const { usdcBalance } = useAppStore.getState();
      const latestBalance = rawUsdcBalanceRef.current;
      const loaded = latestBalance !== undefined;
      const usdc = loaded ? Number(latestBalance) / 10 ** USDC_DECIMALS : usdcBalance;

      setPortfolioValues(
        usdc,
        Number(openBetsValue.toFixed(2)),
        Number(pnl.toFixed(2)),
        loaded,
      );
    } catch (err) {
      console.warn("[usePortfolioSocket] Failed to fetch bets:", err);
      // Keep last known values — don't reset to 0
    }
  }, [address, setPortfolioValues, refetch]);

  // Every balance read re-creates `fetchPortfolio`, so the latest one lives in a ref:
  // the poll timer is then built once per address instead of being torn down — and
  // firing an extra immediate fetch — on each balance update.
  const fetchPortfolioRef = useRef(fetchPortfolio);
  useEffect(() => {
    fetchPortfolioRef.current = fetchPortfolio;
  }, [fetchPortfolio]);

  // A balance that moves means a transaction just landed (a bet, a trade, a deposit), and the
  // ticket-derived tiles — open bets, P/L — are stale with it. Waiting for the 15s poll left
  // them showing the pre-bet figures. `fetchPortfolio` re-reads the balance, but it comes back
  // unchanged, so this cannot loop.
  const prevBalanceRef = useRef<bigint | undefined>(undefined);
  useEffect(() => {
    const previous = prevBalanceRef.current;
    prevBalanceRef.current = rawUsdcBalance;
    if (previous !== undefined && rawUsdcBalance !== undefined && previous !== rawUsdcBalance) {
      void fetchPortfolioRef.current();
    }
  }, [rawUsdcBalance]);

  // A bet that just landed in /profile/bets: re-derive open bets / P&L now instead of on the poll.
  const refreshNonce = useAppStore((s) => s.portfolioRefreshNonce);
  useEffect(() => {
    if (refreshNonce > 0) void fetchPortfolioRef.current();
  }, [refreshNonce]);

  // Initial fetch + polling interval
  useEffect(() => {
    void fetchPortfolioRef.current();

    const interval = setInterval(() => void fetchPortfolioRef.current(), POLL_INTERVAL_MS);
    return () => {
      // Invalidate whatever is in flight: it belongs to the previous wallet (or nobody).
      requestSeqRef.current += 1;
      clearInterval(interval);
    };
  }, [address]);
}
