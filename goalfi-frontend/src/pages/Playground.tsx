import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { WalletHeader } from "@/components/playground/WalletHeader";
import { TestDashboard } from "@/components/playground/TestDashboard";
import { useTelegramWebApp } from "@/hooks/useTelegramWebApp";
import { ArrowLeft } from "lucide-react";
import { TokenIncentiveVestingCard, type VestTrack } from "@/components/goal/TokenIncentiveVestingCard";
import { ClaimEsGoalSheet } from "@/components/sheets/ClaimEsGoalSheet";
import { TokenBalanceCard } from "@/components/goal/TokenBalanceCard";
import { MyLockCard } from "@/components/goal/MyLockCard";
import { EsGoalBalanceCard } from "@/components/goal/EsGoalBalanceCard";
import { GovernanceWeightCard } from "@/components/goal/GovernanceWeightCard";
import { UnpaidDividendsCard } from "@/components/UnpaidDividendsCard";
import { CrisisRescueSubsidyCard } from "@/components/goal/CrisisRescueSubsidyCard";

type IncentivePreviewState = "empty" | "vesting" | "vested";

const incentiveTracks: Record<Exclude<IncentivePreviewState, "empty">, VestTrack> = {
  vesting: {
    id: 1n,
    amount: "30.24",
    closed: false,
    progress: {
      daysVested: 109,
      totalDays: 365,
      percentUnlocked: 29.9,
      percentRemaining: 70.1,
      complete: false,
    },
  },
  vested: {
    id: 2n,
    amount: "1,400.00",
    closed: false,
    progress: {
      daysVested: 365,
      totalDays: 365,
      percentUnlocked: 100,
      percentRemaining: 0,
      complete: true,
    },
  },
};

export default function Playground() {
  // Initializes Telegram Mini App if running inside Telegram
  useTelegramWebApp();
  const [incentiveState, setIncentiveState] = useState<IncentivePreviewState>("vesting");
  const [claimTrack, setClaimTrack] = useState<VestTrack | null>(null);
  const incentiveTrack = incentiveState === "empty" ? null : incentiveTracks[incentiveState];

  return (
    <div className="app-shell mx-auto max-w-[430px] bg-background relative">
      {/* Back link */}
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <Link
          to="/"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3 h-3" />
          Back to App
        </Link>

      </div>

      {/* Wallet header — shows sign-in prompt or address + chain */}
      <WalletHeader />

      {/* Figma 2861:3613 sample values, so each card can be diffed against the frame it
          came from without needing a funded wallet on Base Sepolia. */}
      <section className="flex flex-col gap-[24px] px-4 py-2" aria-label="$Goal card preview">
        <TokenBalanceCard
          freeBalance="500.00"
          lockedBalance="1,500.00"
          vestingBalance="500.00"
          goalUsdPrice={0.2}
          priceChange24hPct={0}
          marketEnabled
          marketDisabledReason=""
          privacyMode={false}
          onBuy={() => undefined}
          onSell={() => undefined}
          onHistory={() => undefined}
        />

        <MyLockCard
          lockedGoal="1500.00"
          lockedUsd="$300.00"
          veGoal="900"
          boost="0.52×"
          multiplierPoints="184.23"
          dailyMultiplierPoints={null}
          expiryLabel="04 AGO, 2028"
          lockTermYears={3}
          ratio="0.80"
          earlyUnlockPenaltyPercent="10%"
          daysUntilExpiry={700}
          expired={false}
          hasLock
          canLock
          lockBlockedReason=""
          busy={false}
          privacyMode={false}
          onLock={() => undefined}
          onManage={() => undefined}
          onEarlyUnlock={() => undefined}
          onRelock={() => undefined}
          onWithdraw={() => undefined}
          onInfo={() => undefined}
        />

        <EsGoalBalanceCard
          balance="15.12"
          usdValue="$3.02"
          busy={false}
          privacyMode={false}
          onSwap={() => undefined}
        />

        <UnpaidDividendsCard
          unpaid="3.00"
          totalPaidOut="45.00"
          period={{
            paidUsd: 18.6,
            entitlementUsd: 22.68,
            paidOutPercent: 82,
            prorated: true,
            periodStartUnix: 1_788_000_000,
            periodEndUnix: 1_788_604_800,
            periodDays: 7,
            annualizedReference: 0.092,
          }}
        />

        <TokenIncentiveVestingCard
          incentive={null}
          goalUsdPrice={0.2}
          instantPenaltyBps={5000}
          busy={false}
          privacyMode={false}
          onClaimNow={() => undefined}
          onVest={() => undefined}
        />

        <CrisisRescueSubsidyCard
          track={{
            id: 9n,
            amount: "300.00",
            totalAmount: "300.00",
            closed: false,
            progress: { daysVested: 0, totalDays: 365, percentUnlocked: 0, percentRemaining: 100, complete: false },
          }}
          goalUsdPrice={0.2}
          privacyMode={false}
        />

        <GovernanceWeightCard votingWeight="0.00" privacyMode={false} />
      </section>

      <section className="px-4 py-2" aria-label="Token incentive state preview">
        <div className="mb-2 flex gap-2">
          {(["empty", "vesting", "vested"] as const).map((state) => (
            <button
              key={state}
              type="button"
              onClick={() => {
                setClaimTrack(null);
                setIncentiveState(state);
              }}
              className={`h-8 flex-1 rounded-[8px] font-oxanium text-[12px] font-semibold capitalize ${
                incentiveState === state
                  ? "bg-[#00E676] text-[#071019]"
                  : "border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] text-[#00E676]"
              }`}
            >
              {state}
            </button>
          ))}
        </div>
        <TokenIncentiveVestingCard
          incentive={incentiveTrack}
          goalUsdPrice={0.205}
          instantPenaltyBps={5000}
          busy={false}
          privacyMode={false}
          onClaimNow={setClaimTrack}
          onVest={() => undefined}
        />
      </section>

      {claimTrack && (
        <ClaimEsGoalSheet
          esAmount={BigInt(claimTrack.amount.replace(/,/g, "").replace(".", "")) * 10n ** BigInt(claimTrack.amount.includes(".") ? 16 : 18)}
          penaltyBps={5000}
          progress={claimTrack.progress}
          busy={false}
          onClose={() => setClaimTrack(null)}
          onConfirm={() => setClaimTrack(null)}
        />
      )}

      {/* Test dashboard — sub-components handle unconnected state internally */}
      <TestDashboard />
    </div>
  );
}
