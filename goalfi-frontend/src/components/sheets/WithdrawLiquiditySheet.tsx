import { floorToCents, formatNav } from "@/lib/lpNav";
import { useLpWithdrawAuth } from "@/hooks/useLpWithdrawAuth";
import { useEffect, useRef, useState } from "react";
import { formatUnits } from "viem";
import { useScrollLock } from "@/hooks/useScrollLock";
import { X, Zap, Clock, Loader2, CheckCircle2, AlertTriangle, AlertCircle, Info, Unlock } from "lucide-react";
// Figma 710:4265 draws the instant-exit gear as Phosphor's GearSix, not lucide's Settings;
// the Figma library is built on Phosphor, so this is the same glyph the designer placed.
import { GearSix } from "@phosphor-icons/react";
import { describeContractError } from "@/lib/contractErrors";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { useEarlyUnlockPenaltyBps, useVeGoalPosition } from "@/hooks/useVeGoal";
import { useVestPositions } from "@/hooks/useEsGoal";
import { useRefreshStakingReads } from "@/hooks/useStakingReads";
import { decimalToUnits, feeToMaxFeeUnits, usdcToShareUnits } from "@/lib/lpWithdrawAuth";
import {
  delayedWithdrawLP, getInstantExitFee, instantWithdrawLP, RiskEngineHttpError,
} from "@/services/riskEngine";
import { previewAutoUnlock, withdrawalRatioBps } from "@/lib/autoUnlockPreview";
import { multiplierPointsBurned } from "@/lib/multiplierPoints";
import { bpsToPercent, formatTokenDisplay } from "@/lib/tokenAmount";
import { GOAL_DECIMALS } from "@/config/constants";
import { BeforeYouWithdrawScreen } from "@/components/sheets/BeforeYouWithdrawScreen";
import { hasWithdrawImpact, TIER1_WITHDRAW_NOTE, type WithdrawImpact } from "@/lib/withdrawImpact";
import { SlippageToleranceConfig } from "@/components/sheets/SlippageToleranceConfig";
import { DEFAULT_SLIPPAGE_BPS, formatSlippage } from "@/lib/slippage";
import { useInstantExitQuote } from "@/hooks/useDashboardRequirements";

interface WithdrawLiquiditySheetProps {
  onClose: () => void;
  availableShares: number;
  /** Live share price. `null`/undefined when the vault API is unreachable. */
  nav?: number | null;
  instantFeeRate?: number;
  /**
   * The exact withdrawable gUSDC in base units (6 decimals), from the profile's decimal string.
   * "Max" signs this verbatim: the float behind `availableShares` can sit a hair off the balance.
   */
  availableSharesUnits?: bigint;
  /**
   * The unfrozen gUSDC the LP holds right now, read from the chain, in base units. Preferred over
   * `availableSharesUnits` at submit: risk-engine reports `availableBalance` with `toFixed(2)`, so
   * 35.375982 arrives as "35.38" and a Max signed from it is refused as exceeding the balance.
   */
  readAvailableSharesUnits?: () => Promise<bigint>;
  /** Pool utilization ratio in bps, from the same `/vault/instant-exit-fee` read as the fee. */
  utilizationBps?: number | null;
  instantFeeUnavailableReason?: string | null;
  /**
   * Re-reads `/vault/instant-exit-fee` behind `instantFeeRate`. Called when the sheet opens and
   * whenever submit finds the live fee above the previewed one, so the fee and "You Receive"
   * the LP agrees to are never the page-load figure of a pool that has since got busy.
   */
  onRefreshInstantFee?: () => void;
  /**
   * This wallet has deposited, Tier 1 has not been granted yet and the programme is producing
   * (see `tier1AwaitingBatch`). A withdrawal before the next batch can cost the award, so the
   * sheet says so — without an amount, because none has been decided.
   */
  tier1AwaitingBatch?: boolean;
  onConfirm?: (
    amount: number,
    channel: "instant" | "zero-fee",
    details?: { status?: string; id?: string; releaseAt?: string },
  ) => void;
}

/** `value` as field text, floored to 6 decimals so it never reads above the real balance. */
function floorForField(value: number): string {
  return (Math.floor(value * 1_000_000 + 1e-6) / 1_000_000).toFixed(6).replace(/\.?0+$/, "");
}

/**
 * The gUSDC base units to sign for an amount typed in the USDC field.
 *
 * The field is USDC, but since vault v2 the signed `amount` is gUSDC shares, which the vault
 * prices at the NAV when it runs. A full exit signs the exact available balance rather than a
 * converted float, so nothing is left behind and nothing over-asks.
 */
function resolveWithdrawUnits(
  numAmount: number,
  cap: number,
  nav: number | null,
  availableUnits: bigint,
  maxSelected: boolean,
): bigint {
  if (maxSelected || Math.abs(numAmount - cap) < 0.000001) return availableUnits;
  const units = nav ? usdcToShareUnits(numAmount, nav) : usdcToShareUnits(numAmount, 1);
  return units > availableUnits ? availableUnits : units;
}

/**
 * The instant-exit fee the sheet previewed, in USDC base units, plus one unit of rounding
 * tolerance — the most the LP agreed to pay. `null` when no fee rate was shown.
 */
function previewFeeToUnits(assetsUsdc: number, feeRate: number | null): bigint | null {
  if (feeRate === null || !Number.isFinite(assetsUsdc) || assetsUsdc <= 0) return null;
  return decimalToUnits((assetsUsdc * feeRate).toFixed(6)) + 1n;
}

const PREVIEW_TONE = {
  default: "text-[#F1F9FF]",
  penalty: "text-[#FF9500]",
  highlight: "text-[#D4FF00]",
} as const;

/** One label/value line in the auto-unlock preview. */
const PreviewRow = ({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: keyof typeof PREVIEW_TONE;
}) => (
  <div className="flex items-center justify-between gap-3">
    <span className="font-oxanium text-[11px] font-normal leading-4 text-[#9FBAD4]">{label}</span>
    <span className={`font-oxanium text-[12px] font-semibold leading-4 ${PREVIEW_TONE[tone]}`}>{value}</span>
  </div>
);

export const WithdrawLiquiditySheet = ({
  onClose,
  availableShares,
  nav,
  instantFeeRate,
  availableSharesUnits,
  readAvailableSharesUnits,
  utilizationBps,
  instantFeeUnavailableReason,
  onRefreshInstantFee,
  tier1AwaitingBatch,
  onConfirm,
}: WithdrawLiquiditySheetProps) => {
  // Mounted only while the sheet should be visible, so the lock is unconditional.
  useScrollLock(true);

  // Profile reads the fee once on mount; the pool can have filled up since. Re-read on open only.
  useEffect(() => {
    onRefreshInstantFee?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { address } = useEffectiveUser();
  const signWithdrawal = useLpWithdrawAuth();
  const [amount, setAmount] = useState("");
  // Set by the Max button, cleared by any typing. The field can only show a rounded USDC
  // figure, so this flag — not the text — says the LP asked for the whole balance.
  const [maxSelected, setMaxSelected] = useState(false);
  const [channel, setChannel] = useState<"instant" | "zero-fee" | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Synchronous twin of `isSubmitting`: two taps landing before React re-renders both see
  // the state as false, so the in-flight check has to live in a ref.
  const submittingRef = useRef(false);
  const [instantSuccess, setInstantSuccess] = useState(false);
  const [showChannelHelp, setShowChannelHelp] = useState(false);
  // The instant exit's slippage tolerance, behind the gear in the badge row (Figma
  // 710:4265 opens 710:4264). It is the LP's floor request, not the vault's fee.
  const [slippageBps, setSlippageBps] = useState(DEFAULT_SLIPPAGE_BPS);
  const [showSlippageConfig, setShowSlippageConfig] = useState(false);
  // The irreversible costs get their own confirmation step rather than a checkbox per
  // consequence — see BeforeYouWithdrawScreen.
  const [showImpact, setShowImpact] = useState(false);

  // Withdrawing LP principal auto-unlocks a proportional slice of the wallet's veGOAL
  // lock and burns the early-unlock penalty on it. The user can't opt out, so the
  // sheet has to quote it before they confirm.
  const { lock, isLoading: lockLoading, isError: lockReadFailed } = useVeGoalPosition(address);
  const { data: penaltyBpsRaw, isLoading: penaltyLoading } = useEarlyUnlockPenaltyBps();
  const refreshStakingReads = useRefreshStakingReads();

  // §10.3 "golden handcuffs": the vault calls `EsGoalVester.onPrincipalWithdrawn` on every
  // principal exit, which closes each still-vesting CRISIS position and burns its whole
  // unclaimed balance — 100%, not a proportional slice, and the same for a $1 withdrawal as
  // for a full exit. Nothing in the flow can undo it, so the amount at stake is quoted here.
  const {
    positions: vestPositions,
    isLoading: vestLoading,
    error: vestReadError,
  } = useVestPositions(address);
  // The warnings above are built from these three reads. While one is still in flight the
  // preview is empty, which `hasWithdrawImpact` reads as "nothing at stake" and would let
  // the exit sign without the confirmation step — so Confirm waits for them to settle.
  const impactReadsLoading = lockLoading || penaltyLoading || vestLoading;
  const impactReadsFailed = lockReadFailed || !!vestReadError;
  const crisisAtRisk = vestPositions.reduce(
    (sum, p) => (p.crisis && !p.closed ? sum + (p.esAmount - p.claimed) : sum),
    0n,
  );

  const numAmount = parseFloat(amount) || 0;
  // No invented NAV: this used to default to 1.25, so an unreachable vault API quoted a
  // payout the withdrawal would not deliver. Without a live share price we show "—".
  const hasNav = typeof nav === "number" && Number.isFinite(nav) && nav > 0;

  /**
   * The amount field is USDC — the sum the LP wants out — not gUSDC shares.
   *
   * The sheet used to label it "Amount (USDC)" while the unit chip, the Available figure
   * and every ratio below were share-denominated, so a withdrawal of $2 against 39.59
   * shares previewed as 5.05% of equity when the vault actually unlocked 4.97% (the true
   * USDC ratio, $2 of $40.19). Everything here is now USDC so the preview matches what
   * the vault does.
   */
  const equityUsdc = hasNav ? availableShares * nav : null;
  /** Shares the vault burns to release `numAmount` USDC. */
  const sharesBurned = hasNav && numAmount > 0 ? numAmount / nav : null;
  const dynamicFee = typeof instantFeeRate === "number" && Number.isFinite(instantFeeRate) ? instantFeeRate : null;
  const instantReceive = numAmount > 0 && dynamicFee !== null ? numAmount * (1 - dynamicFee) : null;
  // Two decimals, trailing zeros dropped: 0.25% must not read "0.3%" beside a receive line that
  // applied 0.25%, while 3.5% stays "3.5%".
  const feePercent = dynamicFee === null ? null : String(Number((dynamicFee * 100).toFixed(2)));
  // Named because the tile is no longer a <button> and so has to gate itself.
  const instantDisabled = isSubmitting || dynamicFee === null;
  const utilizationPercent =
    typeof utilizationBps === "number" && Number.isFinite(utilizationBps)
      ? Math.round(utilizationBps / 100)
      : null;

  /**
   * The engine's floor for this exit at the chosen tolerance.
   *
   * Quoted only for the instant channel and only once there are shares to quote — the
   * zero-fee channel settles at the NAV on release day, which is a different promise with
   * no slippage in it at all.
   *
   * `/vault/instant-exit-quote` is not deployed yet, so today this resolves to
   * `unavailableReason` and the floor renders as an em dash beside the tolerance the LP
   * picked. Deliberately: `numAmount x (1 - slippage)` would be OUR arithmetic wearing the
   * engine's authority, which is the exact mistake `GoalTradeSheet` documents at length.
   * And even once the quote ships, `POST /vault/instant-withdraw-lp` has no field for its
   * `quoteId` / `engineSignature`, so the tolerance stays advisory until the payload grows
   * one — the caption below says so instead of implying the floor is enforced.
   */
  const instantQuote = useInstantExitQuote(
    channel === "instant" ? sharesBurned : null,
    slippageBps,
    address,
  );
  const minAssetsOut =
    channel === "instant" && Number.isFinite(instantQuote.data?.minAssetsOut as number)
      ? (instantQuote.data as { minAssetsOut: number }).minAssetsOut
      : null;

  // Without a NAV the equity cap is unknowable, so fall back to the share count rather
  // than letting an unreachable API wave through a withdrawal larger than the position.
  const cap = equityUsdc ?? availableShares;
  const exceedsAvailable = numAmount > cap + 0.000001;

  // Multiplier Points now burn on BOTH exits — the delayed channel used to leave them intact,
  // so an LP could withdraw and keep every point. The burn is proportional to the slice of
  // equity taken out, the same ratio the vault hands VeGoalLock, so a partial exit keeps the
  // rest of the points rather than wiping the balance.
  const mpBurnRatioBps = exceedsAvailable ? 0 : withdrawalRatioBps(numAmount, cap);

  const autoUnlock = previewAutoUnlock({
    // Both sides are USDC now; `previewAutoUnlock` only takes their ratio.
    withdrawShares: exceedsAvailable ? 0 : numAmount,
    equityShares: cap,
    lock,
    penaltyBps: penaltyBpsRaw !== undefined ? Number(penaltyBpsRaw) : undefined,
  });

  // The engine grants Tier 1 at the batch only if the wallet still holds vault shares then
  // (risk-engine esgoal-distribution `stillAnLp`), so a partial withdrawal keeps the award
  // and only taking the whole position out costs it. A typed amount floored to cents leaves
  // dust behind; only Max (or an amount at the full cap) empties the position.
  const withdrawsEverything = maxSelected || (cap > 0 && numAmount >= cap - 0.000001);

  /** Everything this withdrawal destroys, as quoted on the confirmation step. */
  const impact: WithdrawImpact = {
    unlockedGoal: autoUnlock?.unlockedGoal ?? 0n,
    penaltyGoal: autoUnlock?.penaltyGoal ?? 0n,
    penaltyBps: autoUnlock?.effectivePenaltyBps ?? 0,
    mpsBurned: multiplierPointsBurned(lock, mpBurnRatioBps),
    crisisEsGoal: crisisAtRisk,
    tier1AtRisk: !!tier1AwaitingBatch && withdrawsEverything,
  };

  // A changed amount changes the numbers the user agreed to, so send them back through
  // the confirmation step rather than letting a stale acknowledgement carry over.
  useEffect(() => {
    setShowImpact(false);
  }, [amount, channel]);

  /** Validation shared by the confirm press and the confirmation step's Continue. */
  const blockingError = (): string | null => {
    if (!address) return "Connect wallet first.";
    if (exceedsAvailable) return "Amount exceeds your available balance.";
    if (impactReadsLoading) return "Still checking your veGOAL lock and rewards. Try again in a moment.";
    if (impactReadsFailed) {
      return "Couldn't check your veGOAL lock and rewards, so the withdrawal warning can't be shown. Try again in a moment.";
    }
    return null;
  };

  /**
   * Confirm in the sheet does not sign: when the exit carries irreversible costs it opens
   * the "Before you withdraw" step, which is where the acknowledgement lives.
   */
  const handleConfirm = () => {
    if (numAmount <= 0 || !channel) return;

    const problem = blockingError();
    if (problem) {
      setTxError(problem);
      return;
    }

    setTxError(null);
    if (hasWithdrawImpact(impact)) {
      setShowImpact(true);
      return;
    }
    void submitWithdrawal();
  };

  const submitWithdrawal = async () => {
    if (numAmount <= 0 || !channel) return;

    const problem = blockingError();
    // `blockingError` covers the missing address, but re-test it here so the payload
    // calls below see a narrowed type.
    if (problem || !address) {
      setTxError(problem ?? "Connect wallet first.");
      return;
    }

    if (submittingRef.current) return;
    submittingRef.current = true;

    setTxError(null);
    setInstantSuccess(false);
    setIsSubmitting(true);

    // A full exit is measured against the same USDC basis the field uses — against the
    // share count it would never trigger for a NAV above 1.
    let units: bigint;
    try {
      // Fresh from the chain: the profile's own figure is rounded to cents (see the prop).
      const limit =
        (await readAvailableSharesUnits?.()) ??
        availableSharesUnits ??
        decimalToUnits(availableShares.toFixed(6));
      units = resolveWithdrawUnits(numAmount, cap, hasNav ? nav : null, limit, maxSelected);
    } catch {
      setTxError("Couldn't read your gUSDC balance. Try again in a moment.");
      submittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    try {
      if (channel === "instant") {
        // The LP signs the most fee they accept, so quote it for these exact shares now.
        const quote = await getInstantExitFee(Number(formatUnits(units, 6)));
        if (typeof quote.feeAssets !== "number" || !Number.isFinite(quote.feeAssets)) {
          throw new Error("Couldn't quote the exit fee. Try again in a moment.");
        }
        // The preview is what the LP agreed to. Signing the fresh quote's fee when it is higher
        // would charge more than "You Receive" said, and with no 409 to catch it — the signed
        // maxFee would already cover it. Stop, show the new rate, and let them confirm again.
        //
        // Compared in USDC, not just bps: the rate can hold while the dollar fee does not, and
        // a quote with no `feeBps` used to skip the check entirely. The previewed fee is taken
        // on the larger of the typed amount and what the signed shares are worth (Max can sign
        // a hair more than the field shows), plus one base unit for rounding.
        const previewBps = dynamicFee === null ? null : Math.round(dynamicFee * 10_000);
        const previewFeeUnits = previewFeeToUnits(
          Math.max(numAmount, Number(formatUnits(units, 6)) * (hasNav ? nav : 1)),
          dynamicFee,
        );
        const quotedFeeUnits = feeToMaxFeeUnits(quote.feeAssets) - 1n;
        if (
          previewFeeUnits === null ||
          typeof quote.feeBps !== "number" ||
          !Number.isFinite(quote.feeBps) ||
          (previewBps !== null && quote.feeBps > previewBps) ||
          quotedFeeUnits > previewFeeUnits
        ) {
          onRefreshInstantFee?.();
          throw new Error(
            typeof quote.feeBps === "number" &&
              Number.isFinite(quote.feeBps) &&
              previewBps !== null &&
              quote.feeBps > previewBps
              ? `The exit fee rose to ${Number((quote.feeBps / 100).toFixed(2))}% while you confirmed. Check what you receive and confirm again.`
              : "The exit fee rose while you confirmed. Check what you receive and confirm again.",
          );
        }
        // Never sign a ceiling above the fee the LP was shown, whatever the fresh quote pads.
        const maxFee = feeToMaxFeeUnits(quote.feeAssets);
        await instantWithdrawLP(
          await signWithdrawal(
            address,
            "instant",
            units,
            maxFee < previewFeeUnits ? maxFee : previewFeeUnits,
          ),
        );

        // The vault executed now, so the auto-unlock has already shrunk the lock — drop the
        // cached lock/LP reads before the user can switch to the staking tab and read them.
        refreshStakingReads();
        setShowImpact(false);
        setInstantSuccess(true);
        onConfirm?.(numAmount, "instant");
        return;
      }

      const delayedResponse = await delayedWithdrawLP(await signWithdrawal(address, "delayed", units));

      setShowImpact(false);
      onConfirm?.(numAmount, "zero-fee", {
        status: delayedResponse?.status ?? "Queued",
        id: delayedResponse?.id,
        releaseAt: delayedResponse?.releaseAt,
      });
    } catch (err: unknown) {
      // 409: the fee rose above the maxFee that was signed and nothing moved, so ask again.
      if (err instanceof RiskEngineHttpError && err.status === 409) onRefreshInstantFee?.();
      const message =
        err instanceof RiskEngineHttpError && err.status === 409
          ? "The exit fee changed while you confirmed. Check the fee and confirm again."
          : describeContractError(err, "Transaction failed");
      setTxError(message);
      // A dropped connection or timeout does not mean the request failed server-side: it may
      // have executed. Re-read the position so the screen shows the real state, not a stale one.
      // A 5xx from the engine's own redeem pipeline can also land after the chain moved.
      if (!(err instanceof RiskEngineHttpError) || err.status >= 500) refreshStakingReads();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (showImpact && channel) {
    return (
      <BeforeYouWithdrawScreen
        impact={impact}
        // The instant channel applies the costs in the same transaction; the queue defers
        // them to release, and cancelling before then leaves the position whole.
        timing={channel === "instant" ? "now" : "on-release"}
        onBack={() => setShowImpact(false)}
        onCancel={onClose}
        onContinue={() => void submitWithdrawal()}
        isSubmitting={isSubmitting}
        error={txError}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain touch-none"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60" />
      <div
        className="relative w-full max-w-[430px] rounded-t-[14px] border-t-2 border-[#D4FF00] bg-[#071019] animate-slide-up overflow-y-auto touch-auto overscroll-contain"
        style={{ maxHeight: "90dvh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[18px]">
          {/* Header */}
          <div className="flex items-start justify-between">
            <h2 className="font-oxanium text-[20px] font-bold leading-[36px] text-[#D4FF00]">
              Withdraw Liquidity
            </h2>
            <button
              onClick={onClose}
              className="relative flex size-7 items-center justify-center rounded-[14px] bg-[rgba(241,249,255,0.07)] before:absolute before:-inset-2 before:content-['']"
            >
              <X className="size-3.5 text-[#9FBAD4]" />
            </button>
          </div>

          {/* Divider */}
          <div className="mt-3 mb-4 h-px bg-[rgba(241,249,255,0.07)]" />

          {/* Content */}
          <div className="flex flex-col items-center gap-8">
            <div className="flex w-full flex-col items-center gap-6">
              {/* Amount Input */}
              <div className="flex w-full flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]">
                    Amount (USDC)
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                      Available:
                    </span>
                    <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#D4FF00]">
                      ${(equityUsdc === null ? availableShares : floorToCents(equityUsdc)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
                      {equityUsdc === null ? "gUSDC" : "USDC"}
                    </span>
                  </div>
                </div>
                <div className="flex h-[60px] items-center justify-between rounded-lg border border-[rgba(212,255,0,0.5)] bg-transparent px-3 shadow-[0_0_12px_rgba(57,255,20,0.05)]">
                  <div className="flex flex-1 items-center gap-1 overflow-hidden py-3.5">
                    <span className="font-oxanium text-[20px] font-normal leading-9 text-[#9FBAD4]">
                      $
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) => {
                        setTxError(null);
                        setMaxSelected(false);
                        setAmount(e.target.value);
                      }}
                      placeholder="0.00"
                      className="amount-input min-w-0 flex-1 bg-transparent font-oxanium text-[24px] font-bold leading-9 text-[#F1F9FF] outline-none placeholder:text-[#F1F9FF]/25"
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-oxanium text-[12px] font-semibold text-[#D4FF00]">
                      USDC
                    </span>
                    <button
                      onClick={() => {
                        // Rounded DOWN: the nearest cent can sit above the balance, and the
                        // "exceeds your available balance" guard then rejects Max itself.
                        setTxError(null);
                        setMaxSelected(true);
                        setAmount(floorForField(cap));
                      }}
                      disabled={isSubmitting}
                      className="rounded bg-[rgba(0,230,118,0.1)] border border-[rgba(0,230,118,0.5)] px-2 py-1 font-oxanium text-[12px] font-semibold text-[#00E676] disabled:opacity-40"
                    >
                      Max
                    </button>
                  </div>
                </div>
                {/* True Value (Figma 699:3757). Always on, not gated behind a typed amount —
                    it is the row that tells the LP what the shares this request burns are
                    actually worth, and the NAV it is priced at is worth reading before the
                    amount is chosen. The field is USDC, so the shares burned is the part
                    that is not already on screen; it is quoted alongside the value. */}
                <div className="flex flex-wrap items-center gap-x-1.5">
                  <span className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                    True Value:
                  </span>
                  <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#D4FF00]">
                    $
                    {numAmount > 0
                      ? numAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                      : " —"}
                  </span>
                  <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#9FBAD4]">
                    at {hasNav ? formatNav(nav) : "—"} USDC/gUSDC
                  </span>
                  {sharesBurned !== null && (
                    <span className="font-oxanium text-[12px] font-semibold leading-4 text-[#9FBAD4]">
                      (burns{" "}
                      {sharesBurned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
                      gUSDC)
                    </span>
                  )}
                </div>
              </div>

              {/* Channel Selection */}
              <div
                role="radiogroup"
                aria-labelledby="withdraw-channel-heading"
                className="flex w-full flex-col gap-2"
              >
                {/* Figma 912:7465 pairs the heading with an (i). The two channels differ in
                    when they price and what they cost, which is more than the cards can
                    carry, so the explanation lives behind the disclosure. */}
                <div className="flex w-full items-center justify-between">
                  <p
                    id="withdraw-channel-heading"
                    className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#9FBAD4]"
                  >
                    Select Withdrawal Channel
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowChannelHelp((open) => !open)}
                    aria-expanded={showChannelHelp}
                    aria-label="How the withdrawal channels differ"
                    className="relative shrink-0 before:absolute before:-inset-2 before:content-['']"
                  >
                    <Info className="size-[24px] text-[#9FBAD4]" />
                  </button>
                </div>

                {showChannelHelp && (
                  <p className="font-oxanium text-[10px] font-normal leading-[14px] tracking-[0.2px] text-[#9FBAD4]">
                    Instant pays out now and charges a utilization-based exit fee that goes to
                    the LPs who stay. Zero fee locks your shares for 24 hours and settles at the
                    NAV on release day with no fee. Either channel burns your Multiplier Points.
                  </p>
                )}

                {/* Instant Channel.
                    A div with `role="radio"` rather than a <button>, because the gear that
                    opens the slippage config (Figma 707:4203 / 710:4265) sits INSIDE this
                    tile and a button cannot nest a button. The two channel tiles are a
                    radio group in fact as well as in name — they were previously two
                    unrelated buttons with no group semantics at all. */}
                <div
                  role="radio"
                  aria-checked={channel === "instant"}
                  aria-label="Instant withdrawal channel"
                  tabIndex={instantDisabled ? -1 : 0}
                  onClick={() => !instantDisabled && setChannel("instant")}
                  onKeyDown={(event) => {
                    if (instantDisabled) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setChannel("instant");
                    }
                  }}
                  className={`w-full cursor-pointer rounded-lg p-3 text-left transition ${
                    instantDisabled ? "cursor-default opacity-40" : ""
                  } ${
                    channel === "instant"
                      ? "border border-[rgba(255,149,0,0.5)] bg-[rgba(255,149,0,0.1)]"
                      : "border border-[rgba(241,249,255,0.2)] bg-[#0B151F]"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex flex-1 flex-col gap-1.5">
                      {/* Badge row (Figma 710:4270). The utilization sits opposite the badge
                          because it is what sets the fee below it — `urBps` from the same
                          `/vault/instant-exit-fee` payload, so the two always agree. */}
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center gap-1 rounded border border-[#FF9500] bg-[rgba(255,149,0,0.1)] px-[5px] py-[2px]">
                            <Zap className="size-4 text-[#FF9500]" />
                            <span className="font-oxanium text-[10px] font-bold tracking-[0.72px] text-[#FF9500]">
                              INSTANT
                            </span>
                          </div>
                          {/* Figma 710:4265 — a 20px overlay/white-7 chip around a 16px
                              GearSix. It was drawn here from the start but was inert, and
                              being inside the tile it just re-selected the channel. */}
                          <button
                            type="button"
                            onClick={(event) => {
                              // Without this the tile's own handler swallows the tap and the
                              // panel opens only as a side effect of selecting the channel.
                              event.stopPropagation();
                              setShowSlippageConfig((open) => !open);
                            }}
                            aria-expanded={showSlippageConfig}
                            aria-label="Configure slippage tolerance"
                            className="flex size-5 items-center justify-center overflow-hidden rounded-[4px] bg-[rgba(241,249,255,0.07)]"
                          >
                            <GearSix className="size-4 text-[#9FBAD4]" />
                          </button>
                        </div>
                        <p className="pr-2 font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                          Pool Utilization{" "}
                          <span className="font-semibold text-[#F1F9FF]">
                            {utilizationPercent === null ? "—" : `${utilizationPercent}%`}
                          </span>
                        </p>
                      </div>

                      {/* Stats row */}
                      <div className="flex items-start justify-between">
                        <div className="flex flex-col items-start justify-center px-1">
                          <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
                            Dynamic Exit Fee
                          </p>
                          <p className="font-oxanium text-[20px] font-bold leading-9 text-[#FF9500]">
                            {feePercent === null ? "—" : `${feePercent}%`}
                          </p>
                        </div>
                        <div className="flex flex-col items-start justify-center px-1">
                          <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
                            You Receive
                          </p>
                          {numAmount > 0 && channel === "instant" && instantReceive !== null ? (
                            <p className="font-oxanium text-[20px] font-bold leading-9 text-[#F1F9FF]">
                              $ {instantReceive.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                          ) : (
                            <div>
                              {/* The dash alone does not say why there is no figure. Figma
                                  698:3636 answers it on both cards, not only the zero-fee one. */}
                              <p className="font-oxanium text-[20px] font-bold leading-9 text-[#F1F9FF]">
                                —
                              </p>
                              <p className="font-oxanium text-[10px] font-normal leading-3 text-[#9FBAD4]">
                                Select to calculate
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                        {dynamicFee === null
                          ? instantFeeUnavailableReason ?? "Live dynamic fee unavailable; use the zero-fee channel."
                          : "Fee goes directly to remaining LPs — no middlemen."}
                      </p>

                      {/* The tolerance and what it actually buys. Two separate facts, and
                          the second one is usually a blank today — see `instantQuote`. */}
                      {channel === "instant" && (
                        <div>
                          <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                            Min. received at {formatSlippage(slippageBps)} slippage{" "}
                            <span className="font-semibold text-[#F1F9FF]">
                              {minAssetsOut === null
                                ? "—"
                                : `$ ${minAssetsOut.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                            </span>
                          </p>
                          {minAssetsOut === null && !instantQuote.loading && (
                            <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]/70">
                              {instantQuote.unavailableReason ??
                                "No floor quoted for this amount yet."}
                            </p>
                          )}
                          {minAssetsOut !== null && (
                            <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]/70">
                              Quoted by the engine. The withdrawal call cannot carry the quote
                              yet, so this floor is indicative, not enforced on-chain.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Radio */}
                    <div className="ml-2 mt-1 flex size-5 shrink-0 items-center justify-center">
                      <div
                        className={`size-4 rounded-full border-2 ${
                          channel === "instant"
                            ? "border-[#00E676] bg-[#00E676]"
                            : "border-[rgba(241,249,255,0.2)]"
                        }`}
                      >
                        {channel === "instant" && (
                          <div className="flex size-full items-center justify-center">
                            <div className="size-1.5 rounded-full bg-[#071019]" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Figma 710:4264 — opened by the gear above, and placed under the tile it
                    belongs to rather than in a modal, so the floor it changes stays on
                    screen while the LP changes it. */}
                {showSlippageConfig && (
                  <SlippageToleranceConfig valueBps={slippageBps} onChange={setSlippageBps} />
                )}

                {/* Zero Fee Channel */}
                <button
                  role="radio"
                  aria-checked={channel === "zero-fee"}
                  onClick={() => setChannel("zero-fee")}
                  disabled={isSubmitting}
                  className={`w-full rounded-lg p-3 text-left transition disabled:opacity-40 ${
                    channel === "zero-fee"
                      ? "border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)]"
                      : "border border-[rgba(241,249,255,0.2)] bg-[#0B151F]"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex flex-1 flex-col gap-1.5">
                      {/* Badge */}
                      <div className="flex items-center gap-1 rounded border border-[#00E676] bg-[rgba(0,230,118,0.1)] px-[5px] py-[2px] w-fit">
                        <Clock className="size-4 text-[#00E676]" />
                        <span className="font-oxanium text-[10px] font-bold tracking-[0.72px] text-[#00E676]">
                          ZERO FEE
                        </span>
                      </div>

                      {/* Stats row */}
                      <div className="flex items-start justify-between">
                        <div className="flex flex-col items-start justify-center px-1">
                          <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
                            Exit Fee
                          </p>
                          <p className="font-oxanium text-[20px] font-bold leading-9 text-[#00E676]">
                            0%
                          </p>
                        </div>
                        <div className="flex flex-col items-start justify-center px-1">
                          <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#F1F9FF]">
                            You Receive
                          </p>
                          {numAmount > 0 && channel === "zero-fee" ? (
                            <p className="font-oxanium text-[20px] font-bold leading-9 text-[#F1F9FF]">
                              $ {numAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                          ) : (
                            <div>
                              {/* Same glyph and type scale as the Instant card's placeholder
                                  directly above it — the two "You Receive" fields sit side by
                                  side, and this one used a 10px hyphen against a 20px em-dash. */}
                              <p className="font-oxanium text-[20px] font-bold leading-9 text-[#F1F9FF]">
                                —
                              </p>
                              <p className="font-oxanium text-[10px] font-normal leading-3 text-[#9FBAD4]">
                                Select to calculate
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <p className="font-oxanium text-[10px] font-semibold leading-[10px] text-[#F1F9FF]">
                          Lock shares for 24 hours.
                        </p>
                        <p className="font-oxanium text-[10px] font-normal leading-3 tracking-[0.2px] text-[#9FBAD4]">
                          Funds are sent to your wallet automatically after 24 hours
                          at release-day NAV, with zero exit fees. No claim needed.
                        </p>
                      </div>
                    </div>

                    {/* Radio */}
                    <div className="ml-2 mt-1 flex size-5 shrink-0 items-center justify-center">
                      <div
                        className={`size-4 rounded-full border-2 ${
                          channel === "zero-fee"
                            ? "border-[#00E676] bg-[#00E676]"
                            : "border-[rgba(241,249,255,0.2)]"
                        }`}
                      >
                        {channel === "zero-fee" && (
                          <div className="flex size-full items-center justify-center">
                            <div className="size-1.5 rounded-full bg-[#071019]" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* veGOAL auto-unlock — real numbers, acknowledged before confirm */}
            {autoUnlock && (
              <div className="flex w-full flex-col gap-2.5 rounded-[10px] border border-[#FF9500] bg-[rgba(255,149,0,0.08)] px-3.5 py-3">
                <div className="flex items-center gap-2">
                  <Unlock className="size-4 shrink-0 text-[#FF9500]" />
                  <p className="font-oxanium text-[12px] font-bold uppercase tracking-[0.6px] text-[#FF9500]">
                    This also unlocks your veGOAL
                  </p>
                </div>

                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                  {autoUnlock.isFullUnlock
                    ? "Withdrawing your full LP balance unlocks your entire veGOAL lock"
                    : `Withdrawing ${bpsToPercent(autoUnlock.ratioBps)} of your LP equity unlocks the same share of your veGOAL lock`}
                  {autoUnlock.penaltyGoal > 0n ? " early" : ""}
                  {/* Only the instant channel unlocks now. A queued withdrawal defers the
                      unlock to release, and cancelling before then leaves the lock whole —
                      verified on Base Sepolia, where queueing left a 100 $GOAL lock intact
                      and the cancel took no penalty. Saying "same transaction" for both
                      told a queuing LP they had already paid a penalty they had not. */}
                  {channel === "zero-fee"
                    ? " — when the withdrawal is released in 24h, not now. Cancel before then and your lock is untouched."
                    : " — automatically, in the same transaction."}
                </p>

                <div className="flex flex-col gap-1.5 rounded-[8px] bg-[rgba(7,16,25,0.6)] px-3 py-2.5">
                  <PreviewRow
                    label="$GOAL unlocked"
                    value={`${formatTokenDisplay(autoUnlock.unlockedGoal, GOAL_DECIMALS)} $GOAL`}
                  />
                  <PreviewRow
                    label={`Early-unlock penalty (${bpsToPercent(autoUnlock.effectivePenaltyBps)})`}
                    value={`− ${formatTokenDisplay(autoUnlock.penaltyGoal, GOAL_DECIMALS)} $GOAL`}
                    tone="penalty"
                  />
                  <PreviewRow
                    label="You keep"
                    value={`${formatTokenDisplay(autoUnlock.returnedGoal, GOAL_DECIMALS)} $GOAL`}
                    tone="highlight"
                  />
                  <PreviewRow
                    label="Voting weight lost"
                    value={`− ${formatTokenDisplay(autoUnlock.veLost, GOAL_DECIMALS)} veGOAL`}
                    tone="penalty"
                  />
                </div>
              </div>
            )}

            {/* §10.3 crisis-subsidy wipe — a total loss, so it gets its own acknowledgement */}
            {crisisAtRisk > 0n && (
              <div className="flex w-full flex-col gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
                  <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                    <span className="font-semibold">Crisis subsidy wipe:</span> you have{" "}
                    <span className="font-semibold text-[#EA1955]">
                      {formatTokenDisplay(crisisAtRisk, GOAL_DECIMALS)} esGOAL
                    </span>{" "}
                    still vesting from crisis rescue. Withdrawing any principal — any amount,
                    either channel — burns <span className="font-semibold text-[#EA1955]">100%</span>{" "}
                    of it permanently. Claim what has already vested first; the rest cannot be
                    recovered.
                  </p>
                </div>
              </div>
            )}

            {/* §9.1.2: Tier 1 is granted at the weekly batch only if some deposit is still
                there. No amount — the batch, not this sheet, decides whether one is paid. */}
            {impact.tier1AtRisk && (
              <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(255,149,0,0.1)] px-3.5 py-3">
                <Info className="mt-0.5 size-[15px] shrink-0 text-[#FF9500]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                  {TIER1_WITHDRAW_NOTE}
                </p>
              </div>
            )}

            {/* Loyalty Penalty Warning (Figma 698:3638): a tinted crimson panel with no
                stroke, so it reads as a standing condition of withdrawing rather than as an
                error the user has just triggered. */}
            <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(234,25,85,0.1)] px-3.5 py-3">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#EA1955]" />
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#F1F9FF]">
                <span className="font-semibold">Loyalty Penalty:</span>{" "}
                {mpBurnRatioBps >= 10000 ? (
                  <>
                    Withdrawing your full balance burns{" "}
                    <span className="font-semibold text-[#EA1955]">all</span> of your
                    accumulated Multiplier Points (MPs).
                  </>
                ) : mpBurnRatioBps > 0 ? (
                  <>
                    This withdrawal burns{" "}
                    <span className="font-semibold text-[#EA1955]">
                      {bpsToPercent(mpBurnRatioBps)}
                    </span>{" "}
                    of your accumulated Multiplier Points (MPs) — the same share of your
                    equity you are taking out.
                  </>
                ) : (
                  <>
                    Withdrawing burns a proportional share of your accumulated Multiplier
                    Points (MPs) — withdraw half your equity, lose half your points.
                  </>
                )}{" "}
                This applies to both instant and zero-fee withdrawals.
              </p>
            </div>

            {/* Error */}
            {(txError ?? (exceedsAvailable && numAmount > 0 ? "Amount exceeds your available balance." : null)) && (
              <div role="alert" className="flex w-full items-start gap-2.5 rounded-[10px] border border-[#EA1955] bg-[#0B151F] px-3.5 py-3">
                <AlertTriangle className="mt-0.5 size-[15px] shrink-0 text-[#EA1955]" />
                <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#EA1955]">
                  {txError ?? "Amount exceeds your available balance."}
                </p>
              </div>
            )}

            {/* Instant success */}
            {instantSuccess && (
              <div className="flex w-full items-center gap-2.5 rounded-[10px] border border-[#00E676] bg-[rgba(0,230,118,0.08)] px-3.5 py-3">
                <CheckCircle2 className="size-[15px] shrink-0 text-[#00E676]" />
                <p className="font-oxanium text-[12px] font-semibold leading-[18px] text-[#00E676]">
                  Instant withdrawal confirmed!
                </p>
              </div>
            )}

            {/* Buttons */}
            <div className="flex w-full flex-col gap-3">
              <button
                onClick={handleConfirm}
                disabled={numAmount <= 0 || !channel || isSubmitting || exceedsAvailable || impactReadsLoading || (channel === "instant" && dynamicFee === null)}
                className={`h-[54px] w-full rounded-[10px] font-oxanium text-[16px] font-bold leading-6 transition flex items-center justify-center gap-2 ${
                  numAmount > 0 && channel && !isSubmitting && !exceedsAvailable && !impactReadsLoading && (channel !== "instant" || dynamicFee !== null)
                    ? "bg-[#00E676] text-[#071019] shadow-[0_0_2px_rgba(0,230,118,0.6),0_0_4px_rgba(0,230,118,0.4)]"
                    : "bg-[#4F545F] text-[#0B151F] cursor-not-allowed"
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-5 animate-spin" />
                    Submitting…
                  </>
                ) : channel === "zero-fee" ? (
                  "Queue Withdrawal"
                ) : (
                  "Confirm Withdrawal"
                )}
              </button>

              <button
                onClick={onClose}
                disabled={isSubmitting}
                className="w-full rounded-[10px] border border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.1)] py-[15px] font-oxanium text-[16px] font-bold leading-6 text-[#00E676] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
