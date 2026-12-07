import { describeContractError } from "@/lib/contractErrors";
import { useLpWithdrawAuth } from "@/hooks/useLpWithdrawAuth";
import { decimalToUnits } from "@/lib/lpWithdrawAuth";
import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { useAccount, usePublicClient, useWaitForTransactionReceipt } from "wagmi";
import { parseAbi } from "viem";
import { useCurrentUser, useIsSignedIn, useSignOut as useCdpSignOut } from "@coinbase/cdp-hooks";
import { useAppStore } from "@/store/useAppStore";
import { useShallow } from "zustand/react/shallow";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { useUsdcBalance } from "@/hooks/useVaultReads";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchProfileBets, profileBetsQueryKey } from "@/lib/profileBetsQuery";
import { useRefreshStakingReads } from "@/hooks/useStakingReads";
import { ChevronRight, ChevronLeft, ChevronDown, Bell, HelpCircle, LogOut, Zap, Wallet, Star, Trash2, Search, Settings, Gavel, Target, UserPlus, Trophy, Lock, ListPlus, Key, Crosshair, Users, ListChecks, Plus, Check, Clock, AlertCircle, Info } from "lucide-react";
// The redesign's header, filter row and bet cards are drawn with Phosphor glyphs, which
// is the icon set the Figma library itself is built on.
import {
  CaretRight,
  Copy as CopyIcon,
  LegoSmiley,
  ListBullets,
  UserCircleGear,
} from "@phosphor-icons/react";
import {
  getProfileOverview,
  getProfileBets as getLegacyProfileBets,
  getProfileQuests,
  getFavorites,
  deleteFavoriteTeam,
  deleteFavoriteMatch,
  deleteFavoriteLeague,
  type ProfileOverviewResponse,
  type ProfileBetsResponse,
  type ProfileSingleBet,
  type ProfileParlayBet,
  type ProfileQuest,
} from "@/lib/api";
import {
  getProfileWallet,
  cancelDelayedWithdrawLP,
  type RiskEngineProfileWalletResponse,
  type RecentWithdrawalEntry,
} from "@/services/riskEngine";
import { formatReserveRatio, reserveRatioPercent } from "@/lib/vaultHealth";
import { BetCard } from "@/components/BetCard";
import { BetFilterSelect } from "@/components/BetFilterSelect";
import { MatchPickerDrawer, uniquePickableMatches, type PickableMatch } from "@/components/MatchPickerDrawer";
import { useCurrentNav } from "@/hooks/useCurrentNav";
import { floorToCents, formatNav, pickLpNav } from "@/lib/lpNav";
import { usePnlHistory } from "@/hooks/usePnlHistory";
import { parseChange24h } from "@/lib/totalAssetsChange";
import { DEFAULT_PNL_WINDOW, type PnlWindow } from "@/lib/pnlHistory";
import BetHistoryScreen, { type BetHistoryEntry } from "@/components/BetHistoryScreen";
import { buildBetHistoryEntries } from "@/lib/betHistory";
import { parlayDetailLegs } from "@/lib/parlayLegDetails";
import { parlayDisplayPayout } from "@/lib/parlaySettlement";
import WalletHistoryScreen from "@/components/WalletHistoryScreen";
import { activityTypes, type ActivityCategory } from "@/lib/activityFilter";
import { useWalletHistory } from "@/hooks/useWalletHistory";
import { useWeb3Auth } from "@/hooks/useWeb3Auth";
import EmailOtpAuth from "@/components/auth/EmailOtpAuth";
import { useSmartWrite } from "@/hooks/useSmartWrite";
import { GOAL_DECIMALS, USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS } from "@/config/constants";
import GoalSection from "@/components/goal/GoalSection";
import { MOCK_USDC_ABI } from "@/config/vault";
import ErrorBoundary from "@/components/ErrorBoundary";
import { DepositUsdcSheet } from "@/components/sheets/DepositUsdcSheet";
import { WithdrawUsdcSheet } from "@/components/sheets/WithdrawUsdcSheet";
import { AddLiquiditySheet } from "@/components/sheets/AddLiquiditySheet";
import { WithdrawLiquiditySheet } from "@/components/sheets/WithdrawLiquiditySheet";
import { QuestRewardsSheet } from "@/components/sheets/QuestRewardsSheet";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import { WithdrawalQueueCard } from "@/components/WithdrawalQueueCard";
import { NavStepChart } from "@/components/NavStepChart";
import { CapitalTile } from "@/components/CapitalTile";
import { PlatformAprTile } from "@/components/PlatformAprTile";
import { LpYieldTiles } from "@/components/dashboard/LpYieldTiles";
import { WindowSelector } from "@/components/WindowSelector";
import { usePlatformApr } from "@/hooks/usePlatformApr";
import { useNavCurve } from "@/hooks/useNavCurve";
import { useYourApr } from "@/hooks/useYourApr";
import { useVaultCapital, useVaultLiveRefresh } from "@/hooks/useVaultCapital";
import { tier1AwaitingBatch } from "@/lib/tierPosition";
import {
  DEFAULT_APR_WINDOW,
  DEFAULT_NAV_WINDOW,
  NAV_WINDOWS,
  aprBasisLabel,
  formatRatePct,
  isNavWindowDisabled,
  resolveAprWindow,
  windowLabel,
  type AprWindow,
  type NavWindow,
} from "@/lib/aprWindows";
import { walletAddressMatches } from "@/lib/walletAddress";
import { BOOST_PRORATA_NOTE } from "@/lib/boostMultiplier";
import { effectiveChainError, isEndpointUnavailable } from "@/lib/apiHttpError";
import { formatUnits } from "viem";
import { useGoalBalance, useVeGoalPosition } from "@/hooks/useVeGoal";
import { useBoostedYield } from "@/hooks/useBoostedYield";
import { GoalBoostBanner } from "@/components/dashboard/GoalBoostBanner";
import { useEsGoalBalance, useVestPositions } from "@/hooks/useEsGoal";
import { useGoalPrice } from "@/hooks/useGoalPrice";
import {
  useDividendLedger,
  useEntryNav,
  useEsGoalPosition,
  useInstantExitFee,
  useLine3Status,
  useRiskExposure,
} from "@/hooks/useDashboardRequirements";
import { DashboardSummaryCard, type AssetTile } from "@/components/dashboard/DashboardSummaryCard";
import { TodayPnlRow } from "@/components/dashboard/TodayPnlRow";
import { RiskExposureCard } from "@/components/dashboard/RiskExposureCard";
import { ReserveHealthTile } from "@/components/dashboard/ReserveHealthTile";
import { changeOverSpan, formatChangePct } from "@/lib/seriesChange";
import { DividendRecordsCard } from "@/components/dashboard/DividendRecordsCard";
import { ProfitLossChart } from "@/components/dashboard/ProfitLossChart";

import { TimezoneSelect, type TimezoneOption } from "@/components/TimezoneSelect";

/** Segmented tabs across the Profile screen. */
/**
 * The sub-tab strip. Account is deliberately absent: it is a screen of its own
 * (Figma 592:1201) reached from the header button, with a Back control and
 * neither the identity header nor this strip — not a fourth tab.
 */
type ProfileTab = "Wallet" | "$Goal" | "Bets";

/**
 * The calculation-basis copy behind the two APR info icons (APR spec §3.4, §4.6). Both state
 * the window and the annualization method, because the same pool produces very different
 * figures across windows and an unlabelled percentage is not auditable by the reader.
 */
const PLATFORM_APR_BASIS_NOTE =
  // Token doc §12.1 requires three things "at least": the method, the volatility disclosure
  // and the 2.5x ceiling (BOOST_PRORATA_NOTE). Kept to one short sentence each — the designer's
  // note (Frame 18) is that these tooltips had grown far past what anyone reads in one tap.
  "The whole pool's return: (NAV at window end ÷ NAV at window start − 1) × 365 ÷ window days. " +
  "A past rate, not a forecast — NAV follows real match results, unsmoothed, so growth is " +
  "not guaranteed. " +
  BOOST_PRORATA_NOTE;

const YOUR_APR_BASIS_NOTE =
  "Your own return, not the pool's: share-price growth on your gUSDC plus any lock dividends " +
  "paid to your wallet, annualized over your holding period.";

const APR_DIVERGENCE_NOTE =
  "Your deposit timing and size are your own, so your APR differs from the pool average. " +
  "That's expected, not an error.";

/**
 * The (i) on the Vault Health Dashboard header (Figma 2769:5280): it answers which of the six
 * figures is which, since two are routinely confused (LP Setup V1.7 §V / V2.5 Correction 1).
 */
const VAULT_HEALTH_BASIS_NOTE =
  "Global TVL includes player chips and is display only. Active TVL excludes them and is what " +
  "the reserve cap is measured against. Reserve health is Retained Reserve ÷ Active TVL.";

/**
 * The NAV selector's pill labels. Figma 2748:5119 draws a 36px chip, and "Real-time" does not
 * fit one — "LIVE" is the design's own word for that window, and it is the shorter claim too.
 */
const navPillLabel = (window: string): string =>
  window === "realtime" ? "LIVE" : window.toUpperCase();

const TIMEZONES: TimezoneOption[] = [
  { value: "auto", label: "Auto (Local Time)", description: "Detected automatically" },
  { value: "UTC", label: "UTC", description: "Coordinated Universal Time" },
  { value: "Europe/Paris", label: "GMT+1", description: "Central European Time" },
  { value: "Africa/Cairo", label: "GMT+2", description: "Eastern European / Cairo" },
  { value: "Europe/Moscow", label: "GMT+3", description: "Moscow / Riyadh" },
  { value: "Asia/Kolkata", label: "GMT+5:30", description: "India Standard Time" },
  { value: "Asia/Bangkok", label: "GMT+7", description: "Indochina / Bangkok" },
  { value: "Asia/Singapore", label: "GMT+8", description: "China / Singapore / HK" },
  { value: "Asia/Tokyo", label: "GMT+9", description: "Japan / Korea Standard Time" },
  { value: "Australia/Sydney", label: "GMT+10", description: "AEST / Sydney" },
  { value: "Pacific/Auckland", label: "GMT+12", description: "New Zealand Standard Time" },
  { value: "America/New_York", label: "GMT-5", description: "Eastern Standard Time" },
  { value: "America/Chicago", label: "GMT-6", description: "Central Standard Time" },
  { value: "America/Los_Angeles", label: "GMT-8", description: "Pacific Standard Time" },
];

function safeParse(value?: string | number | null): number {
  const n = typeof value === "number" ? value : parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
}

function shortenAddress(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** An Account section whose heading collapses and expands its body. Open by default. */
const CollapsibleSection = ({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(true);
  const bodyId = `account-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex h-8 w-full items-center justify-between text-left"
      >
        <span className="flex items-center gap-3">
          <span className="flex size-8 items-center justify-center rounded bg-[rgba(0,207,255,0.10)]">
            {icon}
          </span>
          <h3 className="font-oxanium text-[16px] font-semibold leading-6 text-[#F1F9FF]">
            {title}
          </h3>
        </span>
        <ChevronDown
          className={`size-3.5 text-[#00E676] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <div id={bodyId} className="space-y-4">{children}</div>}
    </section>
  );
};

const FollowRow = ({
  label,
  onRemove,
  onOpen,
}: {
  label: string;
  onRemove: () => void;
  onOpen: () => void;
}) => (
  <div className="flex items-center justify-between rounded-lg border-[0.502px] border-[rgba(241,249,255,0.07)] bg-[rgba(241,249,255,0.07)] px-3 py-[6px]">
    <p className="min-w-0 flex-1 truncate font-oxanium text-[16px] font-semibold leading-6 text-[#F1F9FF]">
      {label}
    </p>
    <div className="ml-4 flex items-center gap-4">
      <button
        onClick={onRemove}
        className="relative before:absolute before:-inset-[9px] before:content-[''] flex size-[26px] items-center justify-center rounded-[4px] border-[0.502px] border-[#EA1955] bg-[rgba(234,25,85,0.10)] transition hover:bg-[rgba(234,25,85,0.18)]"
      >
        <Trash2 className="size-[13px] text-[#EA1955]" />
      </button>
      <button
        onClick={onOpen}
        className="relative before:absolute before:-inset-[5px] before:content-[''] flex size-[34px] items-center justify-center rounded-lg border-[0.502px] border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.07)] transition hover:bg-white/10"
      >
        <ChevronRight className="size-5 text-[#9FBAD4]" />
      </button>
    </div>
  </div>
);

const FollowGroup = ({
  title,
  items,
  onRemove,
  onOpen,
}: {
  title: string;
  items: { id: string; label: string }[];
  onRemove: (id: string, label: string) => void;
  onOpen: (id: string) => void;
}) => {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="px-2 font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
        {title}
      </p>
      {items.map((item) => (
        <FollowRow
          key={item.id}
          label={item.label}
          onRemove={() => onRemove(item.id, item.label)}
          onOpen={() => onOpen(item.id)}
        />
      ))}
    </div>
  );
};

const SettingRow = ({
  icon,
  label,
  onClick,
  right,
}: {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  right?: ReactNode;
}) => (
  <button
    onClick={onClick}
    className="flex h-14 w-full items-center justify-between rounded-lg bg-[rgba(0,207,255,0.10)] px-3 py-1.5 text-left transition hover:bg-[rgba(0,207,255,0.14)]"
  >
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-[rgba(255,255,255,0.07)] text-[#F1F9FF]">
        {icon}
      </div>
      <span className="truncate font-oxanium text-[16px] font-semibold leading-6 text-[#C0CCDF]">
        {label}
      </span>
    </div>
    {right ?? (
      <div className="flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-transparent transition hover:bg-white/5">
        <ChevronRight className="size-5 text-[#9FBAD4]" />
      </div>
    )}
  </button>
);

const RecentInfoIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" className="size-4">
    <path
      d="M8.875 11C8.875 11.0995 8.83549 11.1948 8.76517 11.2652C8.69484 11.3355 8.59946 11.375 8.5 11.375C8.26794 11.375 8.04538 11.2828 7.88128 11.1187C7.71719 10.9546 7.625 10.7321 7.625 10.5V8C7.625 7.96685 7.61183 7.93505 7.58839 7.91161C7.56495 7.88817 7.53315 7.875 7.5 7.875C7.40054 7.875 7.30516 7.83549 7.23484 7.76516C7.16451 7.69484 7.125 7.59946 7.125 7.5C7.125 7.40054 7.16451 7.30516 7.23484 7.23484C7.30516 7.16451 7.40054 7.125 7.5 7.125C7.73206 7.125 7.95462 7.21719 8.11872 7.38128C8.28281 7.54538 8.375 7.76794 8.375 8V10.5C8.375 10.5332 8.38817 10.5649 8.41161 10.5884C8.43505 10.6118 8.46685 10.625 8.5 10.625C8.59946 10.625 8.69484 10.6645 8.76517 10.7348C8.83549 10.8052 8.875 10.9005 8.875 11ZM7.75 5.875C7.87361 5.875 7.99445 5.83834 8.09723 5.76967C8.20001 5.70099 8.28012 5.60338 8.32743 5.48918C8.37473 5.37497 8.38711 5.24931 8.36299 5.12807C8.33887 5.00683 8.27935 4.89547 8.19194 4.80806C8.10453 4.72065 7.99317 4.66112 7.87193 4.63701C7.75069 4.61289 7.62503 4.62527 7.51082 4.67258C7.39662 4.71988 7.29901 4.79999 7.23033 4.90277C7.16166 5.00555 7.125 5.12639 7.125 5.25C7.125 5.41576 7.19085 5.57473 7.30806 5.69194C7.42527 5.80915 7.58424 5.875 7.75 5.875ZM14.375 8C14.375 9.26086 14.0011 10.4934 13.3006 11.5418C12.6001 12.5901 11.6045 13.4072 10.4396 13.8897C9.27473 14.3722 7.99293 14.4985 6.7563 14.2525C5.51967 14.0065 4.38375 13.3994 3.49219 12.5078C2.60063 11.6162 1.99347 10.4803 1.74749 9.2437C1.50151 8.00707 1.62776 6.72527 2.11027 5.56039C2.59278 4.39551 3.40988 3.39988 4.45824 2.69938C5.5066 1.99889 6.73914 1.625 8 1.625C9.69015 1.62698 11.3105 2.29927 12.5056 3.49439C13.7007 4.6895 14.373 6.30985 14.375 8ZM13.625 8C13.625 6.88748 13.2951 5.79994 12.677 4.87492C12.0589 3.94989 11.1804 3.22892 10.1526 2.80318C9.12476 2.37743 7.99376 2.26604 6.90262 2.48308C5.81147 2.70012 4.80919 3.23585 4.02252 4.02252C3.23585 4.80919 2.70012 5.81147 2.48308 6.90262C2.26604 7.99376 2.37743 9.12476 2.80318 10.1526C3.22892 11.1804 3.94989 12.0589 4.87492 12.677C5.79994 13.2951 6.88748 13.625 8 13.625C9.49134 13.6233 10.9211 13.0302 11.9756 11.9756C13.0302 10.9211 13.6233 9.49134 13.625 8Z"
      fill="#00E676"
    />
  </svg>
);

const RecentWithdrawalsDivider = () => (
  <div className="flex h-[25px] w-full items-center gap-2 pl-3">
    <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
      RECENT
    </p>
    <div className="h-px min-w-px flex-1 bg-[rgba(241,249,255,0.2)]" />
    <button
      type="button"
      aria-label="Search recent withdrawals"
      className="relative before:absolute before:-inset-2 before:content-[''] flex size-7 shrink-0 items-center justify-center rounded-full bg-[rgba(241,249,255,0.07)] text-[#9FBAD4] transition hover:bg-[rgba(241,249,255,0.12)]"
    >
      <Search className="size-3.5" />
    </button>
  </div>
);

const RecentWithdrawalRow = ({
  withdrawal,
  amount,
  onInfo,
}: {
  withdrawal: RecentWithdrawalEntry;
  amount: string;
  onInfo?: () => void;
}) => {
  const statusDisplay = {
    COMPLETED: {
      title: "Withdrawal Complete",
      message: (
        <>
          Funds successfully
          <br />
          deposited in your wallet.
        </>
      ),
      titleClass: "text-[#00E676]",
      amountClass: "text-[#D4FF00]",
    },
    CANCELLED: {
      title: "Withdrawal Cancelled",
      message: (
        <>
          Withdrawal cancelled,
          <br />
          funds are available.
        </>
      ),
      titleClass: "text-[#9FBAD4]",
      amountClass: "text-[#9FBAD4]",
    },
    FAILED: {
      title: "Withdrawal Failed",
      message: (
        <>
          Something went wrong,
          <br />
          Please try again.
        </>
      ),
      titleClass: "text-[#EA1955]",
      amountClass: "text-[#9FBAD4]",
    },
  } satisfies Record<RecentWithdrawalEntry["status"], { title: string; message: JSX.Element; titleClass: string; amountClass: string }>;
  const display = statusDisplay[withdrawal.status];

  return (
    <div className="flex w-full flex-col items-center justify-center rounded-[8px] bg-[rgba(241,249,255,0.07)] px-3 py-1.5">
      <div className="flex w-full flex-col gap-1">
        <div className="flex w-full items-start justify-between">
          <p className={`font-oxanium text-[14px] font-semibold leading-[22px] ${display.titleClass}`}>
            {display.title}
          </p>
          <button
            type="button"
            onClick={onInfo}
            aria-label="Withdrawal details"
            className="mt-0.5 transition-opacity hover:opacity-70"
          >
            <RecentInfoIcon />
          </button>
        </div>
        <div className="flex w-full items-end justify-between px-0.5">
          <p className="max-w-[167px] font-oxanium text-[10px] font-normal leading-[12px] tracking-[0.2px] text-[#F1F9FF]">
            {display.message}
          </p>
          <div className={`flex items-center justify-center gap-1.5 whitespace-nowrap ${display.amountClass}`}>
            <p className="font-oxanium text-[16px] font-semibold leading-6">
              {amount}
            </p>
            <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px]">
              gUSDC
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Main Profile Component ───────────────────────────────────────────────────

// Same error + retry treatment as the Feed tab, so a failed request reads the
// same everywhere instead of degrading into a silent "—" or stale placeholder.
const BET_FILTERS = ["All", "Singles", "Parlays"] as const;
type BetFilter = (typeof BET_FILTERS)[number];

/** How many bets each section shows before the rest live in Bet History. */
const BETS_PER_SECTION = 3;

/**
 * Section rule with an inline caption — Figma 2711:4128 (active, green rules and a
 * leading count) and 2711:4135 (finished, muted rules and no count).
 */
const BetSectionHeading = ({
  label,
  count,
  tone,
}: {
  label: string;
  count?: number;
  tone: "active" | "finished";
}) => {
  const rule = tone === "active" ? "bg-[#00E676]" : "bg-[#9FBAD4]";
  return (
    <div className="flex items-center justify-center gap-4">
      <div className={`h-px flex-1 rounded-[2px] ${rule}`} />
      <div className="flex items-center gap-2">
        {count !== undefined && (
          <span className="font-oxanium text-[12px] font-bold uppercase leading-[16.5px] tracking-[1.1px] text-[#00E676]">
            {count}
          </span>
        )}
        <span className="whitespace-nowrap font-oxanium text-[12px] font-bold uppercase leading-[16.5px] tracking-[1.1px] text-[#F1F9FF]">
          {label}
        </span>
      </div>
      <div className={`h-px flex-1 rounded-[2px] ${rule}`} />
    </div>
  );
};

const DataErrorRetry = ({ label, onRetry }: { label: string; onRetry: () => void }) => (
  <div className="flex flex-col items-center gap-3 py-10 text-center">
    <p className="font-oxanium text-[12px] text-[#9FBAD4]">{label}</p>
    <button
      type="button"
      onClick={onRetry}
      className="relative before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-[''] rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green"
    >
      Try again
    </button>
  </div>
);

const Profile = () => {
  const {
    showToast,
    usdcBalance, openBetsValue, openModal, setRootActiveTab,
    isAuthenticated, authUser, favoritedMatchIds, favoritedTeamIds, favoritedLeagueIds, favoriteNames,
    hydrateFavorites, removeFavoriteMatch, removeFavoriteTeam, removeFavoriteLeague, matches,
    preferredTimezone, setPreferredTimezone, openBetDetails,
    requestedProfileTab, clearRequestedProfileTab,
  } = useAppStore(
    useShallow((s) => ({
      showToast: s.showToast,
      usdcBalance: s.usdcBalance,
      openBetsValue: s.openBetsValue,
      openModal: s.openModal,
      setRootActiveTab: s.setActiveTab,
      requestedProfileTab: s.requestedProfileTab,
      clearRequestedProfileTab: s.clearRequestedProfileTab,
      isAuthenticated: s.isAuthenticated,
      authUser: s.authUser,
      favoritedMatchIds: s.favoritedMatchIds,
      favoritedTeamIds: s.favoritedTeamIds,
      favoritedLeagueIds: s.favoritedLeagueIds,
      favoriteNames: s.favoriteNames,
      hydrateFavorites: s.hydrateFavorites,
      removeFavoriteMatch: s.removeFavoriteMatch,
      removeFavoriteTeam: s.removeFavoriteTeam,
      removeFavoriteLeague: s.removeFavoriteLeague,
      matches: s.matches,
      preferredTimezone: s.preferredTimezone,
      setPreferredTimezone: s.setPreferredTimezone,
      openBetDetails: s.openBetDetails,
    })),
  );

  const { address } = useEffectiveUser();
  const publicClient = usePublicClient();
  // Same wagmi query usePortfolioSocket syncs into the store; refetching it here is what lets
  // the stake sheet see a fresh deposit/mint now instead of on the next 15s poll.
  const { refetch: refetchUsdcBalance } = useUsdcBalance(address);
  const signWithdrawal = useLpWithdrawAuth();
  const { isConnected, isReconnecting } = useAccount();
  // B7's windowed settled-bet series. "All" matches what the card showed before the windows worked.
  const [pnlWindow, setPnlWindow] = useState<PnlWindow>(DEFAULT_PNL_WINDOW);
  const pnlHistory = usePnlHistory(address, pnlWindow);
  const { isSignedIn: isCdpSignedIn } = useIsSignedIn();
  const { currentUser: cdpUser } = useCurrentUser();
  const { signOut: signOutCdp } = useCdpSignOut();
  const { signOut } = useWeb3Auth({ runEffects: false });

  // `null` is "no tab chosen yet", which is what a signed-out visitor has: the
  // strip renders with nothing highlighted and no panel below it, and tapping
  // any entry goes through the sign-in gate.
  const [activeTab, setActiveTab] = useState<ProfileTab | null>(null);
  const [authTargetTab, setAuthTargetTab] = useState<ProfileTab | null>(null);
  // The Account screen, which replaces this page entirely while it is open.
  const [showAccount, setShowAccount] = useState(true);
  // A signed-in user lands on Wallet; only a signed-out one starts on Account
  // (Figma 2200:4932). Sign-in resolves after mount, so the landing tab is
  // promoted when it does — and never over a tab the user picked themselves.
  const hasPickedTabRef = useRef(false);
  const [betFilter, setBetFilter] = useState<BetFilter>("All");
  const [showBetHistory, setShowBetHistory] = useState(false);
  const [showWalletHistory, setShowWalletHistory] = useState(false);
  // Global Activity's filter (Figma 3060:2861). Empty is "All".
  const [activityCategories, setActivityCategories] = useState<ActivityCategory[]>([]);
  const [addLiquidityOpen, setAddLiquidityOpen] = useState(false);
  const [withdrawLiquidityOpen, setWithdrawLiquidityOpen] = useState(false);
  const [depositUsdcOpen, setDepositUsdcOpen] = useState(false);
  const [withdrawUsdcOpen, setWithdrawUsdcOpen] = useState(false);
  const [questRewardsOpen, setQuestRewardsOpen] = useState(false);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [addressCopied, setAddressCopied] = useState(false);

  const viewSingleBetDetails = (bet: ProfileSingleBet) => {
    openBetDetails("single", {
      ticketId: bet.ticketId,
      matchLabel: bet.match,
      matchId: bet.matchId,
      selection: bet.selection,
      odds: bet.odds,
      stake: bet.stake,
      potentialPayout: bet.potentialPayout,
      status: bet.status,
    });
  };

  const [pickerMatches, setPickerMatches] = useState<PickableMatch[] | null>(null);
  const requestMatchDetail = useAppStore((s) => s.requestMatchDetail);
  const openTicketMatch = (matchId: string) => {
    setPickerMatches(null);
    requestMatchDetail(matchId, "Market");
  };
  const openParlayMatches = (bet: ProfileParlayBet) => {
    const options = uniquePickableMatches(parlayDetailLegs(bet, matches));
    if (options.length === 1) openTicketMatch(options[0].matchId);
    else if (options.length > 1) setPickerMatches(options);
  };

  const viewParlayBetDetails = (bet: ProfileParlayBet) => {
    openBetDetails("parlay", {
      ticketId: bet.ticketId,
      odds: bet.odds,
      stake: bet.stake,
      potentialPayout: parlayDisplayPayout(bet),
      status: bet.status,
      legs: parlayDetailLegs(bet, matches),
    });
  };

  const viewBetHistoryEntry = (entry: BetHistoryEntry) => {
    openBetDetails(entry.isParlay ? "parlay" : "single", {
      ticketId: entry.id,
      matchLabel: entry.match,
      matchId: entry.matchId,
      selection: entry.selection,
      odds: entry.odds,
      stake: entry.stake,
      potentialPayout: entry.payout,
      status: entry.outcome,
      legs: entry.legs,
    });
  };

  const displayValue = (value: number | null, prefix = "$", suffix = "") => {
    if (privacyMode) return `${prefix}••••••••${suffix}`;
    // `null` means the vault API did not answer. Never substitute a plausible-looking
    // number for a real balance — an invented "$2,400,000 TVL" reads as fact.
    if (value === null) return "—";
    return `${prefix}${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${suffix}`;
  };

  const [profile, setProfile] = useState<ProfileOverviewResponse | null>(null);
  const [bets, setBets] = useState<ProfileBetsResponse | null>(null);
  const queryClient = useQueryClient();
  // The mount effect below loads bets once. This keeps them live: the same query the bet flow's
  // "wait until indexed" poll writes to, so a new bet (or a settlement) shows without a reload.
  const { data: liveBets } = useQuery({
    queryKey: profileBetsQueryKey(address),
    enabled: !!address,
    queryFn: () => fetchProfileBets(address as `0x${string}`),
    staleTime: 10_000,
    refetchInterval: 30_000,
    retry: false,
  });
  useEffect(() => {
    if (liveBets) setBets(liveBets);
  }, [liveBets]);
  const betHistoryEntries = useMemo(() => buildBetHistoryEntries(bets), [bets]);

  /**
   * One list per section rather than the old Single/Parlay accordions (Figma 2676:2514).
   * Singles lead, parlays follow — the payload carries no timestamp to sort on, so the
   * order is the engine's, kept stable. Each section shows at most three; anything
   * beyond that is reachable through Bet History rather than silently dropped.
   */
  const buildSection = (
    group: { singles: ProfileSingleBet[]; parlays: ProfileParlayBet[] } | undefined,
  ) => {
    const singles = betFilter === "Parlays" ? [] : group?.singles ?? [];
    const parlays = betFilter === "Singles" ? [] : group?.parlays ?? [];
    const total = singles.length + parlays.length;

    const cards = [
      ...singles.map((bet) => (
        <BetCard
          key={`single-${bet.ticketId}`}
          type="single"
          match={bet.match}
          selection={bet.selection}
          odds={bet.odds}
          stake={bet.stake}
          potentialPayout={bet.potentialPayout}
          status={bet.status}
          onViewDetails={() => viewSingleBetDetails(bet)}
          onOpenMatch={bet.matchId ? () => openTicketMatch(bet.matchId!) : undefined}
        />
      )),
      ...parlays.map((bet) => (
        <BetCard
          key={`parlay-${bet.ticketId}`}
          type="parlay"
          match={bet.match}
          legs={bet.legs}
          legsWon={bet.legsWon}
          legDetails={bet.legDetails}
          odds={bet.odds}
          stake={bet.stake}
          potentialPayout={parlayDisplayPayout(bet)}
          status={bet.status}
          nft
          onViewDetails={() => viewParlayBetDetails(bet)}
          onOpenMatch={bet.matchIds.length > 0 ? () => openParlayMatches(bet) : undefined}
        />
      )),
    ].slice(0, BETS_PER_SECTION);

    return { cards, total, hidden: Math.max(0, total - cards.length) };
  };

  const activeBetsShown = buildSection(bets?.active);
  const finishedBetsShown = buildSection(bets?.finished);
  const [quests, setQuests] = useState<ProfileQuest[]>([]);
  const [walletProfile, setWalletProfile] = useState<RiskEngineProfileWalletResponse | null>(null);
  // Per-group request failures. These used to be swallowed by console.warn, so a
  // dead endpoint rendered as an empty list ("you have no bets") or as stale
  // placeholder cards — indistinguishable from the real thing.
  const [dataErrors, setDataErrors] = useState({ quests: false, bets: false, follows: false });
  const [retryNonce, setRetryNonce] = useState(0);
  /**
   * Flag a section as failed — unless the endpoint simply is not on this backend.
   *
   * A 404 is not a loading failure, it is an unbuilt route, and this backend returns one
   * for `/profile/quests`, `/profile/follows`, `/profile/bets` and `/buzz/topics`. Marking
   * those as errors put "Unable to load your quests." above a Try again button that could
   * never succeed. Treating them as absent instead lets each section render what it was
   * already written to render with no data: the Career Growth Center falls back to its
   * Phase-2 teaser cards, and the rest show their empty states.
   *
   * A 500 or a dropped connection still sets the flag — those are real and retryable.
   */
  const noteDataError = useCallback(
    (key: "quests" | "bets" | "follows", label: string, error: unknown) => {
      if (isEndpointUnavailable(error)) {
        console.info(`[Profile] ${label} endpoint not available on this backend; using local state.`);
        return;
      }
      console.warn(`[Profile] ${label} API data issue:`, error);
      setDataErrors((prev) => ({ ...prev, [key]: true }));
    },
    [],
  );

  const retryProfileData = useCallback(() => {
    setDataErrors({ quests: false, bets: false, follows: false });
    setRetryNonce((nonce) => nonce + 1);
  }, []);
  // Real transaction timeline (risk-engine /profile/transactions). Only fetched while the
  // Wallet History screen is open.
  const walletHistory = useWalletHistory(
    address,
    showWalletHistory,
    activityTypes(activityCategories),
  );

  /**
   * APR spec §3.2: the NAV chart's window and the Platform APR's window are two INDEPENDENT
   * controls, held as two pieces of state on purpose. Switching the chart to Real-time must
   * not make the APR figure vanish or annualize a few seconds of movement.
   */
  const [navWindow, setNavWindow] = useState<NavWindow>(DEFAULT_NAV_WINDOW);
  const [aprWindow, setAprWindow] = useState<AprWindow>(DEFAULT_APR_WINDOW);
  const platformApr = usePlatformApr();
  // Platform APR for the selected window, resolved through the same fallback the tile uses
  // so the empty-state headline and the dashboard tile can never disagree.
  const platformAprRate =
    platformApr.data?.windows?.[resolveAprWindow(aprWindow, platformApr.data?.windows)] ?? null;
  const navCurve = useNavCurve(navWindow);
  /**
   * The LP position's "% today" (dashboard v9, "My LP position · -0.4% today").
   *
   * An LP's position value is shares × NAV, and the share count only moves when they deposit
   * or withdraw — so a day's move in the position is a day's move in NAV. This reads the 7D
   * curve rather than the chart's own window, because the chart's window is the user's to
   * change and Real-time carries no day of history.
   *
   * `changeOverSpan` returns null unless the curve genuinely reaches back 24h. On a quiet
   * testnet it usually does not (NAV points are settlement events, not daily samples), and a
   * blank is the correct output there — annualizing or day-labelling a 12-hour span would be
   * inventing the number this whole card exists to report honestly.
   */
  const navCurveDaily = useNavCurve("7D");
  const lpChange24hPct = changeOverSpan(
    navCurveDaily.points.map((point) => ({ value: point.nav, atUnix: point.atUnix })),
  );
  const lpChangeLabel = formatChangePct(lpChange24hPct);
  const yourApr = useYourApr(address);
  // V1.7 §V's capital layers. Global — no wallet needed, so a signed-out visitor sees them too.
  const vaultCapital = useVaultCapital();
  const tokenBalanceRead = useGoalBalance(address);
  const tokenLockRead = useVeGoalPosition(address);
  const looseEsGoalRead = useEsGoalBalance(address);
  const tokenVestRead = useVestPositions(address);
  const tokenPriceRead = useGoalPrice();
  const riskExposure = useRiskExposure(address);
  // §XII's Real Yield track is the NAV curve AND the dividend records; the curve is silent
  // about Line ② because dividends pay to the wallet, never into the share price.
  const dividendLedger = useDividendLedger(address);
  // Line ②'s live multiplier — the "Current Boost" the $GOAL row states once the wallet
  // actually holds some. Blanks to an em dash with its own reason when unpriced.
  const boostedYield = useBoostedYield(address);
  const instantExitFee = useInstantExitFee();
  const entryNav = useEntryNav(address);
  /**
   * The mint price comes from the vault, not from `/vault/entry-nav.currentNav` — that field is
   * `totalAssets / totalSupply`, which this vault does not price shares by (RE-9). See
   * `useCurrentNav`.
   */
  const currentNav = useCurrentNav();
  const refreshPlatformApr = platformApr.refresh;
  const refreshNavCurve = navCurve.refresh;

  const refreshYourApr = yourApr.refresh;
  const refreshVaultCapital = vaultCapital.refresh;
  const refreshRiskExposure = riskExposure.refresh;
  const refreshCurrentNav = currentNav.refresh;
  // The reserve tier, risk exposure and share price move without this page doing anything —
  // poll the tier while the LP view is up, and re-read all three when the page comes back into
  // view or an Add / Withdraw sheet opens, so the confirm preview is never the page-load figure.
  // Risk exposure is priced off the tier, so it is polled with it: a tier change must not
  // leave the exposure card quoting the old protection until the next sheet opens.
  const refreshVaultView = () => {
    refreshVaultCapital();
    refreshRiskExposure();
    refreshCurrentNav();
  };
  useVaultLiveRefresh({
    active: activeTab === "Wallet",
    sheetOpen: addLiquidityOpen || withdrawLiquidityOpen,
    pollHealth: refreshVaultView,
    refreshAll: refreshVaultView,
  });
  // Tier 1 is only worth reading while the withdraw sheet is up: it decides one note there.
  const withdrawTierPosition = useEsGoalPosition(withdrawLiquidityOpen ? address : undefined);
  const withdrawLine3 = useLine3Status(address, withdrawLiquidityOpen);
  const [cancellingWithdrawalIds, setCancellingWithdrawalIds] = useState<Set<string>>(new Set());
  const walletRefreshTimeoutsRef = useRef<number[]>([]);
  const refreshStakingReads = useRefreshStakingReads();

  // Server-driven zero-fee withdrawal queue (V5 atomic vault)
  const withdrawals = walletProfile?.withdrawals ?? [];
  const recentWithdrawals = walletProfile?.recentWithdrawals ?? [];

  const refreshWalletData = useCallback(() => {
    if (!address) {
      setWalletProfile(null);
      return;
    }

    void refetchUsdcBalance();

    getProfileWallet(address)
      .then(setWalletProfile)
      .catch((error) => {
        // Keep the last known queue visible so a transient read failure does not
        // stop automatic-release polling or make a pending withdrawal disappear.
        console.warn("[Profile] Wallet API data issue (keeping last known data):", error);
      });

    // APR spec §3.3 / §4.5: both APR figures are recalculated lazily, on the same refresh the
    // user already triggers. A settlement appends a NAV point server-side; picking it up here
    // is what stops the two figures sitting at their pre-settlement values (AC2).
    refreshPlatformApr();
    refreshNavCurve();
    refreshYourApr();
    refreshVaultCapital();
    // Residual risk is the LP's principal against the reserve tier; both move with the same
    // deposits, withdrawals and settlements this refresh exists for.
    refreshRiskExposure();
  }, [
    address,
    refetchUsdcBalance,
    refreshPlatformApr,
    refreshNavCurve,
    refreshYourApr,
    refreshVaultCapital,
    refreshRiskExposure,
  ]);

  // The wallet figures (available cash, active-bets total) come from the wallet API and were read
  // once on mount, so funds arriving, a bet settling or a new bet being indexed while this tab
  // stays open left them stale. The on-chain balance moving, or the bet poll landing a new
  // ticket, is the cue to re-read them.
  const usdcBalanceLoaded = useAppStore((s) => s.usdcBalanceLoaded);
  const portfolioRefreshNonce = useAppStore((s) => s.portfolioRefreshNonce);
  const walletSyncRef = useRef<string | null>(null);
  useEffect(() => {
    if (!usdcBalanceLoaded) return;
    const signature = `${usdcBalance}|${portfolioRefreshNonce}`;
    const previous = walletSyncRef.current;
    walletSyncRef.current = signature;
    if (previous !== null && previous !== signature) refreshWalletData();
  }, [usdcBalance, usdcBalanceLoaded, portfolioRefreshNonce, refreshWalletData]);

  const refreshWalletDataWithFollowups = useCallback(() => {
    refreshWalletData();
    [2000, 6000].forEach((delay) => {
      const timeoutId = window.setTimeout(() => {
        refreshWalletData();
        walletRefreshTimeoutsRef.current = walletRefreshTimeoutsRef.current.filter((id) => id !== timeoutId);
      }, delay);
      walletRefreshTimeoutsRef.current.push(timeoutId);
    });
  }, [refreshWalletData]);

  const handleCancelWithdrawal = useCallback(
    async (id: string) => {
      if (!address || cancellingWithdrawalIds.has(id)) return;
      setCancellingWithdrawalIds((prev) => new Set(prev).add(id));
      try {
        await cancelDelayedWithdrawLP(await signWithdrawal(address, "cancel", 0n, 0n, id));
        showToast("Withdrawal cancelled — funds unfrozen", { variant: "confirm" });
        refreshWalletDataWithFollowups();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Could not cancel withdrawal", { variant: "error" });
      } finally {
        setCancellingWithdrawalIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [address, signWithdrawal, cancellingWithdrawalIds, refreshWalletDataWithFollowups, showToast],
  );

  // Keep the queue and balances current while the server releases withdrawals.
  // No signature or claim request is needed when the countdown finishes.
  const hasPendingWithdrawals = withdrawals.length > 0;
  useEffect(() => {
    if (!hasPendingWithdrawals) return;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      refreshWalletData();
      refreshStakingReads();
    };
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [hasPendingWithdrawals, refreshWalletData, refreshStakingReads]);

  const MOCK_AMOUNT = "100";

  const mintTx = useSmartWrite();
  const mintRx = useWaitForTransactionReceipt({ hash: mintTx.hash });

  const [mockMintDone, setMockMintDone] = useState(false);

  const handleMockMint = () => {
    if (!address || mockMintBusy) return;
    setMockMintDone(false);
    mintTx.write([
      {
        address: USDC_ADDRESS,
        abi: MOCK_USDC_ABI,
        functionName: "mint",
        args: [address, BigInt(Math.round(parseFloat(MOCK_AMOUNT) * 10 ** USDC_DECIMALS))],
      },
      {
        address: USDC_ADDRESS,
        abi: MOCK_USDC_ABI,
        functionName: "approve",
        args: [VAULT_ADDRESS, BigInt(Math.round(parseFloat(MOCK_AMOUNT) * 10 ** USDC_DECIMALS))],
      }
    ]).catch((err: unknown) => {
      // `write` rethrows. Left unhandled it is an unhandled rejection (Sentry noise) and the
      // user, whose paymaster budget may be spent or who dismissed the prompt, saw nothing.
      showToast(describeContractError(err, "Mint failed"), { variant: "error" });
    });
  };

  const mockMintBusy = mintTx.isPending || mintRx.isLoading;

  useEffect(() => {
    if (mintTx.hash) {
      setMockMintDone(false);
    }
  }, [mintTx.hash]);

  useEffect(() => {
    if (mintRx.isSuccess) {
      setMockMintDone(true);
      refreshWalletDataWithFollowups();
    }
  }, [mintRx.isSuccess, refreshWalletDataWithFollowups]);

  useEffect(() => {
    if (isAuthenticated) {
      const fetchProfile = (retryCount = 0) =>
        getProfileOverview()
          .then(setProfile)
          .catch((error) => {
            if (retryCount === 0) {
              console.warn("[Profile] Profile overview failed, retrying in 3s (cold start):", error);
              setTimeout(() => fetchProfile(1), 3000);
            } else {
              console.warn("[Profile] Profile overview API data issue (using fallback):", error);
            }
          });
      fetchProfile();
    }
    getProfileQuests()
      .then(({ quests: q }) => setQuests(q))
      .catch((error) => noteDataError("quests", "Quests", error));
    refreshWalletData();

    if (!address) {
      getLegacyProfileBets()
        .then(setBets)
        .catch((error) => noteDataError("bets", "Bets", error));
      return;
    }

    // Through the shared cache, so this mount read and the live query above are one request.
    queryClient
      .fetchQuery({ queryKey: profileBetsQueryKey(address), queryFn: () => fetchProfileBets(address), staleTime: 10_000 })
      .then(setBets)
      .catch((riskEngineError) => {
        console.warn("[Profile] Bets API data issue (falling back to legacy):", riskEngineError);
        getLegacyProfileBets()
          .then(setBets)
          // The legacy route is a 404 on this backend, so it must not swallow a real
          // risk-engine failure — showing an empty bet list to someone with money on a
          // match reads as "your bets are gone", not as "nothing loaded".
          .catch((fallbackError) =>
            noteDataError("bets", "Bets", effectiveChainError(riskEngineError, fallbackError)),
          );
      });
  }, [address, isAuthenticated, refreshWalletData, noteDataError, retryNonce, queryClient]);

  useEffect(() => {
    if (!isAuthenticated) return;
    getFavorites()
      .then((fav) => {
        hydrateFavorites({ matches: fav.matches, teams: fav.teams, leagues: fav.leagues });
      })
      .catch((error) => {
        console.warn("[Profile] Favorites API data issue:", error);
        setDataErrors((prev) => ({ ...prev, follows: true }));
        showToast("Could not load follows", { variant: "error" });
      });
  }, [isAuthenticated, authUser?.walletAddress, hydrateFavorites, showToast, retryNonce]);

  useEffect(() => () => {
    walletRefreshTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    walletRefreshTimeoutsRef.current = [];
  }, []);

  // Wallet/LP data from the v6 profile endpoint. Every figure below is either real or
  // `null` — the hardcoded demo values (5000 LP / 4000 shares / 24.5% APY / $2.4M TVL /
  // 68% safety / $3 dividends / 1.25 NAV) used to render as genuine
  // financials whenever the API failed. Now the tiles show "—" and the tab says why.
  const vaultDataUnavailable = !walletProfile;
  const availableCash = walletProfile ? safeParse(walletProfile?.availableCash) : usdcBalance;
  const frozenTotal = walletProfile ? safeParse(walletProfile?.frozenTotal) : 0;
  const activeBetsTotal = walletProfile ? safeParse(walletProfile?.activeBets?.totalValue) : openBetsValue;
  const lpShares = walletProfile ? safeParse(walletProfile?.vault?.totalShares) : null;
  // One NAV for the card, the note, the chart headline and the withdraw sheet — see `pickLpNav`.
  const curveLatestNav = useMemo(
    () => [...navCurve.points].sort((a, b) => a.atUnix - b.atUnix).at(-1)?.nav ?? null,
    [navCurve.points],
  );
  const lpNavPriceReported = walletProfile ? safeParse(walletProfile?.vault?.sharePrice) || safeParse(walletProfile?.vaultHealth?.activeNav) || null : null;
  const lpNavPrice = pickLpNav(currentNav.nav, curveLatestNav, lpNavPriceReported);
  const selectedNavHeadline = lpNavPrice;
  // Position value = shares x that NAV, floored to cents, so the total can never contradict the
  // note beneath it. The backend's 2dp `currentValue` is only the fallback without a NAV.
  const lpBackendValue = walletProfile ? safeParse(walletProfile?.vault?.currentValue) : null;
  const lpCurrentValue =
    lpShares !== null && lpNavPrice !== null ? floorToCents(lpShares * lpNavPrice) : lpBackendValue;
  // gUSDC free to withdraw right now (total shares minus amounts frozen by queued requests)
  const availableWithdrawBalance = walletProfile
    ? safeParse(walletProfile?.availableBalance)
    : Math.max((lpShares ?? 0) - frozenTotal, 0);
  // The same balance as exact base units, read from the decimal string rather than the float,
  // because a full exit signs this value verbatim.
  const availableWithdrawUnits = walletProfile
    ? decimalToUnits(String(walletProfile.availableBalance ?? "0"))
    : undefined;
  // What a full exit may sign: the chain's gUSDC balance minus the frozen amount. risk-engine rounds
  // both `availableBalance` and `frozenTotal` to cents, so the balance is read from the chain and
  // the frozen figure is bounded upward by half a cent (never signing more than is unfrozen).
  const frozenTotalRaw = walletProfile ? String(walletProfile.frozenTotal ?? "0") : "0";
  const readAvailableSharesUnits = useCallback(async (): Promise<bigint> => {
    if (!publicClient || !address) throw new Error("Wallet not ready");
    const balance = await publicClient.readContract({
      address: VAULT_ADDRESS,
      abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
      functionName: "balanceOf",
      args: [address],
    });
    const frozen = decimalToUnits(frozenTotalRaw);
    const frozenBound = frozen > 0n ? frozen + 5_000n : 0n;
    return balance > frozenBound ? balance - frozenBound : 0n;
  }, [publicClient, address, frozenTotalRaw]);
  // The old `estApy` / `estApyBoosted` / `rewardApr` derivations are gone. APR spec §1 retires
  // that single generic figure, and the live engine contradicts itself about it anyway —
  // `/profile/wallet` reports estApy "0.00" while `/vault/platform-apr` reports 2.5589 for the
  // same 30D window, which is why the tile rendered blank on testnet. The pool-wide figure now
  // comes from `/vault/platform-apr` (PlatformAprTile) and the per-wallet one from
  // `/vault/your-apr` (YourAprTile), which also splits the dividend half out of the total.
  //
  // No shares, no value and nothing queued ⇒ show the "not deposited yet" House Pool state.
  const hasLpPosition = (lpShares ?? 0) > 0 || (lpCurrentValue ?? 0) > 0 || withdrawals.length > 0;
  /**
   * The 24h NAV move restated in dollars for the position card's pill (Figma 2717:4831).
   * Derived from `lpChange24hPct` and the current value rather than from a second series:
   * there is only one series behind both halves, and two derivations would eventually
   * disagree on screen. Null whenever the curve does not genuinely reach back a day — a
   * dash is the honest output on a testnet whose NAV points are settlement events.
   */
  const lpTodayPnl = useMemo(() => {
    if (lpChange24hPct === null || lpCurrentValue === null) return null;
    const amount = lpCurrentValue - lpCurrentValue / (1 + lpChange24hPct / 100);
    if (!Number.isFinite(amount)) return null;
    return { amount, percent: lpChange24hPct };
  }, [lpChange24hPct, lpCurrentValue]);
  // Dividends accrue off-chain and are batch-paid; the API may omit them entirely.
  const unpaidDividends = walletProfile
    ? safeParse(walletProfile?.vault?.unpaidDividends)
    : null;
  const totalDividendsPaid = walletProfile
    ? safeParse(walletProfile?.vault?.totalDividendsPaid)
    : null;
  const vaultGlobalTvl = walletProfile ? safeParse(walletProfile?.vaultHealth?.globalTvl) : null;
  // Reserve Ratio %, decimals intact — see src/lib/vaultHealth.ts for why rounding it
  // to a whole percent was wrong. No profile ⇒ 0, paired with the "unavailable" notice.
  const reserveRatioBps = walletProfile?.vaultHealth?.reserveRatioBps;
  const safetyMeter = walletProfile
    ? reserveRatioPercent(reserveRatioBps, walletProfile?.vaultHealth?.safetyMeter)
    : 0;
  // Reserve health and the protection tier both come from `/vault/health` (via
  // `useVaultCapital`), which mirrors the contract's own `_reserveCapBps` table. The profile
  // payload's `reserveRatioBps` is the fallback for the window where that endpoint is
  // unreachable: it is the same ratio, but it carries no tier, so a local re-derive would be
  // the only thing standing between the LP and a mis-stated cap. `null` rather than 0 when
  // there is neither — the tier must distinguish "the reserve is empty" from "we could not
  // reach the engine", even though both currently land on Fully Shared.
  const reserveHealthPercent =
    vaultCapital.reserveHealthPercent ?? (walletProfile ? safetyMeter : null);
  const protectionTier = vaultCapital.tier;
  // Neither `vaultHealth.protectionLevel` nor `vaultHealth.tValueBps` is read any more.
  // LP Setup V1.4 replaced the T-value tier table with "LP fixed absorption (equity × 3%)
  // + a reserve cap tiered by health", and V1.7 §IV fixed the four tier names; the engine
  // still sends both fields, but `protectionLevel`'s vocabulary ("Full Shared Risk") is
  // the retired one and never named the cap. src/lib/reserveTiers.ts derives the tier from
  // the reserve ratio instead, so one table governs every surface that shows it.
  const displayWholeCurrency = (value: number | null) => {
    if (privacyMode) return "$••••••••";
    if (value === null) return "—";
    return `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  };
  const freeGoal = (tokenBalanceRead.data as bigint | undefined) ?? 0n;
  const lockedGoal = tokenLockRead.lock?.amount ?? 0n;
  const looseEsGoal = (looseEsGoalRead.data as bigint | undefined) ?? 0n;
  const vestingEsGoal = tokenVestRead.positions
    .filter((position) => !position.closed)
    .reduce((sum, position) => sum + position.esAmount - position.claimed, 0n);
  /**
   * The $GOAL row's two inputs (Figma 2494:11015 and its sibling states).
   *
   * `null` while the balance is genuinely unknown — `useGoalBalance` is disabled without a
   * wallet and `data` is undefined until `balanceOf` resolves — which is what selects the
   * disabled state instead of guessing that the visitor holds nothing.
   */
  const heldGoalUnits =
    tokenBalanceRead.data === undefined
      ? null
      : Number(formatUnits(tokenBalanceRead.data as bigint, GOAL_DECIMALS));
  const lockedGoalUnits = Number(formatUnits(lockedGoal, GOAL_DECIMALS));
  const tokenUnits = Number(formatUnits(freeGoal + lockedGoal + looseEsGoal + vestingEsGoal, GOAL_DECIMALS));
  const tokenAssets = tokenPriceRead.priceUsd === null ? null : tokenUnits * tokenPriceRead.priceUsd;
  const dashboardTotal = tokenAssets === null || lpCurrentValue === null
    ? null
    : availableCash + activeBetsTotal + lpCurrentValue + tokenAssets;
  // Figma 2676:2514 splits the total into three tiles and lifts the wallet balance into
  // its own card above them, so the wallet is no longer one of the tiles.
  const dashboardTiles: AssetTile[] = [
    { label: "Active bets", value: activeBetsTotal, tone: "cyan" },
    { label: "LP position", value: lpCurrentValue, tone: "lime", approximate: true },
    { label: "Token assets", value: tokenAssets, tone: "gradient", approximate: true },
  ];
  /**
   * Today's PnL, from B6's `totalAssets.change24h`. It was `null` for months because nothing
   * recorded a portfolio time series; the engine now computes one.
   *
   * It is **platform performance only** — it does not move because the user deposited USDC or
   * placed a bet, only on $GOAL price movement, LP NAV movement and bets that settled in the
   * last 24h. That is the right basis for a performance figure, and it is why a user who just
   * deposited $500 correctly sees no jump here.
   *
   * `null` whenever the engine says nothing (new wallet, no platform activity), and flat days
   * stay neutral rather than rendering a green "+$0.00" — the live payload sends "-0.00", and
   * `-0 >= 0` is `true` in JavaScript. See `src/lib/totalAssetsChange.ts`.
   */
  const assetsChange = useMemo(
    () => parseChange24h(walletProfile?.totalAssets),
    [walletProfile?.totalAssets],
  );
  const todayPnl = useMemo(
    () =>
      assetsChange === null
        ? null
        : { amount: assetsChange.absoluteUsd, percent: assetsChange.percentage ?? 0 },
    [assetsChange],
  );

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: "Bets", label: "Bets" },
    { id: "Wallet", label: "Liquidity Provider" },
    { id: "$Goal", label: "$Goal Token" },
  ];
  const connectedAddress = isConnected ? address ?? null : null;
  const authWalletAddress = authUser?.walletAddress ?? null;
  const authDisplayName = authUser?.displayName?.trim() ?? "";
  const authMatchesConnectedWallet = connectedAddress
    ? walletAddressMatches(authWalletAddress, connectedAddress)
    : isReconnecting && Boolean(authWalletAddress);

  const identityAddress = connectedAddress ?? (isReconnecting ? authWalletAddress : null);
  const formattedIdentityAddress = identityAddress ? shortenAddress(identityAddress) : null;
  const hasResolvedName = authMatchesConnectedWallet && authDisplayName.length > 0;

  // Sign-in is by email, so the email is the identifier people recognise. It stands in
  // for an unset display name rather than falling back to a generic label.
  const signInEmail = identityAddress ? cdpUser?.authenticationMethods?.email?.email?.trim() ?? "" : "";
  const displayName = hasResolvedName
    ? authDisplayName
    : signInEmail || "Anonsign";
  const displayAddress = formattedIdentityAddress;
  const copyAddress = identityAddress;
  const handleCopyAddress = useCallback(async () => {
    if (!copyAddress) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyAddress);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = copyAddress;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }

      setAddressCopied(true);
      showToast("Copied address", { variant: "info" });
      window.setTimeout(() => setAddressCopied(false), 1500);
    } catch {
      showToast("Could not copy address", { variant: "error" });
    }
  }, [copyAddress, showToast]);
  const followedTeamItems = favoritedTeamIds
    .map((id) => ({ id, label: favoriteNames[id] ?? id }));
  const followedMatchItems = favoritedMatchIds
    .map((id) => ({ id, label: favoriteNames[id] ?? `Match ${id}` }));
  const followedLeagueItems = favoritedLeagueIds
    .map((id) => ({ id, label: favoriteNames[id] ?? id }));
  const fallbackQuests = [
    { id: "prediction", title: "Participate in 1 prediction", progress: "0/1", fill: "", xp: "+50 XP" },
    { id: "streak", title: "3-day win streak", progress: "0/3", fill: "", xp: "+150 XP" },
    { id: "invite", title: "Invite a friend", progress: "0/5", fill: "", xp: "+50 XP" },
    { id: "bets", title: "Place 10 bets", progress: "0/10", fill: "", xp: "+200 XP" },
  ];

  const questIconMap: Record<string, ReactNode> = {
    prediction: <Crosshair className="size-8 text-[#D4FF00]" />,
    streak: <Trophy className="size-8 text-[#D4FF00]" />,
    invite: <Users className="size-8 text-[#D4FF00]" />,
    bets: <ListChecks className="size-8 text-[#D4FF00]" />,
  };

  const questCards = (quests.length > 0 ? quests : fallbackQuests).map((quest) => {
    const id = quest.id || "";
    const titleLower = (quest.title || "").toLowerCase();
    let icon = questIconMap[id];
    if (!icon) {
      if (titleLower.includes("prediction") || titleLower.includes("parlay")) {
        icon = <Crosshair className="size-8 text-[#D4FF00]" />;
      } else if (titleLower.includes("streak") || titleLower.includes("win")) {
        icon = <Trophy className="size-8 text-[#D4FF00]" />;
      } else if (titleLower.includes("invite") || titleLower.includes("friend") || titleLower.includes("kol") || titleLower.includes("follow")) {
        icon = <Users className="size-8 text-[#D4FF00]" />;
      } else if (titleLower.includes("bet") || titleLower.includes("place")) {
        icon = <ListChecks className="size-8 text-[#D4FF00]" />;
      } else {
        icon = <Target className="size-8 text-[#D4FF00]" />;
      }
    }
    return {
      ...quest,
      xp: quest.xp || "+100 XP",
      icon,
    };
  });

  useEffect(() => {
    if (isCdpSignedIn) {
      if (!hasPickedTabRef.current) {
        setActiveTab("Wallet");
        setShowAccount(false);
      }
      return;
    }
    // Signing out drops every wallet-bound tab, so fall back to the only screen a
    // signed-out user can see and let the next sign-in pick the landing tab again.
    hasPickedTabRef.current = false;
    setActiveTab(null);
    setShowAccount(true);
  }, [isCdpSignedIn]);

  // `null` is not in `items`, so with no tab chosen the hook finds no neighbour
  // and a swipe is a no-op — which is what a signed-out visitor should get.
  const profileSwipe = useHorizontalSwipe<ProfileTab | null>({
    items: tabs.map((t) => t.id),
    active: activeTab,
    // Routed through the same gate as a tap, so a swipe onto a wallet-bound tab
    // asks for sign-in instead of rendering an empty view.
    onChange: (tab) => {
      if (tab) selectProfileTab(tab);
    },
  });

  const selectProfileTab = (tab: ProfileTab) => {
    hasPickedTabRef.current = true;
    // $Goal is wallet-bound like Wallet/Bets — gate it the same way.
    if (!isCdpSignedIn) {
      setAuthTargetTab(tab);
      return;
    }
    setShowAccount(false);
    setActiveTab(tab);
  };

  // Another screen (Match → My Positions, Trade → Parlay) asked for a sub-tab: open it once, then
  // forget it. Waits for the sign-in state to resolve, since a bare mount reads as signed out.
  useEffect(() => {
    if (!requestedProfileTab || !isCdpSignedIn) return;
    hasPickedTabRef.current = true;
    setShowAccount(false);
    setActiveTab(requestedProfileTab);
    clearRequestedProfileTab();
  }, [requestedProfileTab, isCdpSignedIn, clearRequestedProfileTab]);
  // A request that never found a signed-in user must not outlive the visit.
  useEffect(() => () => clearRequestedProfileTab(), [clearRequestedProfileTab]);

  if (showBetHistory) {
    return (
      <BetHistoryScreen
        onBack={() => setShowBetHistory(false)}
        onSelect={viewBetHistoryEntry}
        entries={betHistoryEntries}
      />
    );
  }

  if (showWalletHistory) {
    return (
      <WalletHistoryScreen
        onBack={() => setShowWalletHistory(false)}
        categories={activityCategories}
        onCategoriesChange={setActivityCategories}
        entries={walletHistory.entries}
        loading={walletHistory.loading}
        error={walletHistory.error}
        onLoadMore={walletHistory.hasMore ? walletHistory.loadMore : undefined}
        loadingMore={walletHistory.loadingMore}
      />
    );
  }

  if (authTargetTab && !isCdpSignedIn) {
    return (
      <EmailOtpAuth
        onCancel={() => {
          setAuthTargetTab(null);
          setActiveTab(null);
          setShowAccount(true);
        }}
        onSuccess={() => {
          setActiveTab(authTargetTab);
          setShowAccount(false);
          setAuthTargetTab(null);
        }}
      />
    );
  }

  /*
   * Account is a screen, not a tab (Figma 592:1201): it replaces the page, so
   * the identity header and the sub-tab strip are both gone and Back is the
   * only way out. The bottom nav stays — it lives in the app shell.
   */
  if (showAccount) {
    return (
      <div className="min-h-screen bg-background pb-28">
        <div className="sticky top-0 z-10 flex h-[calc(3rem+env(safe-area-inset-top,0px))] items-center border-b-[0.502px] border-[rgba(241,249,255,0.07)] bg-background/95 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setShowAccount(false)}
            className="flex items-center gap-1 text-[#9FBAD4] transition-colors hover:text-[#F1F9FF]"
            aria-label="Back to profile"
          >
            <ChevronLeft className="size-[18px]" />
            <span className="font-oxanium text-[14px] font-semibold leading-[22px]">Back</span>
          </button>
          <div className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-2">
            <UserCircleGear className="size-6 text-[#00E676]" />
            <h1 className="font-oxanium text-[20px] font-normal leading-9 text-[#F1F9FF]">Account</h1>
          </div>
        </div>

        <ErrorBoundary
          fallbackTitle="Account view couldn't load"
          fallbackHint="Account settings are temporarily unavailable. Go back to see your other tabs."
        >
          <div className="space-y-6 px-4 pt-4">
            {/* A signed-out visitor lands here (Figma 2200:4932) with nothing pointing at
                sign-in: the wallet, bets and $Goal tabs sit behind Back. This is the way in. */}
            {!isCdpSignedIn && (
              <section className="flex items-center justify-between gap-3 rounded-lg bg-[rgba(0,207,255,0.10)] px-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <UserCircleGear className="size-6 shrink-0 text-[#00E676]" />
                  <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                    Sign in to see your wallet, bets and rewards
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthTargetTab("Wallet")}
                  className="h-9 shrink-0 rounded-[10px] bg-[#00E676] px-4 font-oxanium text-[14px] font-bold text-[#071019]"
                >
                  Sign in
                </button>
              </section>
            )}
            <CollapsibleSection icon={<Star className="size-5 fill-[#D4FF00]" />} title="My Follows">
              {/* My Follows is the favourites list: teams, matches and leagues from
                  /profile/favorites. Topic and KOL follows are a future feature — their
                  endpoint (/profile/follows) is unimplemented, and showing a broken group
                  for it only confused people, so they are not rendered at all.

                  This banner is additive rather than exclusive: it sits above whatever did
                  load instead of replacing the section, because blanking a list of saved
                  favourites reads as "your favourites are gone". */}
              {dataErrors.follows && (
                <DataErrorRetry label="Unable to load your favourites." onRetry={retryProfileData} />
              )}
              <>
              <div className="space-y-4">
                <FollowGroup
                  title="TEAMS"
                  items={followedTeamItems}
                  onOpen={() => setRootActiveTab(1)}
                  onRemove={async (team) => {
                    try {
                      await deleteFavoriteTeam(team);
                      removeFavoriteTeam(team);
                      showToast(`Removed ${team}`, { variant: "info" });
                    } catch {
                      showToast("Failed to remove team", { variant: "error" });
                    }
                  }}
                />
                <FollowGroup
                  title="MATCHES"
                  items={followedMatchItems}
                  onOpen={(matchId) => openTicketMatch(matchId)}
                  onRemove={async (matchId, label) => {
                    try {
                      await deleteFavoriteMatch(matchId);
                      removeFavoriteMatch(matchId);
                      showToast(`Removed ${label}`, { variant: "info" });
                    } catch {
                      showToast("Failed to remove match", { variant: "error" });
                    }
                  }}
                />
                <FollowGroup
                  title="LEAGUES"
                  items={followedLeagueItems}
                  onOpen={() => setRootActiveTab(1)}
                  onRemove={async (league) => {
                    try {
                      await deleteFavoriteLeague(league);
                      removeFavoriteLeague(league);
                      showToast(`Removed ${league}`, { variant: "info" });
                    } catch {
                      showToast("Failed to remove league", { variant: "error" });
                    }
                  }}
                />
              </div>
              </>
            </CollapsibleSection>

            <div className="h-px bg-[rgba(241,249,255,0.07)]" />

            <CollapsibleSection icon={<Lock className="size-5 text-[#9FBAD4]" />} title="Career Growth Center">
              {dataErrors.quests ? (
                <DataErrorRetry label="Unable to load your quests." onRetry={retryProfileData} />
              ) : (
              <div className="flex gap-2 overflow-x-auto overscroll-x-contain hide-scrollbar pb-1">
                {questCards.map((quest) => (
                  <button
                    key={quest.id}
                    onClick={() => setQuestRewardsOpen(true)}
                    className="flex h-[126px] w-36 shrink-0 flex-col justify-between rounded-lg bg-gradient-to-b from-[rgba(0,207,255,0.10)] to-[rgba(212,255,0,0.10)] px-2.5 py-2 text-left"
                  >
                    <div>
                      <div className="mb-2 flex items-start justify-between">
                        {quest.icon}
                        <Lock className="size-6 text-[#9FBAD4]" />
                      </div>
                      <p className="line-clamp-2 font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                        {quest.title}
                      </p>
                    </div>
                    <div className="border-t border-white/10 pt-1.5">
                      <div className="flex items-center justify-between font-oxanium text-[12px] font-semibold leading-4 tracking-[0.6px]">
                        <span className="text-[#9FBAD4]">{quest.progress}</span>
                        <span className="text-[#00E676]">{quest.xp}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              )}
            </CollapsibleSection>

            <div className="h-px bg-[rgba(241,249,255,0.07)]" />

            <CollapsibleSection icon={<Settings className="size-5 text-[#9FBAD4]" />} title="Settings">
              <div className="space-y-1">
                <SettingRow
                  icon={<Bell className="size-5" />}
                  label="Message Notifications"
                  onClick={() => showToast("Notification preferences are saved to your account", { variant: "info" })}
                />
                <div className="flex h-14 w-full items-center justify-between rounded-lg bg-[rgba(0,207,255,0.10)] px-3 py-1.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-[rgba(255,255,255,0.07)] text-[#F1F9FF]">
                      <Clock className="size-5" />
                    </div>
                    <span className="truncate font-oxanium text-[16px] font-semibold leading-6 text-[#C0CCDF]">
                      Timezone
                    </span>
                  </div>
                  <TimezoneSelect
                    value={preferredTimezone}
                    options={TIMEZONES}
                    onValueChange={(val) => {
                      setPreferredTimezone(val);
                      const label = TIMEZONES.find((t) => t.value === val)?.label ?? val;
                      showToast(`Timezone updated to ${label}`, { variant: "info" });
                    }}
                  />
                </div>
                <SettingRow
                  icon={<Gavel className="size-5" />}
                  label="Betting Rules"
                  onClick={() => openModal("⚖️", "Betting Rules", "Review settlement, odds-change, cancellation, and responsible betting rules before placing wagers.")}
                />
                <SettingRow
                  icon={<HelpCircle className="size-5" />}
                  label="Help / Support"
                  onClick={() => openModal("?", "Help / Support", "GoalFi support and help center tools are being connected.")}
                />
                <SettingRow
                  icon={<Key className="size-5" />}
                  label="Export Private Key"
                  onClick={() => openModal("🔑", "Export Private Key", "Private key export functionality will be available soon.")}
                />
              </div>
            </CollapsibleSection>

            {/* Logout / Disconnect */}
            {(isConnected || isCdpSignedIn) && (
              <button
                onClick={async () => {
                  await Promise.all([signOut(), signOutCdp()]);
                }}
                className="flex w-full items-center rounded-lg bg-[rgba(0,207,255,0.10)] px-3 py-1.5 text-left transition hover:bg-[rgba(0,207,255,0.14)]"
              >
                <div className="flex min-w-0 items-center gap-[11px]">
                  <div className="flex size-[34px] shrink-0 items-center justify-center rounded-lg bg-[rgba(255,255,255,0.07)]">
                    <LogOut className="size-6 text-[#00E676]" />
                  </div>
                  <span className="truncate font-oxanium text-[16px] font-semibold leading-6 text-[#C0CCDF]">
                    Log out
                  </span>
                </div>
              </button>
            )}
          </div>
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-28">
      {/* Header — Figma 2676:2527.
          The redesign drops the shared "Profile" title row that every other tab carries
          (2221:6389) and gives the identity block the full 68px bar instead, with
          Account promoted from a bare gear square to a labelled button. */}
      <div className="sticky top-0 z-10 border-b border-[rgba(0,207,255,0.1)] bg-background/95 px-4 pb-1 pt-[calc(13px+env(safe-area-inset-top,0px))] backdrop-blur-xl">
        <div className="flex h-11 items-center gap-[11px]">
          <div
            className="flex size-11 shrink-0 items-center justify-center rounded-[8px] border border-transparent"
            style={{
              // 2676:2529: a `gradient/cyan-lime-10` fill inside a cyan→lime gradient border
              // (cyan down the left edge, lime from the middle on — sampled off the render).
              // The border gradient is painted on the border box and the fill layered over an
              // opaque base on the padding box, so the translucent fill can't show it through.
              background:
                "linear-gradient(180deg, rgba(0,207,255,0.1), rgba(212,255,0,0.1)) padding-box, " +
                "linear-gradient(hsl(var(--background)), hsl(var(--background))) padding-box, " +
                "linear-gradient(90deg, #00CFFF 15%, #D4FF00 50%) border-box",
            }}
          >
            {/* Lime glyph, per 2676:2530. */}
            <LegoSmiley className="size-6 text-[#D4FF00]" />
          </div>

          {/* The two rows carry line heights taller than their boxes (24px and
              18px). Left to lay themselves out they add up to 48px inside a 44px
              bar, and the overflow pushed the address onto the header's bottom
              border. Figma clips them to 21px and 15px (2676:2533 / 2676:2535),
              which is what keeps the block inside the bar. */}
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
            <p
              className="h-[21px] truncate font-oxanium text-[16px] font-semibold leading-6 text-[#00E676]"
              title={displayName}
            >
              {displayName}
            </p>
            {displayAddress && (
              <div className="flex h-[15px] items-center gap-[5px]">
                <span
                  className="select-text truncate font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]"
                  title={copyAddress ?? displayAddress}
                >
                  {displayAddress}
                </span>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="relative flex size-5 shrink-0 items-center justify-center rounded text-[#9FBAD4] transition before:absolute before:-inset-[10px] before:content-[''] hover:text-[#00CFFF] active:scale-95"
                  aria-label="Copy wallet address"
                  title="Copy wallet address"
                >
                  {addressCopied ? (
                    <Check className="size-3.5 text-[#00E676]" />
                  ) : (
                    <CopyIcon className="size-5" />
                  )}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAccount(true)}
            aria-label="Account settings"
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] px-[9px] py-[3px] transition"
          >
            <UserCircleGear className="size-6 text-[#9FBAD4]" />
            <span className="font-oxanium text-[14px] font-semibold leading-[22px] text-white">
              Account
            </span>
            <CaretRight className="size-3 text-[#9FBAD4]" />
          </button>
        </div>
      </div>

      {isCdpSignedIn && address && (
        <DashboardSummaryCard
          total={dashboardTotal}
          walletBalance={availableCash}
          tiles={dashboardTiles}
          masked={privacyMode}
          onTogglePrivacy={() => setPrivacyMode(!privacyMode)}
          onDeposit={() => setDepositUsdcOpen(true)}
          onWithdraw={() => setWithdrawUsdcOpen(true)}
          onHistory={() => setShowWalletHistory(true)}
        />
      )}

      {/* Tab Control */}
      <div className="mx-4 mb-6 mt-6 h-10 rounded-[10px] bg-[rgba(241,249,255,0.07)] p-[3px] border border-white/5 flex">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => selectProfileTab(tab.id)}
              className={`relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] flex-1 flex h-full items-center justify-center gap-1.5 rounded-[8px] font-oxanium text-[14px] leading-[22px] transition-all ${
                isActive
                  ? "bg-[#00E676] font-semibold text-[#0b151f] shadow-sm"
                  : "font-normal text-[#9FBAD4] hover:text-white"
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Every tab panel shares one swipe surface (Figma 2221:6697). */}
      <div {...profileSwipe}>
      {/* ── WALLET TAB ── */}
      {activeTab === "Wallet" && (
        <ErrorBoundary
          resetKeys={[activeTab]}
          fallbackTitle="Wallet view couldn't load"
          fallbackHint="Portfolio data is temporarily unavailable. Other tabs still work."
        >
        <div className="flex flex-col gap-4 px-4">
          {/* The testnet mint that used to sit on the Available Cash
              card. That card and the Active Bets card below it are gone: the redesign's
              header (DashboardSummaryCard, Figma 2717:4647) already carries the wallet
              balance with its own Deposit / Withdraw pair and an Active Bets tile, so
              repeating both inside the tab was the duplication that made this screen read
              wrong. Figma 2717:4646 opens the LP tab on "My LP position". */}
          {/* Privacy moved up into the persistent header (Figma 3101:4026), so this row now
              only carries the testnet mint, right-aligned where it always sat. */}
          <div className="flex items-center justify-end">
            <button
              onClick={handleMockMint}
              disabled={mockMintBusy || !address}
              className="relative flex size-[22px] items-center justify-center rounded-full bg-[rgba(0,207,255,0.2)] transition-all before:absolute before:-inset-[11px] before:content-[''] hover:bg-[rgba(0,207,255,0.35)] active:scale-[0.92] disabled:opacity-40"
              title="Mint 100 Mock USDC & approve vault"
              aria-label="Mint 100 Mock USDC and approve the vault"
            >
              {mockMintDone ? (
                <Check className="size-[13px] text-[#00E676]" />
              ) : (
                <Plus className="size-[13px] text-[#F1F9FF]" />
              )}
            </button>
          </div>

          {/* Says plainly that the figures below are blank because the vault API did not
              answer — the alternative used to be inventing plausible balances. */}
          {vaultDataUnavailable && (
            <div className="flex items-center gap-2 rounded-[8px] border border-[rgba(255,149,0,0.4)] bg-[rgba(255,149,0,0.08)] px-3 py-2">
              <AlertCircle className="size-4 shrink-0 text-[#FF9500]" />
              <p className="font-oxanium text-[11px] leading-[16px] text-[#FF9500]">
                Vault data unavailable right now — balances and APR will fill in once the service responds.
              </p>
              <button
                type="button"
                onClick={retryProfileData}
                className="relative ml-auto shrink-0 rounded-[8px] border border-goalfi-neon-green px-4 py-2 font-oxanium text-[12px] font-semibold text-goalfi-neon-green before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-['']"
              >
                Try again
              </button>
            </div>
          )}

          {/* ── My LP position — Figma 2717:4830 ── */}
          <div className="flex flex-col gap-1">
            <section
              className="flex flex-col gap-2 rounded-[10px] bg-[rgba(212,255,0,0.1)] p-3"
              aria-label="My LP position"
            >
              <div className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#D4FF00]">
                    My LP position
                  </p>
                  <div className="flex items-center gap-4">
                    <p className="font-oxanium text-[28px] font-bold leading-9 text-[#F1F9FF]">
                      {displayValue(lpCurrentValue)}
                    </p>
                    <p className="font-oxanium text-[16px] font-semibold leading-6 text-[#9FBAD4]">
                      USDC
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWalletHistory(true)}
                  aria-label="Wallet history"
                  title="Wallet history"
                  className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-[rgba(241,249,255,0.07)] text-[#F1F9FF] transition-colors hover:bg-[rgba(241,249,255,0.12)]"
                >
                  <ListBullets className="size-5" />
                </button>
              </div>

              {/* 2717:4801 — the position restated as what it actually is: a share count
                  priced at a NAV. Both halves are needed; either alone hides a move. */}
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#D4FF00]">
                {privacyMode
                  ? "•••••• gUSDC"
                  : `${lpShares === null ? "—" : lpShares.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 4 })} gUSDC`}
                {" · Current NAV "}
                {privacyMode ? "••••" : lpNavPrice === null ? "—" : `$${formatNav(lpNavPrice)}`}
              </p>

              {/* 2717:4831. `lpTodayPnl` is null unless the NAV curve genuinely reaches back
                  24h — a testnet with two settlement points has no day to compare, and a
                  dash is the honest output there. */}
              <div className="flex w-fit items-center gap-2 rounded-[4px] bg-[rgba(241,249,255,0.07)] px-3 py-[5px]">
                <span className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
                  Today&apos;s PnL
                </span>
                <span
                  className="font-oxanium text-[14px] font-semibold leading-[22px]"
                  style={{
                    color:
                      privacyMode || lpTodayPnl === null
                        ? "#9FBAD4"
                        : lpTodayPnl.percent < 0
                          ? "#EA1955"
                          : "#00E676",
                  }}
                >
                  {privacyMode
                    ? "$••••"
                    : lpTodayPnl === null
                      ? "—"
                      : `${lpTodayPnl.amount < 0 ? "-" : "+"}${Math.abs(lpTodayPnl.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${formatChangePct(lpTodayPnl.percent)})`}
                </span>
              </div>

              {hasLpPosition ? (
                <div className="flex items-center gap-[10px] pt-1">
                  <button
                    onClick={() => setAddLiquidityOpen(true)}
                    className="flex h-9 flex-1 items-center justify-center rounded-[8px] bg-[#D4FF00] font-oxanium text-[16px] font-bold text-[#071019] transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    Deposit
                  </button>
                  <button
                    onClick={() => setWithdrawLiquidityOpen(true)}
                    className="flex h-9 flex-1 items-center justify-center rounded-[8px] border border-[rgba(212,255,0,0.5)] bg-[rgba(212,255,0,0.1)] font-oxanium text-[16px] font-bold text-[#D4FF00] transition-all hover:bg-[rgba(212,255,0,0.15)] active:scale-[0.98]"
                  >
                    Withdraw
                  </button>
                </div>
              ) : (
                <>
                  {/* No position yet — Figma 2712:4141. A prospective LP has no return of
                      their own to quote, so the headline here is the pool's Platform APR,
                      captioned with the window it was measured over. Never `vault.estApy`:
                      the engine dropped that field precisely because it contradicted this
                      endpoint for the same window. */}
                  <button
                    type="button"
                    onClick={() => showToast(PLATFORM_APR_BASIS_NOTE, { variant: "info", sticky: true })}
                    className="flex w-full items-center justify-between rounded-[8px] bg-[rgba(0,230,118,0.1)] px-4 py-[9px] text-left"
                  >
                    <span className="flex flex-col">
                      <span className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
                        Est. APR
                      </span>
                      <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                        {platformApr.unavailableReason ?? aprBasisLabel(aprWindow)}
                      </span>
                    </span>
                    <span className="font-oxanium text-[24px] font-bold leading-9 text-[#00E676]">
                      {privacyMode
                        ? "••%"
                        : platformAprRate === null
                          ? "—"
                          : formatRatePct(platformAprRate)}
                    </span>
                  </button>

                  <button
                    onClick={() => setAddLiquidityOpen(true)}
                    className="flex h-9 w-full items-center justify-center rounded-[8px] bg-[#D4FF00] font-oxanium text-[16px] font-bold text-[#071019] transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    Deposit - Get gUSDC
                  </button>
                </>
              )}
            </section>

            {/* 2717:4807 — the three-up yield row hangs off the position card on a 4px
                gutter, so it reads as that card's footnote rather than a card of its own. */}
            {hasLpPosition && (
              <LpYieldTiles
                apr={yourApr}
                masked={privacyMode}
                onInfo={() => showToast(YOUR_APR_BASIS_NOTE, { variant: "info", sticky: true })}
                onDivergenceInfo={() => showToast(APR_DIVERGENCE_NOTE, { variant: "info", sticky: true })}
              />
            )}
          </div>

          {/* Queued and recent withdrawals. Not in the Figma frame — a mock has no pending
              queue — but they are live states that must surface next to the position. */}
          {withdrawals.map((entry) => {
            return (
              <WithdrawalQueueCard
                key={entry.id}
                amount={
                  privacyMode
                    ? "••••••••"
                    : Number(entry.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                }
                releaseAt={entry.releaseAt}
                status={entry.status}
                cancelling={cancellingWithdrawalIds.has(entry.id)}
                onCancel={entry.cancellable ? () => handleCancelWithdrawal(entry.id) : undefined}
                onInfo={() =>
                  showToast("Zero-fee withdrawals are sent to your wallet automatically after 24 hours at release-day NAV. No claim is needed. Processing may take a little longer.", {
                    variant: "info", sticky: true,
                  })
                }
              />
            );
          })}

          {frozenTotal > 0 && (
            <p className="px-0.5 font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
              {privacyMode
                ? "••••••••"
                : `${frozenTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} gUSDC frozen by pending withdrawals`}
            </p>
          )}

          {recentWithdrawals.length > 0 && (
            <div className="flex flex-col gap-2">
              <RecentWithdrawalsDivider />
              {recentWithdrawals.map((entry) => (
                <RecentWithdrawalRow
                  key={entry.id}
                  withdrawal={entry}
                  amount={
                    privacyMode
                      ? "••••••••"
                      : Number(entry.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                  }
                  onInfo={() =>
                    showToast(
                      entry.status === "COMPLETED"
                        ? "Withdrawal completed and funds were deposited in your wallet"
                        : entry.status === "CANCELLED"
                          ? "Withdrawal cancelled. Funds are available in your wallet"
                          : "Withdrawal did not complete. Please try again.",
                      { variant: entry.status === "COMPLETED" || entry.status === "CANCELLED" ? "confirm" : "error" },
                    )
                  }
                />
              ))}
            </div>
          )}

          {/* ── The $GOAL row — Figma 2494:11034 / 11043 / 11015, via GoalBoostBanner ──
              Its own row, not a footer glued inside the LP card. It had only the gradient
              teaser state; all three are now rendered off holdings, and every one of them
              is a link to the $Goal tab rather than a CTA to buy. */}
          <GoalBoostBanner
            balance={heldGoalUnits}
            lockedBalance={lockedGoalUnits}
            boost={boostedYield.boost}
            boostUnavailableReason={boostedYield.boostUnavailableReason}
            masked={privacyMode}
            onOpenTokenTab={() => selectProfileTab("$Goal")}
          />

          {/* ── Active NAV — Figma 2761:5173 / 2748:5114 ──
              A card in its own right, lifted out of the Vault Health Dashboard it used to be
              nested inside. The headline sits ABOVE the plot per the design: the number is
              what the LP reads, the curve is the evidence for it. */}
          <section
            className="flex flex-col gap-[10px] rounded-[10px] border-[0.5px] border-[rgba(212,255,0,0.5)] bg-[#0B151F] p-3"
            aria-label="Active NAV"
          >
            {/* Title and pills share one line from ~360px up (2748:5116); on a narrower phone the
                pill row drops under the title whole instead of breaking into two rows. */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
                Active NAV
              </p>
              {/* §3.2: this selector is the NAV chart's own — deliberately NOT wired to the
                  Platform APR tile below, and it alone offers Real-time. */}
              <WindowSelector
                ariaLabel="NAV chart window"
                windows={NAV_WINDOWS}
                selected={navWindow}
                onSelect={(next) => setNavWindow(next)}
                labelFor={navPillLabel}
                size="sm"
                isDisabled={(window) =>
                  isNavWindowDisabled(window, platformApr.data?.windows)
                }
              />
            </div>

            {/* 2748:5129 — left-aligned, not centred, and to 3dp like the chart's pills. */}
            <div className="flex h-[29px] items-center gap-4 px-2">
              <p className="font-oxanium text-[20px] font-bold leading-9 text-[#00E676]">
                {privacyMode
                  ? "••••"
                  : selectedNavHeadline === null
                    ? "—"
                    : `$${formatNav(selectedNavHeadline)}`}
              </p>
              <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#D4FF00]">
                USDC/gUSDC
              </p>
            </div>

            <NavStepChart
              points={navCurve.points}
              masked={privacyMode}
              loading={navCurve.loading}
              unavailableReason={navCurve.unavailableReason}
              window={navWindow}
            />

            {/* 2751:5160. V1.3 removed the smoothing buffer, so this is now literally true
                and is the sentence that explains a NAV that can fall. */}
            <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
              NAV fluctuates in real time with the platform&apos;s actual gains and losses, no
              smoothing is applied.
            </p>

            {/* The "as of … (last settlement)" stamp is not repeated here: 2748:5114 ends the card
                on the caption, and the Platform APR tile below still carries the stamp (§3.3). */}
          </section>

          <RiskExposureCard
            data={riskExposure.data}
            loading={riskExposure.loading}
            unavailableReason={riskExposure.unavailableReason}
            masked={privacyMode}
            tier={protectionTier}
            onRetry={riskExposure.refresh}
          />

          {/* ── Vault Health Dashboard — Figma 2717:4513 ──
              Six tiles on one 2-column grid. LP Setup V1.7 §V / V2.5 Correction 1: Global TVL
              includes the player chip pool (gCash), so it is a custody headline only — Active
              TVL is the sole legitimate risk denominator, because a player can deposit without
              betting and inflate gCash at will, which would otherwise hand players control of
              the platform's own order-acceptance ceiling. Reserve health reads Retained Reserve
              alone, never the Platform Reserve's three-layer total. */}
          <section
            className="flex flex-col gap-[10px] rounded-[10px] border-[0.5px] border-[rgba(212,255,0,0.5)] bg-[#0B151F] p-3"
            aria-label="Vault health dashboard"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#D4FF00]">
                Vault Health Dashboard
              </p>
              <button
                type="button"
                onClick={() => showToast(VAULT_HEALTH_BASIS_NOTE, { variant: "info", sticky: true })}
                aria-label="What the vault health figures mean"
                className="relative shrink-0 text-[#9FBAD4] before:absolute before:-inset-2 before:content-['']"
              >
                <Info className="size-6" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-[10px]">
              <CapitalTile
                label="Global TVL"
                basis="display"
                value={displayWholeCurrency(vaultGlobalTvl)}
                title="Total Value Locked, including player chips — a custody headline, never a risk denominator."
              />
              <CapitalTile
                label="Active TVL"
                basis="risk"
                value={displayWholeCurrency(vaultCapital.activeTvlUsd)}
                title="Risk capital, excluding player chips. The only figure the reserve cap is measured against."
              />
              <CapitalTile
                label="LP Equity Value"
                value={displayWholeCurrency(vaultCapital.lpEquityUsd)}
                title="What LPs actually own."
              />
              <CapitalTile
                label="Retained Reserve"
                value={displayWholeCurrency(vaultCapital.reserveUsd)}
                title="Backstop for settlement losses."
              />
              <ReserveHealthTile
                reserveHealthPercent={reserveHealthPercent}
                tier={protectionTier}
                masked={privacyMode}
              />
              {/* §3.4: the Platform APR figure sits in the same grid as the capital it is
                  earned on, directly below the NAV curve that is its evidence. */}
              <PlatformAprTile
                apr={platformApr}
                selectedWindow={aprWindow}
                onSelectWindow={(next) => setAprWindow(next)}
                masked={privacyMode}
                onInfo={() => showToast(PLATFORM_APR_BASIS_NOTE, { variant: "info", sticky: true })}
              />
            </div>

            {vaultCapital.unavailableReason && (
              <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
                {vaultCapital.unavailableReason}
              </p>
            )}
          </section>

          {/* §XII's Real Yield track is the NAV curve AND the dividend records — the curve is
              silent about Line ② because dividends pay to the wallet, never into the share
              price. No Figma node covers either card; they close the tab. The Est. Boosted
              Yield card is NOT repeated here: boosted yield is a $GOAL-lock product, so it
              lives on the $Goal tab only (designer note, Frame 21). */}
          <DividendRecordsCard
            data={dividendLedger.data}
            loading={dividendLedger.loading}
            unavailableReason={dividendLedger.unavailableReason}
            masked={privacyMode}
            gateOpen={vaultCapital.dividendGateOpen}
            reserveHealthPercent={reserveHealthPercent}
            onRetry={dividendLedger.refresh}
          />

        </div>
        </ErrorBoundary>
      )}

      {/* ── $GOAL TAB — the token, the veGOAL lock, and esGOAL rewards on one screen ── */}
      {activeTab === "$Goal" && (
        <ErrorBoundary
          resetKeys={[activeTab]}
          fallbackTitle="$Goal view couldn't load"
          fallbackHint="Token and staking data is temporarily unavailable. Other tabs still work."
        >
          <GoalSection
            privacyMode={privacyMode}
            onOpenHistory={() => setShowWalletHistory(true)}
            onAddLiquidity={() => setAddLiquidityOpen(true)}
            unpaidDividends={unpaidDividends}
            totalDividendsPaid={totalDividendsPaid}
          />
        </ErrorBoundary>
      )}

      {/* ── BETS TAB ── */}
      {activeTab === "Bets" && (
        <ErrorBoundary
          resetKeys={[activeTab]}
          fallbackTitle="Bets view couldn't load"
          fallbackHint="Bet history couldn't be rendered. Try switching tabs."
        >
        <div className="px-4">
          {/* Frame 526 (3043:2343) — the PnL pill and its history button, then the
              Profit / Loss chart, both sitting directly under the tab control. */}
          <div className="mb-6 flex flex-col gap-2">
            <TodayPnlRow
              todayPnl={todayPnl}
              masked={privacyMode}
              onHistory={() => setShowBetHistory(true)}
            />
            <ProfitLossChart
              history={pnlHistory}
              selectedWindow={pnlWindow}
              onSelectWindow={setPnlWindow}
              masked={privacyMode}
            />
          </div>

          {/* Filter row — Figma 2690:3319: one full-width unbordered row. */}
          <div className="mb-4">
            <BetFilterSelect<BetFilter> value={betFilter} onValueChange={setBetFilter} options={BET_FILTERS} />
          </div>

          {dataErrors.bets ? (
            <DataErrorRetry label="Unable to load your bets." onRetry={retryProfileData} />
          ) : (
            <div className="flex flex-col gap-4">
              <BetSectionHeading label="Active bets" count={activeBetsShown.total} tone="active" />
              {activeBetsShown.cards.length > 0 ? (
                <div className="flex flex-col gap-4">{activeBetsShown.cards}</div>
              ) : (
                <p className="py-6 text-center font-oxanium text-[12px] text-[#9FBAD4]">
                  No active bets
                </p>
              )}

              <BetSectionHeading label="Finished bets" tone="finished" />
              {finishedBetsShown.cards.length > 0 ? (
                <div className="flex flex-col gap-4">{finishedBetsShown.cards}</div>
              ) : (
                <p className="py-6 text-center font-oxanium text-[12px] text-[#9FBAD4]">
                  No finished bets
                </p>
              )}

              {(activeBetsShown.hidden > 0 || finishedBetsShown.hidden > 0) && (
                <button
                  type="button"
                  onClick={() => setShowBetHistory(true)}
                  className="w-full rounded-lg border border-[rgba(241,249,255,0.2)] bg-[rgba(241,249,255,0.07)] py-2.5 font-oxanium text-[12px] font-semibold text-[#F1F9FF]"
                >
                  View all {activeBetsShown.total + finishedBetsShown.total} bets
                </button>
              )}
            </div>
          )}
        </div>
        </ErrorBoundary>
      )}

      </div>

      {/* ── Sheets ── */}
      {depositUsdcOpen && copyAddress && (
        <DepositUsdcSheet
          onClose={() => setDepositUsdcOpen(false)}
          depositAddress={copyAddress}
          onCopy={() => showToast("Address copied", { variant: "info" })}
        />
      )}
      {withdrawUsdcOpen && (
        <WithdrawUsdcSheet
          onClose={() => setWithdrawUsdcOpen(false)}
          available={usdcBalance}
          onConfirm={() => {
            showToast("Withdrawal submitted", { variant: "confirm" });
            setWithdrawUsdcOpen(false);
            refreshWalletDataWithFollowups();
          }}
        />
      )}
      {addLiquidityOpen && (
        <AddLiquiditySheet
          onClose={() => setAddLiquidityOpen(false)}
          wallet={address}
          available={usdcBalance}
          nav={lpNavPrice}
          entryNav={entryNav.data?.entryNav}
          currentNav={currentNav.nav}
          pricingUnavailableReason={entryNav.unavailableReason}
          onConfirm={() => {
            showToast("Liquidity added — gUSDC minted", { variant: "confirm" });
            setAddLiquidityOpen(false);
            refreshWalletDataWithFollowups();
          }}
        />
      )}
      {withdrawLiquidityOpen && (
        <WithdrawLiquiditySheet
          onClose={() => setWithdrawLiquidityOpen(false)}
          availableShares={availableWithdrawBalance}
          availableSharesUnits={availableWithdrawUnits}
          readAvailableSharesUnits={readAvailableSharesUnits}
          nav={lpNavPrice}
          instantFeeRate={instantExitFee.data ? instantExitFee.data.feeBps / 10_000 : undefined}
          utilizationBps={instantExitFee.data ? instantExitFee.data.urBps : null}
          instantFeeUnavailableReason={instantExitFee.unavailableReason}
          onRefreshInstantFee={instantExitFee.refresh}
          tier1AwaitingBatch={tier1AwaitingBatch(withdrawTierPosition.data, withdrawLine3.data)}
          onConfirm={(_amount, channel) => {
            showToast(
              channel === "zero-fee"
                ? "Withdrawal queued — funds will be sent to your wallet automatically after 24 hours"
                : "Instant withdrawal confirmed",
              { variant: "confirm" },
            );
            setWithdrawLiquidityOpen(false);
            refreshWalletDataWithFollowups();
          }}
        />
      )}
      {questRewardsOpen && (
        <QuestRewardsSheet
          onClose={() => setQuestRewardsOpen(false)}
          onNotify={(email) => {
            if (email.includes("@")) {
              showToast("You're on the early access list — we'll be in touch", { variant: "confirm" });
              setQuestRewardsOpen(false);
            } else {
              showToast("Enter your email to get notified", { variant: "info" });
            }
          }}
        />
      )}
      <MatchPickerDrawer
        open={pickerMatches !== null}
        matches={pickerMatches ?? []}
        onOpenChange={(open) => {
          if (!open) setPickerMatches(null);
        }}
        onSelect={openTicketMatch}
      />
    </div>
  );
};

export default Profile;
