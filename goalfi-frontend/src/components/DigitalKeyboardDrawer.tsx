import { useState, useEffect, useMemo } from "react";
import { useAppStore } from "@/store/useAppStore";
import { CreditCard, AlertCircle } from "lucide-react";
import { PlusCircleIcon } from "@phosphor-icons/react";
import {
  PayoutProfitCard,
  QuickStakes,
  StakeAmountField,
  StakeDivider,
  StakeSheetFrame,
  StakeSheetHeader,
} from "@/components/StakeSheetParts";
import { isMatchEnded, isActuallyLive } from "@/lib/timeUtils";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { usePollUsdcBalance } from "@/hooks/useVaultReads";
import { SignInToBetButton } from "@/components/SignInToBetButton";
import { useScrollLock } from "@/hooks/useScrollLock";
import { DepositUsdcSheet } from "@/components/sheets/DepositUsdcSheet";
import {
  ODDS_SCALE,
  USDC_DECIMALS,
  formatBaseUnitsTruncated,
  formatScaledOdds,
  parseStakeBaseUnits,
  payoutBaseUnits,
  usdcFromNumber,
} from "@/lib/odds";
import { useRiskPreview, type PreviewLeg } from "@/hooks/useRiskPreview";
import { StakeRiskLine } from "@/components/solana/StakeRiskLine";
import { encodeBetMarket } from "@/lib/betMarketEncoding";
import { resolveBetMarketContext } from "@/lib/betMarketContext";
import { useParlayConfig } from "@/hooks/useParlayConfig";
import { useVaultPaused } from "@/hooks/useVaultPaused";

/** One cent of USDC in base units: the max stake under the payout cap is floored to it. */
const CENT = 10_000n;

/** Typed so each preset narrows to `setQuick`'s parameter instead of widening to `string | number`. */
const QUICK_STAKES: Array<number | "max"> = [10, 50, 100, "max"];

// ── Main Drawer ────────────────────────────────────────────────
const DigitalKeyboardDrawer = () => {
  const {
    drawerOpen, drawerMatch, drawerMatchId, drawerKickoffTime, drawerMarket, drawerOdds,
    closeDrawer, showToast, addToParlayCart, drawerSingleBlocked,
    bettingPaused, openBetFlow, matches,
  } = useAppStore();

  const { address: depositAddress } = useEffectiveUser();
  // The engine serves one stake floor, ceiling and payout cap for every ticket; a single
  // outside them only fails at /sign-bet.
  const { minStake, maxStake, currentMaxPayout } = useParlayConfig();
  // Re-read the vault's pause flag as the sheet opens, so a paused vault blocks Continue here.
  useVaultPaused(drawerOpen);
  // No address is a signed-out visitor: there is no balance to be short of.
  const signedOut = !depositAddress;
  const [amount, setAmount] = useState("50");
  const [depositOpen, setDepositOpen] = useState(false);

  useScrollLock(drawerOpen);
  // A fresh read as the sheet opens, then every few seconds while it stays open: the player who
  // just topped up from another wallet is exactly the one looking at this screen.
  const { data: walletBalance, isError: balanceReadFailed } = usePollUsdcBalance(depositAddress, drawerOpen);

  // Reset when drawer opens
  useEffect(() => {
    if (drawerOpen) {
      setAmount("50");
      setDepositOpen(false);
    }
  }, [drawerOpen]);

  // The stake stays a string all the way to base units: `parseStakeBaseUnits` reads the
  // digits directly, so "0.07" is 70000n exactly rather than a float that has to be
  // rounded back. Stake and odds are both integers from here on, which is what lets the
  // payout below match the contract to the last base unit.
  const stakeBaseUnits = parseStakeBaseUnits(amount);
  const balanceBaseUnits = walletBalance ?? 0n;
  // Truncated, so "Max" can never pre-fill a stake above the actual balance.
  const maxStakeInput = formatBaseUnitsTruncated(balanceBaseUnits, USDC_DECIMALS, 2, { grouping: false });
  const payout = payoutBaseUnits(stakeBaseUnits, drawerOdds);
  const profit = payout - stakeBaseUnits;
  const balanceLoading = !signedOut && walletBalance === undefined;
  const insufficientBalance = !signedOut && !balanceLoading &&
    (balanceBaseUnits === 0n || stakeBaseUnits > balanceBaseUnits);
  const hasStake = stakeBaseUnits > 0n;
  const belowMinStake = hasStake && stakeBaseUnits < usdcFromNumber(minStake);
  const aboveMaxStake = hasStake && maxStake != null && stakeBaseUnits > usdcFromNumber(maxStake);
  // The ticket cap (QA #27): a single whose stake x odds is over it is refused by the engine,
  // so it stops here with the largest stake that fits, floored to the cent.
  const payoutCapBaseUnits = currentMaxPayout > 0 ? usdcFromNumber(currentMaxPayout) : 0n;
  const payoutCapped = hasStake && payoutCapBaseUnits > 0n && payout > payoutCapBaseUnits;
  const maxStakeAtOdds = payoutCapped && drawerOdds > 0
    ? ((payoutCapBaseUnits * ODDS_SCALE) / BigInt(drawerOdds) / CENT) * CENT
    : 0n;
  // An unknown balance cannot clear a stake: Continue waits for it, so an over-balance
  // stake typed before the balance arrives never reaches the confirm screen.
  const canContinue = !signedOut && hasStake && !belowMinStake && !aboveMaxStake && !payoutCapped && !balanceLoading && !insufficientBalance;
  const drawerMatchObj = drawerMatchId
    ? matches.find((m) => m.id === drawerMatchId)
    : null;
  const matchEnded = drawerMatchObj ? isMatchEnded(drawerMatchObj) : false;
  const matchLive = drawerMatchObj ? isActuallyLive(drawerMatchObj) : false;
  const matchStateLabel = matchEnded ? "Match Ended" : matchLive ? "Match in Progress" : null;

  // Live house check on the stake: the same on-chain acceptance maths the confirm screen runs.
  const previewLegs = useMemo<PreviewLeg[]>(() => {
    if (!drawerOpen || !drawerMatchId || !/^\d+$/.test(drawerMatchId.trim())) return [];
    try {
      const enc = encodeBetMarket(drawerMarket, resolveBetMarketContext(drawerMatchId, drawerMatch, matches));
      if (enc.ambiguous) return [];
      return [{ matchId: drawerMatchId.trim(), label: drawerMatch, marketType: enc.marketType, selectionIndex: enc.selectionIndex, homeLine: Number(enc.lineValue) }];
    } catch {
      return [];
    }
  }, [drawerOpen, drawerMatchId, drawerMarket, drawerMatch, matches]);
  const riskPreview = useRiskPreview({ legs: previewLegs, stake: stakeBaseUnits, enabled: drawerOpen && previewLegs.length > 0 });

  const setQuick = (val: number | "max") => {
    setAmount(val === "max" ? maxStakeInput : String(val));
  };

  const isQuickActive = (val: number | "max") => {
    if (!hasStake) return false;
    return stakeBaseUnits === parseStakeBaseUnits(val === "max" ? maxStakeInput : String(val));
  };

  const handleConfirm = () => {
    if (!canContinue) return;
    openBetFlow("single", {
      matchLabel: drawerMatch,
      matchId: drawerMatchId,
      kickoffTime: drawerKickoffTime,
      selection: drawerMarket,
      odds: drawerOdds,
      stake: stakeBaseUnits,
    });
    closeDrawer();
  };

  const handleAddToParlay = () => {
    // `addToParlayCart` already triggers the success toast via the store.
    addToParlayCart({
      id: `pl-${Date.now()}`,
      matchId: drawerMatchId ?? drawerMatch,
      matchLabel: drawerMatch,
      kickoffTime: drawerKickoffTime,
      selection: drawerMarket,
      odds: drawerOdds,
    });
    closeDrawer();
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

  if (!drawerOpen) return null;

  // A handicap line ("Manchester City -0.5") is drawn with the line in bold, the team regular.
  const lineMatch = drawerMarket.match(/^(.*\S)\s+([+-]\d+(?:\.\d+)?)$/);

  return (
    <>
    <StakeSheetFrame onClose={closeDrawer}>
      <div className="flex flex-col gap-4 pt-[6px]">
        <StakeSheetHeader onClose={closeDrawer} />
        <StakeDivider />

        {/* Selected bet */}
        <div className="flex items-end justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <p className="truncate font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">{drawerMatch}</p>
            <p className="truncate font-oxanium text-[20px] leading-[36px] text-[#00E676]">
              {lineMatch ? (
                <>
                  <span className="font-normal">{lineMatch[1]}</span>
                  <span className="font-bold"> {lineMatch[2]}</span>
                </>
              ) : (
                <span className="font-bold">{drawerMarket}</span>
              )}
            </p>
          </div>
          <div className="flex h-[44px] min-w-[72px] shrink-0 items-center justify-center rounded-[8px] border-[0.5px] border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] px-3 py-[6px]">
            <p className="font-oxanium text-[20px] font-bold leading-[36px] text-[#00E676]">{formatScaledOdds(drawerOdds)}</p>
          </div>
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


        {(belowMinStake || aboveMaxStake) && !insufficientBalance && (
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[#EA1955] flex-shrink-0" />
            <span className="font-oxanium font-semibold text-[12px] text-[#EA1955]">
              {belowMinStake ? `Minimum stake is $${minStake}.` : `Maximum stake is $${maxStake}.`}
            </span>
          </div>
        )}
        {payoutCapped && !aboveMaxStake && !insufficientBalance && (
          <div className="rounded-[8px] px-3 py-2.5" style={{ background: "rgba(255,193,7,0.1)", border: "0.5px solid rgba(255,193,7,0.5)" }}>
            <p className="font-oxanium font-semibold text-[12px] text-[#FFC107]">
              Max payout reached. Max stake at these odds is ${formatBaseUnitsTruncated(maxStakeAtOdds, USDC_DECIMALS, 2)}.
            </p>
          </div>
        )}

        <StakeRiskLine state={riskPreview} />

        <PayoutProfitCard payout={hasStake ? payout : null} profit={hasStake ? profit : null} />
      </div>

          {/* Action buttons */}
          <div className="mx-auto flex w-full max-w-[330px] flex-col gap-3 pb-[6px]">
            {drawerSingleBlocked ? (
              <p className="text-center font-oxanium text-[12px] leading-[18px] text-[#FF9500]">
                You already have a bet on this market
              </p>
            ) : signedOut ? (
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
            ) : matchEnded || matchLive ? (
              <button
                disabled
                className="h-[54px] w-full rounded-[10px] font-oxanium text-[16px] flex items-center justify-center"
                style={{ background: "#4f545f", color: matchEnded ? "#EA1955" : "#FF9500" }}
              >
                {matchStateLabel}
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
                disabled={!canContinue}
                className="h-[54px] w-full rounded-[10px] font-oxanium font-bold text-[16px] leading-[24px] transition"
                style={{
                  background: canContinue ? "#00E676" : "#4f545f",
                  color: canContinue ? "#071019" : "#0b151f",
                  boxShadow: canContinue ? "0 0 2px rgba(0,230,118,0.6), 0 0 4px rgba(0,230,118,0.4)" : "none",
                }}
              >
                Continue
              </button>
            )}

            <button
              onClick={handleAddToParlay}
              disabled={!hasStake}
              className="flex h-[54px] w-full items-center justify-center gap-[10px] rounded-[10px] transition"
              style={{
                background: hasStake ? "rgba(0,230,118,0.1)" : "rgba(241,249,255,0.07)",
                border: `1px solid ${hasStake ? "rgba(0,230,118,0.5)" : "rgba(241,249,255,0.07)"}`,
              }}
            >
              <PlusCircleIcon size={24} color={hasStake ? "#00E676" : "rgba(241,249,255,0.2)"} aria-hidden />
              <span className="font-oxanium font-bold text-[16px] leading-[24px]" style={{ color: hasStake ? "#00E676" : "rgba(241,249,255,0.2)" }}>
                Add to Parlay
              </span>
            </button>
          </div>
    </StakeSheetFrame>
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

export default DigitalKeyboardDrawer;
