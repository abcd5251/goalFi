import { useState, useEffect, useMemo } from "react";
import { useAppStore } from "@/store/useAppStore";
import { CreditCard } from "lucide-react";
import { isMatchPast } from "@/lib/timeUtils";
import { computeCombinedOdds, describeAllowedParlayLegCounts, isSignableParlayLegCount } from "@/lib/parlayUtils";
import { parlayKickoffStatus } from "@/lib/parlayKickoff";
import { useParlayLegCounts } from "@/hooks/useParlayLegCounts";
import { useParlayConfig } from "@/hooks/useParlayConfig";
import { useVaultPaused } from "@/hooks/useVaultPaused";
import { useParlayQuote } from "@/hooks/useParlayQuote";
import { useSelectionStatuses } from "@/hooks/useSelectionStatuses";
import { BETTING_CLOSED_TEXT, MARKET_SUSPENDED_TEXT, selectionStatusInput } from "@/lib/selectionStatus";
import { useNowTick } from "@/hooks/useNowTick";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { usePollUsdcBalance } from "@/hooks/useVaultReads";
import { SignInToBetButton } from "@/components/SignInToBetButton";
import { useScrollLock } from "@/hooks/useScrollLock";
import { DepositUsdcSheet } from "@/components/sheets/DepositUsdcSheet";
import ParlayLegRow from "@/components/ParlayLegRow";
import {
  PayoutProfitCard,
  QuickStakes,
  StakeAmountField,
  StakeDivider,
  StakeSheetFrame,
  StakeSheetHeader,
} from "@/components/StakeSheetParts";
import {
  USDC_DECIMALS,
  formatBaseUnitsTruncated,
  formatScaledOdds,
  parseStakeBaseUnits,
  payoutBaseUnits,
  usdcFromNumber,
} from "@/lib/odds";

/**
 * Collects the stake for a parlay before opening the confirmation flow.
 *
 * Mirrors `DigitalKeyboardDrawer` (the single-bet path). Without this step the
 * parlay flow opened straight into confirmation with a hardcoded stake of 0,
 * which propagated all the way to an on-chain `BetPlaced` event with amount 0.
 */
const ParlayStakeDrawer = () => {
  const {
    parlayStakeDrawerOpen, closeParlayStakeDrawer,
    parlayStakeDrawerLegs, parlayCart, matches, bettingPaused,
    openBetFlow, showToast, setRulesModalOpen,
  } = useAppStore();
  // A one-click smart parlay brings its own legs; otherwise this stakes the user's cart.
  const legs = parlayStakeDrawerLegs ?? parlayCart;

  const { address: depositAddress } = useEffectiveUser();
  // No address is a signed-out visitor: there is no balance to be short of.
  const signedOut = !depositAddress;
  const [amount, setAmount] = useState("50");
  const [depositOpen, setDepositOpen] = useState(false);

  useScrollLock(parlayStakeDrawerOpen);
  // Re-read the vault's pause flag as the sheet opens, so a paused vault blocks Confirm here.
  useVaultPaused(parlayStakeDrawerOpen);
  // See DigitalKeyboardDrawer: fresh on open, then re-read while the sheet stays up.
  const { data: walletBalance, isError: balanceReadFailed } = usePollUsdcBalance(depositAddress, parlayStakeDrawerOpen);

  // Reset when drawer opens
  useEffect(() => {
    if (parlayStakeDrawerOpen) {
      setAmount("50");
      setDepositOpen(false);
    }
  }, [parlayStakeDrawerOpen]);

  const config = useParlayConfig();
  const stakeBaseUnits = parseStakeBaseUnits(amount);
  const balanceBaseUnits = walletBalance ?? 0n;
  // Truncated, so "Max" can never pre-fill a stake above the actual balance.
  const maxStakeInput = formatBaseUnitsTruncated(balanceBaseUnits, USDC_DECIMALS, 2, { grouping: false });
  const balanceLoading = !signedOut && walletBalance === undefined;
  const insufficientBalance = !signedOut && !balanceLoading &&
    (balanceBaseUnits === 0n || stakeBaseUnits > balanceBaseUnits);
  const hasStake = stakeBaseUnits > 0n;

  const startedLegs = legs.filter((leg) => {
    const match = matches.find((m) => m.id === leg.matchId);
    return match ? isMatchPast(match) : false;
  });
  const hasStartedLeg = startedLegs.length > 0;
  // Only the allowed counts sign — the signer rejects every other one, so under the
  // 3-or-5 rule a 4-leg cart cannot confirm.
  const legCounts = useParlayLegCounts();
  const enoughLegs = isSignableParlayLegCount(legs.length);
  const nextLegTarget = legCounts.find((count) => count > legs.length);

  const nowSec = Math.floor(useNowTick(parlayStakeDrawerOpen) / 1000);
  const kickoff = parlayKickoffStatus(legs, nowSec, config.closeBeforeKickoffSec);
  const bettingClosed = hasStartedLeg || kickoff.kind === "closed";

  // Odds, payout and cap come from the engine's quote (V3.2 §2.5) — never multiplied here.
  const quoteState = useParlayQuote({
    legs,
    stakeBaseUnits,
    matches,
    enabled: parlayStakeDrawerOpen && enoughLegs && !bettingClosed && !insufficientBalance,
    refreshSeconds: Math.floor(config.quoteTtlSeconds * 0.8),
    ttlSeconds: config.quoteTtlSeconds,
  });
  const quoteExpired = quoteState.expired;

  // Live market state per leg (#113/#56): a suspended leg blocks Confirm until it reopens,
  // a closed one leaves the cart.
  const statusInputs = useMemo(() => legs.map((leg) => selectionStatusInput(leg, matches)), [legs, matches]);
  const { statuses: legStatuses } = useSelectionStatuses(statusInputs, parlayStakeDrawerOpen);
  const suspendedLeg = legs.some((_, i) => legStatuses[i]?.status === "SUSPENDED");
  const closedLegs = legs.filter((_, i) => legStatuses[i]?.status === "CLOSED");
  const closedLegKey = closedLegs.map((leg) => leg.id).join("|");
  useEffect(() => {
    if (!closedLegKey) return;
    const store = useAppStore.getState();
    // Only the user's own cart is edited; a one-click smart parlay just stays blocked.
    if (!store.parlayStakeDrawerLegs) {
      closedLegKey.split("|").forEach((id) => store.removeParlayLeg(id, true));
    }
    store.showToast(BETTING_CLOSED_TEXT, { variant: "warning" });
  }, [closedLegKey]);
  const legBlocked = suspendedLeg || closedLegs.length > 0;
  const quote = quoteState.status === "ready" ? quoteState.quote : null;
  // A quote for an older stake is not the price of this one; wait for the answer.
  const quoteFresh = quote !== null && usdcFromNumber(quote.stake) === stakeBaseUnits;
  // An engine without the quote endpoint: price the old way rather than block every parlay.
  const legacyPricing = quoteState.status === "unavailable";
  const pendingQuote = quoteState.status === "ready" ? quoteState.pendingQuote : null;
  const legChanges = quoteState.status === "ready" ? quoteState.legChanges : {};

  const combinedOdds = quoteFresh
    ? quote.combinedOddsScaled
    : legacyPricing
      ? computeCombinedOdds(legs)
      : null;
  const payout = quoteFresh
    ? usdcFromNumber(quote.estimatedPayout)
    : legacyPricing && combinedOdds !== null
      ? payoutBaseUnits(stakeBaseUnits, combinedOdds)
      : null;
  const profit = payout !== null ? payout - stakeBaseUnits : null;

  const belowMinStake = hasStake && stakeBaseUnits < usdcFromNumber(config.minStake);
  const aboveMaxStake = hasStake && config.maxStake !== null && stakeBaseUnits > usdcFromNumber(config.maxStake);
  // V3.2 (CEO 10-14): a stake at or above the cap itself is refused, since the payout can never
  // be below the stake. Between the max effective stake and the cap it is capped, not refused.
  const payoutCap = quoteFresh && quote.maxPayout > 0 ? quote.maxPayout : config.currentMaxPayout;
  const stakeAtOrAboveCap = hasStake && payoutCap > 0 && stakeBaseUnits >= usdcFromNumber(payoutCap);
  const priced = combinedOdds !== null && payout !== null && !pendingQuote;
  const canConfirm = !signedOut && !insufficientBalance && hasStake && enoughLegs && priced && !quoteExpired && !legBlocked && !belowMinStake && !aboveMaxStake && !stakeAtOrAboveCap && !bettingClosed && !balanceLoading;

  const setQuick = (val: number | "max") => {
    setAmount(val === "max" ? maxStakeInput : String(val));
  };

  const isQuickActive = (val: number | "max") => {
    if (!hasStake) return false;
    return stakeBaseUnits === parseStakeBaseUnits(val === "max" ? maxStakeInput : String(val));
  };

  const handleConfirm = () => {
    // Guard: never open the bet flow without a real stake — a zero here becomes
    // amount=0 in /sign-bet and an unindexable on-chain bet.
    if (!canConfirm || combinedOdds === null) return;
    if (hasStartedLeg) {
      showToast("Remove legs whose match has started before placing this parlay", { variant: "warning" });
      return;
    }
    // The slip carries the engine's prices, so the signed total matches what was quoted.
    const quotedLegs = quoteFresh
      ? legs.map((leg) => {
          const priced = quote.legs.find((q) => String(q.matchId) === String(leg.matchId));
          return priced ? { ...leg, odds: Math.round(priced.odds * 1000) } : leg;
        })
      : legs;
    openBetFlow("parlay", {
      odds: combinedOdds,
      stake: stakeBaseUnits,
      legs: quotedLegs,
      ...(quoteFresh && payout !== null ? { potentialPayout: payout } : {}),
    });
    closeParlayStakeDrawer();
  };

  const handleDeposit = () => {
    // No address means no wallet to fund — showing the QR anyway would print a
    // placeholder address and lose the user's USDC.
    if (!depositAddress) {
      showToast("Connect a wallet before depositing", { variant: "warning" });
      return;
    }
    setDepositOpen(true);
  };

  if (!parlayStakeDrawerOpen) return null;

  return (
    <>
    <StakeSheetFrame onClose={closeParlayStakeDrawer}>
      <div className="flex flex-col gap-4 pt-[6px]">
        <StakeSheetHeader onClose={closeParlayStakeDrawer} />
        <StakeDivider />

        {/* The legs, as the one leg component everywhere else uses */}
        <div className="flex items-end justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col">
            {legs.map((l, index) => {
              const change = legChanges[String(l.matchId)];
              const suspended = legStatuses[index]?.status === "SUSPENDED";
              return (
                <ParlayLegRow
                  key={l.id}
                  className={suspended ? "opacity-50 grayscale" : ""}
                  index={index}
                  matchLabel={l.matchLabel}
                  selection={l.selection}
                  odds={l.odds}
                  onOpenMatch={() => {
                    closeParlayStakeDrawer();
                    useAppStore.getState().requestMatchDetail(String(l.matchId), "Market");
                  }}
                  divider={index < legs.length - 1}
                  trailing={
                    change ? (
                      <span
                        className={change === "up" ? "text-[#00E676]" : "text-[#EA1955]"}
                        aria-label={change === "up" ? "price went up" : "price went down"}
                      >
                        {change === "up" ? "▲" : "▼"}
                      </span>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        </div>

        <div className="flex h-14 w-full items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[14px]">
          <p className="font-oxanium text-[16px] font-semibold leading-[24px] text-[#F1F9FF]">Combined Odds</p>
          <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">
            {combinedOdds !== null ? `${formatScaledOdds(combinedOdds)}x` : "—"}
          </p>
        </div>

        <StakeDivider />

        <div className="flex flex-col gap-[9px]">
          <StakeAmountField
            amount={amount}
            onAmountChange={setAmount}
            onMax={() => setQuick("max")}
            signedOut={signedOut}
            balanceBaseUnits={balanceBaseUnits}
            insufficientBalance={insufficientBalance}
            balanceLoading={balanceLoading}
            balanceReadFailed={balanceReadFailed}
          />
          <QuickStakes isActive={isQuickActive} onPick={setQuick} />
        </div>


          {/* Engine notices: stake limits, quote errors, odds moves, the payout cap, the kickoff lock */}
          {(belowMinStake || aboveMaxStake || stakeAtOrAboveCap) && (
            <p className="font-oxanium font-semibold text-[12px] text-[#EA1955]">
              {belowMinStake
                ? `Minimum stake is $${config.minStake}.`
                : aboveMaxStake
                  ? `Maximum stake is $${config.maxStake}.`
                  : `Stake must be below the $${payoutCap.toLocaleString("en-US", { maximumFractionDigits: 2 })} payout cap.`}
            </p>
          )}
          {suspendedLeg && (
            <p className="font-oxanium font-semibold text-[12px] text-[#FF9500]">
              {MARKET_SUSPENDED_TEXT}. You can confirm once it reopens.
            </p>
          )}
          {quoteExpired && (
            <p className="font-oxanium text-[12px] text-[#FF9500]">Quote expired – refreshing…</p>
          )}
          {quoteState.status === "error" && !insufficientBalance && !belowMinStake && !aboveMaxStake && !stakeAtOrAboveCap && (
            <div className="flex items-center justify-between gap-3">
              <p className="font-oxanium font-semibold text-[12px] text-[#EA1955]">{quoteState.message}</p>
              {quoteState.code === "ODDS_STALE" && (
                <button
                  type="button"
                  onClick={quoteState.retry}
                  className="shrink-0 rounded-[8px] border border-[#00E676] px-3 py-1.5 font-oxanium text-[12px] font-semibold text-[#00E676]"
                >
                  Try again
                </button>
              )}
            </div>
          )}
          {quoteState.status === "failed" && (
            <p className="font-oxanium text-[12px] text-[#FF9500]">Couldn't get a price. Trying again…</p>
          )}
          {quoteFresh && quote.capped && (
            <div className="rounded-[8px] px-3 py-2.5" style={{ background: "rgba(255,193,7,0.1)", border: "0.5px solid rgba(255,193,7,0.5)" }}>
              <p className="font-oxanium font-semibold text-[12px] text-[#FFC107]">Max payout reached</p>
              <p className="font-oxanium text-[12px] text-[#F1F9FF]">
                This ticket pays at most ${formatBaseUnitsTruncated(usdcFromNumber(quote.maxPayout), USDC_DECIMALS, 2)}.
                A stake above ${formatBaseUnitsTruncated(usdcFromNumber(quote.maxEffectiveStake), USDC_DECIMALS, 2)} can't win more.
              </p>
            </div>
          )}
          {kickoff.kind === "closing" && !bettingClosed && (
            <p className="font-oxanium text-[12px] text-[#FF9500]">
              Betting on {kickoff.leg.matchLabel} closes in {Math.floor(kickoff.secondsLeft / 60)}:
              {String(kickoff.secondsLeft % 60).padStart(2, "0")}.
            </p>
          )}

        <PayoutProfitCard
          payout={hasStake ? payout : null}
          profit={hasStake ? profit : null}
        />
      </div>

      <div className="mx-auto flex w-full max-w-[330px] flex-col gap-3 pb-[6px]">
          {/* Void-leg rule, shown before placing — Kami, 2026-09-25 (risk-engine ADR-006) */}
          <p className="px-1 text-[11px] leading-[16px] text-[#9FBAD4]">
            If a leg's match is cancelled, that leg is removed and the payout is recalculated on the rest.
            {" "}Prices refresh every {config.quoteTtlSeconds}s; if the odds fall by more than {Math.round(config.oddsSlippageTolerance * 100)}% you confirm the new ones first.{" "}
            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              className="relative font-semibold text-[#F1F9FF] underline underline-offset-2 before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']"
            >
              Rules
            </button>
          </p>


          {signedOut ? (
            <SignInToBetButton />
          ) : insufficientBalance ? (
            <button
              onClick={handleDeposit}
              className="h-[54px] w-full rounded-[10px] font-oxanium font-bold text-[16px] flex items-center justify-center gap-2.5 transition"
              style={{
                background: "rgba(0,230,118,0.1)",
                border: "1px solid rgba(0,230,118,0.5)",
                color: "#F1F9FF",
                boxShadow: "0 0 6px rgba(0,230,118,0.8), 0 0 10px rgba(0,230,118,0.6)",
              }}
            >
              <CreditCard className="w-5 h-5" />
              Deposit USDC
            </button>
          ) : bettingClosed ? (
            <button
              disabled
              className="h-[54px] w-full rounded-[10px] font-oxanium text-[16px] flex items-center justify-center"
              style={{ background: "#4f545f", color: "#FF9500" }}
            >
              {hasStartedLeg ? "Some legs have started" : "Betting has closed on a leg"}
            </button>
          ) : !enoughLegs ? (
            <button
              disabled
              className="h-[54px] w-full rounded-[10px] font-oxanium text-[16px] flex items-center justify-center"
              style={{ background: "#4f545f", color: "#FF9500" }}
            >
              {legs.length < legCounts[0]
                ? `Add ${legCounts[0] - legs.length} more leg${legCounts[0] - legs.length === 1 ? "" : "s"} (${describeAllowedParlayLegCounts(legCounts)} legs)`
                : nextLegTarget
                  ? `Add ${nextLegTarget - legs.length} more leg${nextLegTarget - legs.length === 1 ? "" : "s"} for a ${nextLegTarget}-leg parlay`
                  : `Parlays take ${describeAllowedParlayLegCounts(legCounts)} legs`}
            </button>
          ) : bettingPaused ? (
            <button
              disabled
              className="h-[54px] w-full rounded-[10px] font-oxanium text-[16px] flex items-center justify-center"
              style={{ background: "#4f545f", color: "#FF9500" }}
            >
              Betting is paused
            </button>
          ) : (
            <button
              onClick={handleConfirm}
              disabled={!canConfirm}
              className="h-[54px] w-full rounded-[10px] font-oxanium font-bold text-[16px] transition"
              style={{
                background: canConfirm ? "#00E676" : "#4f545f",
                color: canConfirm ? "#071019" : "#0b151f",
                boxShadow: canConfirm ? "0 0 2px rgba(0,230,118,0.6), 0 0 4px rgba(0,230,118,0.4)" : "none",
              }}
            >
              Confirm Parlay
            </button>
          )}
      </div>
    </StakeSheetFrame>
    {pendingQuote && quote && (
      <div role="dialog" aria-label="Odds changed" className="fixed inset-0 z-[70] flex items-end justify-center">
        <div className="absolute inset-0 bg-black/60" />
        <div
          className="relative w-full max-w-[430px] rounded-t-[14px] border-t-2 border-[#FF9500] bg-[#071019] animate-slide-up"
          style={{ boxShadow: "0 -8px 40px rgba(255,149,0,0.12)" }}
        >
          <div className="flex flex-col gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#FF9500]">Odds changed</p>
            <p className="font-oxanium text-[14px] text-[#F1F9FF]">
              The price moved while you were setting your stake: {formatScaledOdds(quote.combinedOddsScaled)}x to{" "}
              <span className="font-bold text-[#FF9500]">{formatScaledOdds(pendingQuote.combinedOddsScaled)}x</span>.
            </p>
            <button
              type="button"
              onClick={quoteState.acceptPending}
              className="h-[44px] w-full rounded-[8px] bg-[#FF9500] font-oxanium text-[14px] font-bold text-[#071019]"
            >
              Accept new odds
            </button>
            <button
              type="button"
              onClick={closeParlayStakeDrawer}
              className="h-[44px] w-full rounded-[8px] bg-[rgba(241,249,255,0.07)] font-oxanium text-[14px] font-bold text-[#F1F9FF]"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    )}
    {depositOpen && depositAddress && (
      <DepositUsdcSheet
        onClose={() => setDepositOpen(false)}
        depositAddress={depositAddress}
        onCopy={() => showToast("Address copied", { variant: "info" })}
      />
    )}
    </>
  );
};

export default ParlayStakeDrawer;
