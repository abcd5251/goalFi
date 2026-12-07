import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import {
  LockStatus,
  useEarlyUnlockPenaltyBps,
  useGoalBalance,
  useLockEligibility,
  useLockRatios,
  useLockYearSeconds,
  useVeGoalPosition,
  useVeGoalWrites,
  type LockYears,
} from "@/hooks/useVeGoal";
import {
  useClaimableAllocations,
  useEsGoalBalance,
  useEsGoalClaim,
  useEsGoalVesterWrites,
  useInstantPenaltyBps,
  useVestDuration,
  useVestPositions,
  type ClaimableAllocation,
  type VestPosition,
} from "@/hooks/useEsGoal";
import { GOAL_DECIMALS, isGoalMarketEnabled } from "@/config/constants";
import { bpsToPercent, formatTokenDisplay, formatTokenRounded } from "@/lib/tokenAmount";
import {
  accruedMultiplierPoints,
  dailyMultiplierPoints,
  isAccruing,
} from "@/lib/multiplierPoints";
import { vestingProgress } from "@/lib/vestingProgress";
import { daysUntil, formatLockDate } from "@/lib/lockDate";
import { describeContractError } from "@/lib/contractErrors";
import { useAppStore } from "@/store/useAppStore";
import { useBoostedYield } from "@/hooks/useBoostedYield";
import { useGoalMarket } from "@/hooks/useGoalMarket";
import { useGoalPrice } from "@/hooks/useGoalPrice";
import { useNowDerived } from "@/hooks/useNowTick";
import { TokenBalanceCard } from "./TokenBalanceCard";
import { TokenIncentiveCard } from "./TokenIncentiveCard";
import { TierPositionCard } from "./TierPositionCard";
import { MyLockCard } from "./MyLockCard";
import { EsGoalBalanceCard } from "./EsGoalBalanceCard";
import { GovernanceWeightCard } from "./GovernanceWeightCard";
import { TokenIncentiveVestingCard, type VestTrack } from "./TokenIncentiveVestingCard";
import { UnpaidDividendsCard } from "@/components/UnpaidDividendsCard";
import { CrisisRescueSubsidyCard } from "./CrisisRescueSubsidyCard";
import { PrimaryButton } from "./goalUi";
import { LockGoalSheet } from "@/components/sheets/LockGoalSheet";
import { ManageLockSheet, type ManageLockTab } from "@/components/sheets/ManageLockSheet";
import { ClaimEsGoalSheet } from "@/components/sheets/ClaimEsGoalSheet";
import { SwapEsGoalSheet } from "@/components/sheets/SwapEsGoalSheet";
import { GoalTradeSheet } from "@/components/sheets/GoalTradeSheet";
import { GoalPriceChart } from "@/components/dashboard/GoalPriceChart";
import {
  useDividendLedger,
  useEsGoalPosition,
  useGoalPriceHistory,
  useLine3Status,
} from "@/hooks/useDashboardRequirements";
import { boostedYieldPeriod } from "@/lib/boostedYieldPeriod";
import { percentChange } from "@/lib/seriesChange";

/**
 * Why the boost and yield figures render as em-dashes.
 *
 * Stated in the UI rather than only in a code comment, because an LP looking at a blank
 * boost needs to know it is a missing feed and not a zero position.
 */
const YIELD_UNAVAILABLE = "Awaiting the boosted-yield feed from the risk engine.";

type Sheet =
  | { kind: "lock" }
  // Which of Manage Lock's two tabs the card button that opened it was asking for. The
  // sheet defaults to Re-lock, so without this an "Early unlock" press lands on the
  // top-up form — the button said one thing and opened another.
  | { kind: "manage"; tab: ManageLockTab }
  | { kind: "claim"; track: VestTrack; esAmount: bigint }
  | { kind: "swap" }
  // Instant cash-out of the LIQUID wallet esGOAL — the only thing `cashOutInstant` can spend.
  | { kind: "cashout"; esAmount: bigint }
  | { kind: "trade"; side: "buy" | "sell" };

/**
 * Profile → $Goal: the token, the veGOAL lock, and esGOAL rewards on one screen.
 *
 * Replaces the former separate Staking and Rewards tabs. Balances and the lock are read
 * from Base Sepolia; the boost multiplier, the boosted-yield USDC figure and its
 * FULL/PRO-RATED verdict come from the risk-engine's Line ② endpoints via
 * `useBoostedYield`, and Buy/Sell is gated on the engine's own `configured` flag for the
 * $GOAL/USDC pool via `useGoalMarket`. Anything a feed cannot answer still renders as the
 * design's em-dash with a stated reason rather than an invented figure.
 */
const GoalSection = ({
  privacyMode,
  onOpenHistory,
  onAddLiquidity,
  unpaidDividends = null,
  totalDividendsPaid = null,
}: {
  privacyMode: boolean;
  onOpenHistory: () => void;
  onAddLiquidity: () => void;
  /**
   * Accrued-but-unpaid and lifetime-paid dividends, in USDC.
   *
   * Both come from the wallet-profile API that the Profile page already reads, so they are
   * handed down rather than fetched twice. `null` is a real unknown — the API may omit the
   * vault block entirely — and the card prints an em-dash for it rather than $0.00.
   */
  unpaidDividends?: number | null;
  totalDividendsPaid?: number | null;
}) => {
  const { address, isSmartAccount } = useEffectiveUser();
  const showToast = useAppStore((s) => s.showToast);
  const usdcBalance = useAppStore((s) => s.usdcBalance);

  // ── Reads ───────────────────────────────────────────────────────────────────
  const { data: goalBalance, refetch: refetchGoalBalance } = useGoalBalance(address);
  const { lock, status, votingWeight, refetch: refetchPosition } = useVeGoalPosition(address);
  const { ratios } = useLockRatios();
  const { data: penaltyBps } = useEarlyUnlockPenaltyBps();
  const { data: yearSeconds } = useLockYearSeconds();
  const eligibility = useLockEligibility(address);

  const { data: esBalance, refetch: refetchEsBalance } = useEsGoalBalance(address);
  const positions = useVestPositions(address);
  const { data: instantPenaltyBps } = useInstantPenaltyBps();
  const { data: vestDuration } = useVestDuration();

  // §XII's third yield track. Network-wide pool progress, plus this wallet's pending accrual
  // when one is connected — and the `currentEpoch` the two surfaces below both need.
  const line3 = useLine3Status(address);
  // B2: this wallet's Tier 1/2A awards and Tier 3 weight. Separate from `line3` because that
  // one is global pool state and must still load for a signed-out visitor.
  const tierPosition = useEsGoalPosition(address);
  // Sub-Ledger A's published weekly batches (§9.1/§X): the engine serves the Merkle proof, the
  // claim itself is on-chain. The epoch is a WEEK index the engine owns (weeks since
  // SUBLEDGER_A_START_UNIX), so the probe window comes from `line3` rather than the clock.
  const claimable = useClaimableAllocations(address, line3.data?.currentEpoch);
  // F3 / B5: the last distributed Line ② round, with §5.6's entitlement and haircut persisted.
  const dividendLedger = useDividendLedger(address);
  // The token position's "% today". The 24H window IS the day's series, so its own first→last
  // move is the figure; null while the feed has fewer than two samples, and the card then
  // prints no chip rather than a zero that reads as "flat".
  //
  // Lives up here with the other reads because the `!address` early return below is a return
  // from this component: a hook called after it runs on some renders and not others, which is
  // the rules-of-hooks violation eslint was flagging, and the kind that breaks by shifting
  // every later hook's slot rather than by throwing where you can see it.
  const priceHistory24h = useGoalPriceHistory("24H");
  const priceChange24hPct = percentChange(
    (priceHistory24h.data?.points ?? []).map((point) => Number(point.priceUsd)),
  );

  // ── Writes ──────────────────────────────────────────────────────────────────
  const lockWrites = useVeGoalWrites();
  const vester = useEsGoalVesterWrites();
  const esGoalClaim = useEsGoalClaim();
  const [claimingEpoch, setClaimingEpoch] = useState<number | null>(null);

  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);

  const refetchPositions = positions.refetch;
  const refetchClaimable = claimable.refetch;
  const refreshAll = useCallback(() => {
    refetchGoalBalance();
    refetchPosition();
    refetchEsBalance();
    refetchPositions();
    refetchClaimable();
  }, [refetchGoalBalance, refetchPosition, refetchEsBalance, refetchPositions, refetchClaimable]);

  useConfirmedWrite(lockWrites.receipt.isSuccess, lockWrites.reset, () => {
    setSheet(null);
    refreshAll();
    showToast?.("Transaction confirmed", { variant: "confirm" });
  });

  useConfirmedWrite(vester.receipt.isSuccess, vester.reset, () => {
    setSheet(null);
    refreshAll();
    showToast?.("Transaction confirmed", { variant: "confirm" });
  });

  useConfirmedWrite(esGoalClaim.receipt.isSuccess, esGoalClaim.reset, () => {
    refreshAll();
    showToast?.("esGOAL claimed — 365-day vesting has started", { variant: "confirm" });
  });

  // An external wallet hands the request over and returns, so a rejection or revert never
  // throws into `run` below — it only lands on the hook's `error`. Surface it here. A smart
  // account throws into `run` instead, so it is skipped to avoid a second toast.
  const writeErrors = [lockWrites.error, vester.error, esGoalClaim.error];
  useEffect(() => {
    if (isSmartAccount) return;
    const failed = writeErrors.find(Boolean);
    if (!failed) return;
    showToast?.(describeContractError(failed, "Transaction failed"), { variant: "error" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockWrites.error, vester.error, esGoalClaim.error, isSmartAccount]);

  const run = async (label: string, fn: () => Promise<unknown> | unknown) => {
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      // VeGoalLock and the vester revert with bare custom errors (NotLp, InvalidTerm, …),
      // which reach a toast as an undecodable selector unless they're named.
      showToast?.(`${label} failed: ${describeContractError(error, `${label} failed`)}`, {
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  // ── Derived: lock + Multiplier Points (whitepaper §5.4) ──────────────────────
  const hasLock = !!lock && lock.amount > 0n;
  // `statusOf` is only as fresh as the last read, and the position is not polled — so a page
  // left open across the end of the lock kept offering "Add to Lock" / "Early Unlock" (both
  // revert once it has ended). The clock says the same thing the contract will: ACTIVE ends at
  // `block.timestamp >= end`.
  const lockEnded = useUnixPassed(hasLock && lock ? Number(lock.end) : null);
  const expired = status === LockStatus.ExpiredPendingAction || (hasLock && lockEnded);
  // Through a ref: the read hooks' refetch functions are not guaranteed stable, and an effect
  // keyed on one would refetch on every render once the flag is set.
  const refetchPositionRef = useRef(refetchPosition);
  refetchPositionRef.current = refetchPosition;
  useEffect(() => {
    if (lockEnded) refetchPositionRef.current();
  }, [lockEnded]);

  // §9.1: a weekly batch publishes the Merkle root at `nextBatchAt`. Without a re-read the
  // section kept showing last week's pending figure and no claim until the page was reloaded.
  // `claimable` also polls on its own (the root can land a little after the hour).
  const nextBatchAt = tierPosition.data?.nextBatchAt;
  const batchDue = useUnixPassed(
    typeof nextBatchAt === "number" && Number.isFinite(nextBatchAt) ? nextBatchAt : null,
  );
  const refreshBatchRef = useRef(() => {});
  refreshBatchRef.current = () => {
    line3.refresh();
    tierPosition.refresh();
    refetchClaimable();
  };
  useEffect(() => {
    if (batchDue) refreshBatchRef.current();
  }, [batchDue]);
  // Coming back to the tab is the other moment a batch (or the lock's end) is likely to have
  // happened while nothing was watching.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      refreshBatchRef.current();
      refetchPositionRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // MPs accrue per-second, so they're recomputed off the shared 1 Hz clock — but only
  // re-render when the *formatted* string changes, which is far less than once a second.
  const mpDisplay = useNowDerived(
    () => (hasLock && lock ? formatTokenRounded(accruedMultiplierPoints(lock), GOAL_DECIMALS) : "0.00"),
    hasLock,
  );
  const dailyMpDisplay = useMemo(() => {
    if (!hasLock || !lock || !isAccruing(lock)) return null;
    return formatTokenRounded(dailyMultiplierPoints(lock), GOAL_DECIMALS);
  }, [hasLock, lock]);

  // ── Derived: esGOAL vesting tracks (whitepaper §5.6) ─────────────────────────
  const { incentiveTrack, crisisTrack, extraIncentive, extraCrisis } = useMemo(
    () => splitVestTracks(positions.positions, vestDuration as bigint | undefined),
    [positions.positions, vestDuration],
  );

  const balance = (goalBalance as bigint | undefined) ?? 0n;
  const esGoalBalance = (esBalance as bigint | undefined) ?? 0n;
  // `receipt.isLoading` covers the gap between the hash arriving and the block mining, when an
  // external wallet has stopped being "pending" but a second tap would still send a duplicate.
  const pending =
    busy ||
    lockWrites.isPending ||
    vester.isPending ||
    lockWrites.receipt.isLoading ||
    vester.receipt.isLoading;
  // Line ② (Boosted Yield) and the $GOAL market status both come from the risk-engine.
  const boosted = useBoostedYield(address);
  // v9's "Lock boosted yield · this period". Built from the newest persisted round rather than
  // a live rate: §5.6 freezes the entitlement and the haircut at distribution time, so the
  // payout and the "% paid out" are facts about that round, not about today's pool.
  const boostedPeriod = useMemo(
    () => boostedYieldPeriod(dividendLedger.data?.distributions, boosted.principalUsd),
    [dividendLedger.data, boosted.principalUsd],
  );
  const goalPrice = useGoalPrice();
  const market = useGoalMarket();
  // Both gates must hold: a router address to route the swap through, and a pool the
  // engine can actually quote against. Either one missing means Buy/Sell cannot transact.
  // The router is enough to open the real trade sheet. A missing quote endpoint is handled
  // inside the sheet as an honest unavailable state instead of making the CTA disappear.
  const marketEnabled = isGoalMarketEnabled();
  const goalUsdPrice = goalPrice.priceUsd;
  const vestingBalance = useMemo(
    () =>
      positions.positions
        .filter((position) => !position.closed)
        .reduce((total, position) => total + (position.esAmount - position.claimed), esGoalBalance),
    [positions.positions, esGoalBalance],
  );
  const lockTermYears = useMemo(() => {
    if (!lock || !yearSeconds || yearSeconds <= 0n) return null;
    return Math.max(1, Math.round(Number(lock.end - lock.start) / Number(yearSeconds)));
  }, [lock, yearSeconds]);
  const ratio = lock ? (lock.ratioBps / 10_000).toFixed(2) : null;
  /**
   * A token quantity priced in USDC, or `null` when the price feed cannot answer.
   *
   * esGOAL is priced off the $GOAL feed because §5.6 redeems it 1:1 into $GOAL — there is no
   * separate esGOAL market to quote, and inventing one would be a made-up number.
   */
  const usdValue = (formatted: string) => {
    const tokens = Number(formatted.replace(/,/g, ""));
    if (goalUsdPrice === null || !Number.isFinite(tokens)) return null;
    return `$${(tokens * goalUsdPrice).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };
  const formatUsdcFigure = (value: number | null) =>
    privacyMode
      ? "••••••••"
      : value === null || value === undefined
        ? "—"
        : value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lockedUsd = usdValue(formatTokenDisplay(lock?.amount ?? 0n, GOAL_DECIMALS));
  const esGoalUsd = usdValue(formatTokenDisplay(esGoalBalance, GOAL_DECIMALS));

  // Shared inputs for the lock sheets' Projected Boost row. Built here so both sheets
  // project off the same engine `Factor` the $Goal card's live multiplier uses.
  const boostContext = useMemo(
    () => ({
      factor: boosted.factor ?? undefined,
      mpTokens: hasLock && lock ? Number(accruedMultiplierPoints(lock)) / 1e18 : 0,
      veTokens: lock ? Number(lock.veAmount) / 1e18 : 0,
      goalUsdPrice: boosted.stats?.goalUsdPrice,
      principalUsd: boosted.principalUsd ?? undefined,
    }),
    [boosted.factor, boosted.stats?.goalUsdPrice, boosted.principalUsd, hasLock, lock],
  );

  if (!address) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="font-oxanium text-[16px] font-semibold text-[#F1F9FF]">Connect a wallet</p>
        <p className="mt-1 font-oxanium text-[13px] text-[#9FBAD4]">
          Sign in to lock $GOAL and claim esGOAL rewards.
        </p>
      </div>
    );
  }

  /**
   * Locking is LP-only on-chain (§5.3, and `lock()` reverts `NotLp`), so a wallet that
   * isn't an LP gets the design's dedicated funnel — balance plus a route into the vault —
   * rather than a lock card whose only button can never fire.
   */
  const showLpFunnel = !eligibility.isLoading && eligibility.gateActive && !eligibility.isLp && !hasLock;


  return (
    <div className="px-4 pb-6">
      {/* No privacy / history row: both live in the persistent header now (Figma 3101:4026),
          which sits above every Profile tab. */}
      <div className="flex flex-col gap-[24px]">
        <TokenBalanceCard
          freeBalance={formatTokenDisplay(balance, GOAL_DECIMALS)}
          lockedBalance={formatTokenDisplay(lock?.amount ?? 0n, GOAL_DECIMALS)}
          vestingBalance={formatTokenDisplay(vestingBalance, GOAL_DECIMALS)}
          goalUsdPrice={goalUsdPrice}
          priceStaleAgeSeconds={goalPrice.stale ? goalPrice.ageSeconds ?? Infinity : null}
          priceChange24hPct={priceChange24hPct}
          marketEnabled={marketEnabled}
          marketDisabledReason={isGoalMarketEnabled() ? market.disabledReason : "$GOAL router is not configured."}
          privacyMode={privacyMode}
          onBuy={() => setSheet({ kind: "trade", side: "buy" })}
          onSell={() => setSheet({ kind: "trade", side: "sell" })}
          onHistory={onOpenHistory}
        />

        <GoalPriceChart currentPrice={goalUsdPrice} />

        {showLpFunnel ? (
          <div className="flex flex-col items-center gap-[16px] pt-[24px]">
            <div className="text-center">
              <p className="font-oxanium text-[16px] font-bold leading-[24px] text-[#F1F9FF]">
                Start earning more!
              </p>
              <p className="mt-1 font-oxanium text-[14px] font-normal leading-[22px] text-[#F1F9FF]">
                Deposit liquidity to unlock Token &amp; Staking.
              </p>
            </div>
            <PrimaryButton onClick={onAddLiquidity} className="w-full">
              + Add liquidity
            </PrimaryButton>
          </div>
        ) : (
          <>
            <MyLockCard
              lockedGoal={formatTokenDisplay(lock?.amount ?? 0n, GOAL_DECIMALS)}
              lockedUsd={lockedUsd}
              veGoal={formatTokenDisplay(lock?.veAmount ?? 0n, GOAL_DECIMALS)}
              boost={boosted.boost}
              multiplierPoints={mpDisplay}
              dailyMultiplierPoints={dailyMpDisplay}
              expiryLabel={formatLockDate(lock?.end)}
              lockTermYears={lockTermYears}
              ratio={ratio}
              earlyUnlockPenaltyPercent={
                penaltyBps === undefined ? null : bpsToPercent(Number(penaltyBps))
              }
              daysUntilExpiry={hasLock ? daysUntil(lock?.end) : null}
              expired={expired}
              hasLock={hasLock}
              canLock={eligibility.canLock}
              lockBlockedReason="Locking is for liquidity providers. Add USDC liquidity to the vault first, then come back to lock your $GOAL."
              busy={pending}
              privacyMode={privacyMode}
              onLock={() => setSheet({ kind: "lock" })}
              onManage={() => setSheet({ kind: "manage", tab: "relock" })}
              onEarlyUnlock={() => setSheet({ kind: "manage", tab: "unlock" })}
              onRelock={() => setSheet({ kind: "manage", tab: "relock" })}
              onWithdraw={() => run("Withdraw", () => lockWrites.unlock())}
              onInfo={() =>
                showToast?.(
                  "Locking $GOAL earns veGOAL voting weight. Multiplier Points accrue daily (0.27397% of veGOAL) until the lock expires.",
                  { variant: "info", sticky: true },
                )
              }
            />

            {esGoalBalance > 0n && (
              <EsGoalBalanceCard
                balance={formatTokenDisplay(esGoalBalance, GOAL_DECIMALS)}
                usdValue={esGoalUsd}
                busy={pending}
                privacyMode={privacyMode}
                onSwap={() => setSheet({ kind: "swap" })}
                onCashOut={() => setSheet({ kind: "cashout", esAmount: esGoalBalance })}
              />
            )}

            {/* Line ② — Figma 2878:4987. The last distributed round's frozen payout, the
                share of the entitlement it represents, and the dividends still owed. */}
            <UnpaidDividendsCard
              unpaid={formatUsdcFigure(unpaidDividends)}
              totalPaidOut={formatUsdcFigure(totalDividendsPaid)}
              period={boostedPeriod}
              masked={privacyMode}
              onInfo={() =>
                showToast?.(
                  "Principal × base rate × up to 1.5×, by lock weight — pro-rated if the pool falls short. An annual figure, paid weekly once it clears 5 USDC.",
                  { variant: "info", sticky: true },
                )
              }
            />

            {/* §XII: Line ③ gets its own labelled track. It sits above the esGOAL vesting
                blocks because it is the programme those grants come out of — the pool first,
                then this wallet's position in it. */}
            <TokenIncentiveCard
              data={line3.data}
              loading={line3.loading}
              unavailableReason={line3.unavailableReason}
              masked={privacyMode}
              allocations={claimable.data ?? []}
              allocationsLoading={claimable.isLoading}
              claiming={busy || esGoalClaim.isPending || esGoalClaim.receipt.isLoading}
              claimingEpoch={claimingEpoch}
              nextBatchAt={
                tierPosition.data?.tier3.networkWeightAsOf != null
                  ? tierPosition.data.nextBatchAt
                  : null
              }
              onClaim={(allocation: ClaimableAllocation) => {
                setClaimingEpoch(allocation.epoch);
                return run("Claim", () => esGoalClaim.claim(allocation));
              }}
              onRetry={line3.refresh}
            />

            {/* The per-wallet half of Line ③ (B2). Only rendered with a wallet: every figure on
                it is per-wallet, so there is nothing for a signed-out visitor to see. */}
            {address && (
              <TierPositionCard
                position={tierPosition.data}
                status={line3.data}
                loading={tierPosition.loading}
                unavailableReason={tierPosition.unavailableReason}
                masked={privacyMode}
                onRetry={tierPosition.refresh}
                onInfo={() =>
                  showToast?.(
                    "Tier 1: your first LP deposit. Tier 2A: your first $GOAL lock. Tier 3: your share of network weight. Paid in weekly batches.",
                    { variant: "info", sticky: true },
                  )
                }
              />
            )}


            <TokenIncentiveVestingCard
              incentive={incentiveTrack}
              goalUsdPrice={goalUsdPrice}
              instantPenaltyBps={instantPenaltyBps === undefined ? undefined : Number(instantPenaltyBps)}
              busy={pending}
              privacyMode={privacyMode}
              onClaimNow={(track) => {
                const position = positions.positions.find((p) => p.id === track.id);
                if (!position) return;
                setSheet({
                  kind: "claim",
                  track,
                  esAmount: position.esAmount - position.claimed,
                });
              }}
              onVest={() => setSheet({ kind: "swap" })}
              onInfo={() =>
                showToast?.(
                  "A time-limited esGOAL subsidy that vests over 365 days. Claiming early burns part of what's left.",
                  { variant: "info", sticky: true },
                )
              }
            />

            {crisisTrack && (
              <CrisisRescueSubsidyCard
                track={crisisTrack}
                goalUsdPrice={goalUsdPrice}
                privacyMode={privacyMode}
              />
            )}

            <GovernanceWeightCard
              votingWeight={
                votingWeight === undefined
                  ? null
                  : formatTokenDisplay(votingWeight, GOAL_DECIMALS)
              }
              privacyMode={privacyMode}
            />

            {(extraIncentive > 0 || extraCrisis > 0) && (
              <p className="px-1 font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
                {`Showing the position closest to maturity. ${
                  extraIncentive + extraCrisis
                } other vesting position${extraIncentive + extraCrisis === 1 ? "" : "s"} not shown.`}
              </p>
            )}
          </>
        )}
      </div>

      {/* ── Sheets ── */}
      {sheet?.kind === "lock" && (
        <LockGoalSheet
          balance={balance}
          ratios={ratios}
          yearSeconds={yearSeconds as bigint | undefined}
          busy={pending}
          boostContext={boostContext}
          wallet={address}
          onClose={() => setSheet(null)}
          onConfirm={(amount, years) => run("Lock", () => lockWrites.lock(amount, years))}
        />
      )}

      {sheet?.kind === "manage" && lock && (
        <ManageLockSheet
          lock={lock}
          balance={balance}
          ratios={ratios}
          yearSeconds={yearSeconds as bigint | undefined}
          penaltyBps={penaltyBps !== undefined ? Number(penaltyBps) : undefined}
          busy={pending}
          initialTab={sheet.tab}
          boostContext={boostContext}
          expired={expired}
          onClose={() => setSheet(null)}
          onRelock={(addAmount, years) =>
            run("Re-lock", () =>
              lockWrites.relockWithAmount(addAmount, years as LockYears, { expired }),
            )
          }
          onIncrease={(addAmount) => run("Add to lock", () => lockWrites.increaseAmount(addAmount))}
          onEarlyUnlock={() => run("Early unlock", () => lockWrites.earlyUnlock())}
        />
      )}

      {sheet?.kind === "claim" && (
        <ClaimEsGoalSheet
          esAmount={sheet.esAmount}
          penaltyBps={instantPenaltyBps !== undefined ? Number(instantPenaltyBps) : undefined}
          progress={sheet.track.progress}
          busy={pending}
          onClose={() => setSheet(null)}
          onConfirm={() =>
            run("Claim", () =>
              sheet.track.progress?.complete
                ? vester.claimPosition(sheet.track.id)
                : vester.cashOutInstant(sheet.esAmount),
            )
          }
        />
      )}

      {sheet?.kind === "cashout" && (
        <ClaimEsGoalSheet
          esAmount={sheet.esAmount}
          penaltyBps={instantPenaltyBps !== undefined ? Number(instantPenaltyBps) : undefined}
          progress={undefined}
          busy={pending}
          onClose={() => setSheet(null)}
          onConfirm={() => run("Claim", () => vester.cashOutInstant(sheet.esAmount))}
        />
      )}

      {sheet?.kind === "swap" && (
        <SwapEsGoalSheet
          esAmount={esGoalBalance}
          vestDurationDays={
            vestDuration !== undefined ? Math.round(Number(vestDuration) / 86_400) : undefined
          }
          busy={pending}
          onClose={() => setSheet(null)}
          onConfirm={() =>
            run("Start vesting", () =>
              vester.startVesting(esGoalBalance),
            )
          }
        />
      )}

      {sheet?.kind === "trade" && (
        <GoalTradeSheet
          side={sheet.side}
          available={sheet.side === "buy" ? usdcBalance : Number(formatTokenDisplay(balance, GOAL_DECIMALS).replace(/,/g, ""))}
          onClose={() => setSheet(null)}
          onConfirmed={() => {
            setSheet(null);
            refreshAll();
            showToast?.(`${sheet.side === "buy" ? "Buy" : "Sell"} confirmed`, { variant: "confirm" });
          }}
        />
      )}
    </div>
  );
};

/**
 * Fire `onSettled` exactly once per confirmed receipt.
 *
 * Latched: a dependency change while the receipt is still flagged successful would
 * otherwise refetch and re-toast a second time — the same guard the previous Staking and
 * Rewards sections carried, kept because the failure mode is a duplicate toast.
 */
function useConfirmedWrite(succeeded: boolean, reset: () => void, onSettled: () => void) {
  const settled = useRef(false);
  const handler = useRef(onSettled);
  handler.current = onSettled;

  useEffect(() => {
    if (!succeeded) {
      settled.current = false;
      return;
    }
    if (settled.current) return;
    settled.current = true;
    handler.current();
    reset();
  }, [succeeded, reset]);
}

/** setTimeout's ceiling (~24.8 days); a later deadline re-arms after this long. */
const MAX_TIMER_MS = 2_147_000_000;

/**
 * Whether the wall clock has reached `deadline` (unix seconds), re-rendering at the moment it
 * does. One timer aimed at the deadline rather than a 1 Hz subscription: the lock's end and
 * the weekly batch are days away, and the section is too large to re-render every second.
 */
function useUnixPassed(deadline: number | null): boolean {
  const [tick, setTick] = useState(0);
  const passed = deadline !== null && Date.now() / 1000 >= deadline;

  useEffect(() => {
    if (deadline === null || passed) return;
    const wait = Math.min(Math.max(0, deadline * 1000 - Date.now()), MAX_TIMER_MS);
    const timer = window.setTimeout(() => setTick((n) => n + 1), wait + 50);
    return () => window.clearTimeout(timer);
  }, [deadline, passed, tick]);

  return passed;
}

/**
 * Split vest positions into the design's two tracks.
 *
 * §5.6 tags every grant at issuance as `normal` (Sub-Ledger A) or `crisis`, and the two
 * "are never intermingled" — so they never share a track, even though they share a
 * schedule. The design draws one track per tag; a wallet holding several positions of a
 * tag gets the one closest to maturity (earliest start), with the rest surfaced as a count
 * rather than silently dropped.
 */
function splitVestTracks(positions: VestPosition[], vestDuration: bigint | undefined) {
  const open = positions.filter((p) => !p.closed);
  const byStart = (a: VestPosition, b: VestPosition) => Number(a.start - b.start);

  const normal = open.filter((p) => !p.crisis).sort(byStart);
  const crisis = open.filter((p) => p.crisis).sort(byStart);

  const toTrack = (p: VestPosition | undefined): VestTrack | null =>
    p
      ? {
          id: p.id,
          // What's still owed, not the original grant — the claim acts on the remainder.
          amount: formatTokenDisplay(p.esAmount - p.claimed, GOAL_DECIMALS),
          totalAmount: formatTokenDisplay(p.esAmount, GOAL_DECIMALS),
          claimableAmount: formatTokenDisplay(p.claimable, GOAL_DECIMALS),
          unvestedAmount: formatTokenDisplay(
            p.esAmount - p.claimed > p.claimable ? p.esAmount - p.claimed - p.claimable : 0n,
            GOAL_DECIMALS,
          ),
          progress: vestingProgress(p, vestDuration),
          closed: p.closed,
        }
      : null;

  return {
    incentiveTrack: toTrack(normal[0]),
    crisisTrack: toTrack(crisis[0]),
    extraIncentive: Math.max(0, normal.length - 1),
    extraCrisis: Math.max(0, crisis.length - 1),
  };
}

export default GoalSection;
