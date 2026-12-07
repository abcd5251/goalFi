import { describeContractError } from "@/lib/contractErrors";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatUnits } from "viem";
import { usePublicClient } from "wagmi";
import { AlertCircle, Loader2 } from "lucide-react";
import { getGoalQuote, getGoalSwapTx } from "@/services/riskEngine";
import { QuoteMovedError, useGoalTrade } from "@/hooks/useGoalTrade";
import { useGoalPrice } from "@/hooks/useGoalPrice";
import { useEffectiveUser } from "@/hooks/useVaultWrites";
import { quotePoolOutput } from "@/lib/uniswapQuoter";
import { computePriceImpact, slippageCoversImpact, type PriceImpact } from "@/lib/priceImpact";
import { DEFAULT_SLIPPAGE_BPS, MAX_PRESET_SLIPPAGE_BPS, formatSlippage } from "@/lib/slippage";
import {
  AmountField,
  GoalSheet,
  SheetCancelButton,
  SheetDivider,
  SheetPrimaryButton,
} from "@/components/sheets/goalSheetUi";
import { SlippageToleranceConfig } from "@/components/sheets/SlippageToleranceConfig";
import { GOAL_ADDRESS, GOAL_DECIMALS, USDC_DECIMALS } from "@/config/constants";

/**
 * Buy $Goal (Figma 2374:10215) and Sell $Goal (Figma 2375:10290).
 *
 * One component for both sides: the two frames are identical apart from the top edge
 * (green / `brand/red`), the token either side of the rate line, and the colour of the
 * "You will receive" figure. Everything else — chrome, amount field, buttons — comes from
 * `goalSheetUi`, which already draws the $Goal tab's sheet furniture to the same spec.
 */

/**
 * The quote the sheet displays.
 *
 * `minimumOut` is the router's own floor, taken from `/vault/goal-swap-tx` — the exact
 * `amountOutMinimum` the swap will carry. The sheet used to print `expectedOut × 0.97`, a
 * number no contract had agreed to and which did not match what the trade actually enforced.
 * Without a connected wallet the engine cannot build a swap (it needs a recipient), so we fall
 * back to the indicative `/vault/goal-quote` and say so by leaving the floor unknown.
 *
 * `impact` is the gap between that quote and what Uniswap's quoter says the pool will really
 * pay. The engine prices linearly, so on a thin pool the two diverge sharply with size — and
 * the divergence is both what the user loses and why the swap would revert. Null means the
 * quoter could not be reached, which reads as unknown, not as zero.
 */
type TradeQuote = {
  expectedOut: number;
  minimumOut: number | null;
  /** The engine's floor in base units, handed back at submit to detect a moved price. */
  minimumOutRaw?: bigint;
  slippageBps: number | null;
  /** Pool fee in basis points, normalised from either endpoint's units. */
  poolFeeBps: number | null;
  poolOut: number | null;
  impact: PriceImpact | null;
};

/**
 * The three graded states the design draws for the price-impact readout, plus the unknown
 * one it does not: a quoter we could not reach must not borrow the green of a good trade.
 */
const IMPACT_TEXT = {
  unknown: "text-[#9FBAD4]",
  none: "text-[#00E676]",
  caution: "text-[#FF9500]",
  high: "text-[#FF9500]",
  // Figma still binds `feedback/loss` (#DA352D); that token was retired for brand
  // red (2191:2333), so the severe grade takes #EA1955 like every other loss.
  severe: "text-[#EA1955]",
} as const;

/** Warning-banner chrome, keyed to the same grading. */
const IMPACT_BANNER = {
  caution: { border: "rgba(255,149,0,0.35)", background: "rgba(255,149,0,0.08)" },
  high: { border: "rgba(255,149,0,0.45)", background: "rgba(255,149,0,0.12)" },
  severe: { border: "rgba(234,25,85,0.45)", background: "rgba(234,25,85,0.12)" },
} as const;

const formatAmount = (value: number, maximumFractionDigits = 2) =>
  value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits });

export function GoalTradeSheet({
  side,
  available,
  onClose,
  onConfirmed,
}: {
  side: "buy" | "sell";
  available: number;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const { address } = useEffectiveUser();
  const publicClient = usePublicClient();
  // Held in a ref, and deliberately NOT a dependency of the quote effect below. The client
  // is only read when a quote is already being fetched, and a new object identity from
  // wagmi would otherwise cancel the in-flight quote and restart the debounce on every
  // render — which parks the sheet on "Getting live quote…" and re-hits the pool each time.
  const publicClientRef = useRef(publicClient);
  publicClientRef.current = publicClient;
  const [amount, setAmount] = useState("");
  const [slippageBps, setSlippageBps] = useState<number>(DEFAULT_SLIPPAGE_BPS);
  const [quote, setQuote] = useState<TradeQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Bumped to force a fresh quote when the price moved under an open sheet.
  const [refreshNonce, setRefreshNonce] = useState(0);
  const trade = useGoalTrade();
  const goalPrice = useGoalPrice();
  const numericAmount = Number(amount);
  const overBalance = Number.isFinite(numericAmount) && numericAmount > available;
  const validAmount = Number.isFinite(numericAmount) && numericAmount > 0 && !overBalance;
  const isBuy = side === "buy";
  const inputToken = isBuy ? "USDC" : "$Goal";
  const outputToken = isBuy ? "$Goal" : "USDC";
  const outputDecimals = isBuy ? GOAL_DECIMALS : USDC_DECIMALS;

  useEffect(() => {
    setQuote(null);
    setQuoteError(null);
    setQuoteLoading(validAmount);
    if (!validAmount) {
      return;
    }
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      const pending: Promise<TradeQuote> = address
        ? getGoalSwapTx(side, numericAmount, address, slippageBps).then(async (plan) => {
            if (!plan || !plan.configured || !(plan.expectedOut > 0)) throw new Error("Quote unavailable");

            // Advisory second opinion, straight from the pool. Failure is tolerated — see
            // `quotePoolOutput` — because the engine, not this call, builds the trade.
            const client = publicClientRef.current;
            const poolOutRaw = client
              ? await quotePoolOutput(client, {
                  tokenIn: plan.tokenIn,
                  tokenOut: plan.tokenOut,
                  fee: plan.poolFee,
                  amountInRaw: BigInt(plan.amountInRaw),
                })
              : null;
            const poolOut = poolOutRaw === null ? null : Number(formatUnits(poolOutRaw, outputDecimals));

            return {
              expectedOut: plan.expectedOut,
              minimumOut: Number(formatUnits(BigInt(plan.amountOutMinimumRaw), outputDecimals)),
              minimumOutRaw: BigInt(plan.amountOutMinimumRaw),
              slippageBps: plan.slippageBps,
              // `poolFee` is in Uniswap's units (3000 = 0.30%); the sheet talks in bps.
              poolFeeBps: plan.poolFee / 100,
              poolOut,
              impact: poolOut === null ? null : computePriceImpact(plan.expectedOut, poolOut),
            };
          })
        : getGoalQuote(side, numericAmount).then((response) => {
            if (!response.configured || !(response.expectedOut > 0)) throw new Error("Quote unavailable");
            return {
              expectedOut: response.expectedOut,
              minimumOut: null,
              slippageBps: null,
              poolFeeBps: response.feeBps,
              poolOut: null,
              impact: null,
            };
          });

      pending
        .then((next) => {
          if (!cancelled) setQuote(next);
        })
        .catch(() => {
          if (cancelled) return;
          setQuote(null);
          setQuoteError("Live DEX quotes are waiting for the latest risk-engine deployment.");
        })
        .finally(() => {
          if (!cancelled) setQuoteLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [address, numericAmount, outputDecimals, refreshNonce, side, slippageBps, validAmount]);

  useEffect(() => {
    if (!trade.receipt.isSuccess) return;
    onConfirmed();
  }, [onConfirmed, trade.receipt.isSuccess]);

  /**
   * The pool cannot fill the floor the engine set, so the router would revert and the user
   * would pay gas to learn it. Blocked here with the setting that would clear it — or, when
   * no setting the picker offers would, with the only remedy left.
   */
  const impact = quote?.impact ?? null;
  const wouldRevert = impact != null && !slippageCoversImpact(slippageBps, impact);
  const slippageCanClear = impact != null && impact.requiredSlippageBps <= MAX_PRESET_SLIPPAGE_BPS;
  const busy = trade.isPending || trade.receipt.isLoading;

  const buttonLabel = useMemo(() => {
    if (busy) return "Confirming trade…";
    if (overBalance) return `Insufficient ${inputToken}`;
    if (!validAmount) return `Enter ${inputToken} amount`;
    if (quoteLoading) return "Getting live quote…";
    if (quote === null) return "Live quote required";
    if (wouldRevert) return slippageCanClear ? "Raise slippage to continue" : "Reduce the amount";
    return isBuy ? "Buy $Goal" : "Sell $Goal";
  }, [busy, inputToken, isBuy, overBalance, quote, quoteLoading, slippageCanClear, validAmount, wouldRevert]);

  /** The headline rate, as the design prints it under the amount field. */
  const rateLabel = useMemo(() => {
    // The engine's TWAP feed answers `goalUsdPrice: null` while it has no observation, and
    // the line then read "1 $GOAL = — USDC" next to a perfectly good quote. The live quote
    // for the typed amount is the rate this trade actually gets, so it fills the gap.
    let price = goalPrice.priceUsd;
    if ((price === null || !(price > 0)) && quote !== null && quote.expectedOut > 0 && numericAmount > 0) {
      price = isBuy ? numericAmount / quote.expectedOut : quote.expectedOut / numericAmount;
    }
    const usable = price !== null && Number.isFinite(price) && price > 0;
    if (isBuy) {
      return `1 USDC = ${usable ? formatAmount(1 / price!, 4) : "—"} $GOAL`;
    }
    return `1 $GOAL = ${usable ? `$${formatAmount(price!, 4)}` : "—"} USDC`;
  }, [goalPrice.priceUsd, isBuy, numericAmount, quote]);

  const receiveValue = useMemo(() => {
    if (quote === null) return "—";
    return formatAmount(quote.minimumOut ?? quote.expectedOut, isBuy ? 2 : 4);
  }, [isBuy, quote]);

  /**
   * Never claim a protection level the transaction will not carry. The design's row has one
   * label for both cases, so the distinction lives in this line under it rather than being
   * dropped — a floor the engine never set must not be read as a floor.
   */
  const quoteBasis = useMemo(() => {
    if (quote === null) return null;
    const fee = quote.poolFeeBps == null ? "" : ` · ${(quote.poolFeeBps / 100).toFixed(2)}% pool fee`;
    if (quote.slippageBps == null) return `Indicative — connect a wallet for the exact floor${fee}`;
    return `Guaranteed minimum at ${(quote.slippageBps / 100).toFixed(2)}% slippage${fee}`;
  }, [quote]);

  const impactLabel = useMemo(() => {
    if (impact === null) return "—";
    return impact.bps === 0 ? "<0.01%" : `${(impact.fraction * 100).toFixed(1)}%`;
  }, [impact]);

  const submit = async () => {
    if (!validAmount || quote === null || wouldRevert || busy) return;
    setSubmitError(null);
    try {
      // The hook rebuilds the swap at submit time rather than reusing this preview: a quote
      // that is seconds old is still a quote the pool never promised to honour.
      await trade.trade(side, amount, slippageBps, quote.minimumOutRaw);
    } catch (error) {
      if (error instanceof QuoteMovedError) setRefreshNonce((n) => n + 1);
      setSubmitError(describeContractError(error, "Trade could not be submitted"));
    }
  };

  const updateAmount = (next: string) => {
    if (busy || next === amount) return;
    setAmount(next);
    setSubmitError(null);
    if (trade.error) trade.reset();
  };

  const displayError = available <= 0
    ? `Your available ${inputToken} balance is zero.`
    : overBalance
      ? `Amount exceeds your available ${inputToken} balance.`
      : submitError
        ?? (trade.error ? describeContractError(trade.error) : null)
        // A swap that reached the chain and reverted: the sheet would otherwise just stop
        // spinning. Any approval it needed stays in place, so a retry goes straight to the swap.
        ?? (trade.receipt.isError
          ? `The swap did not go through, so nothing was traded. Tap ${isBuy ? "Buy $Goal" : "Sell $Goal"} to try again.`
          : null)
        ?? quoteError;

  // Under 1% the grade is "none" and the design draws no banner, but the trade can still need
  // more slippage than the default: the banner (in its mildest chrome) is where that is
  // explained, so a disabled button is never left without a reason.
  const bannerTier = impact == null ? null : impact.tier !== "none" ? impact.tier : wouldRevert ? "caution" : null;
  const banner = bannerTier ? IMPACT_BANNER[bannerTier] : null;

  return (
    <GoalSheet title={isBuy ? "Buy $Goal" : "Sell $Goal"} accent={isBuy ? "green" : "red"} onClose={onClose}>
      <div className="flex flex-col gap-[16px]">
        <AmountField
          label="Amount"
          value={amount}
          onChange={updateAmount}
          unit={inputToken}
          availableLabel={isBuy ? `$${formatAmount(available)} USDC` : `${formatAmount(available)} $Goal`}
          onMax={() => updateAmount(String(available))}
          autoFocus
        />

        <p className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#D4FF00]">{rateLabel}</p>

        <div className="flex w-full flex-col gap-[4px]">
          <div className="flex h-[40px] w-full items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px] py-[8px]">
            <p className="font-oxanium text-[12px] font-semibold leading-[16px] text-[#F1F9FF]">
              You will receive
            </p>
            <div className="flex items-baseline gap-[8px]">
              <p
                className={`text-right font-oxanium text-[20px] font-bold leading-[36px] ${
                  isBuy ? "text-[#D4FF00]" : "text-[#00E676]"
                }`}
              >
                {receiveValue}
              </p>
              <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
                {outputToken}
              </p>
            </div>
          </div>
          {quoteBasis && (
            <p className="font-oxanium text-[10px] font-normal leading-[14px] text-[#9FBAD4]">{quoteBasis}</p>
          )}
        </div>
      </div>

      <SheetDivider />

      <div className="flex flex-col gap-[4px]">
        {/* Price Impact — Figma 3052:2805 / 3052:2819 / 3052:2826. */}
        <div className="flex h-[40px] w-full items-center justify-between rounded-[8px] bg-[rgba(241,249,255,0.07)] px-[12px] py-[8px]">
          <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">Price Impact</p>
          <p
            className={`text-right font-oxanium text-[14px] font-semibold leading-[22px] ${
              IMPACT_TEXT[impact?.tier ?? "unknown"]
            }`}
          >
            {impactLabel}
          </p>
        </div>

        {/* The engine applies whatever we send here to `amountOutMinimum`, so the control is
            the user's only lever over a thin pool — and the only way a trade with real price
            impact can execute at all. */}
        <SlippageToleranceConfig
          valueBps={slippageBps}
          onChange={setSlippageBps}
          surface="flush"
          collapsible
        />
      </div>

      {banner && bannerTier && impact && (
        <div
          className="mt-3 flex items-start gap-2 rounded-[8px] border p-3"
          style={{ borderColor: banner.border, background: banner.background }}
          role={impact.tier === "severe" ? "alert" : undefined}
        >
          <AlertCircle className={`mt-0.5 size-4 shrink-0 ${IMPACT_TEXT[bannerTier]}`} />
          <div className={`font-oxanium text-[11px] leading-4 ${IMPACT_TEXT[bannerTier]}`}>
            <p>
              This trade moves the pool by {(impact.fraction * 100).toFixed(2)}%. You receive about{" "}
              {formatAmount(quote?.poolOut ?? 0, 4)} {outputToken} rather than the{" "}
              {formatAmount(quote?.expectedOut ?? 0, 4)} quoted — the pool is thin, and the difference
              grows with size.
            </p>
            {wouldRevert && (
              <p className="mt-1.5 font-semibold">
                {slippageCanClear
                  ? `At ${formatSlippage(slippageBps)} this would revert and still cost gas. Raise it above ${(
                      impact.requiredSlippageBps / 100
                    ).toFixed(2)}%.`
                  : `No tolerance this sheet offers covers it — clearing it needs ${(
                      impact.requiredSlippageBps / 100
                    ).toFixed(2)}%, above the ${formatSlippage(
                      MAX_PRESET_SLIPPAGE_BPS,
                    )} maximum. Trade a smaller amount, or use the pool directly.`}
              </p>
            )}
          </div>
        </div>
      )}

      {displayError && (
        <div role="alert" className="mt-3 flex items-start gap-2 rounded-[8px] border border-[rgba(255,149,0,0.35)] bg-[rgba(255,149,0,0.08)] p-3 text-[#FF9500]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p className="font-oxanium text-[11px] leading-4">
            {displayError}
          </p>
        </div>
      )}

      <SheetDivider />

      <div className="flex flex-col gap-[12px]">
        <SheetPrimaryButton
          onClick={submit}
          disabled={!validAmount || quote === null || quoteLoading || wouldRevert || busy}
        >
          {(quoteLoading || busy) && <Loader2 className="mr-2 size-4 animate-spin" />}
          {buttonLabel}
        </SheetPrimaryButton>
        <SheetCancelButton onClick={onClose} />
      </div>

      <p className="mt-4 font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
        Only free $GOAL can be sold. Locked and vesting balances are never included.
      </p>

      {/* Pre-filled with our token address on purpose: searching "GOAL" on a DEX is how
          people buy someone else's token by mistake. */}
      <a
        href={`https://app.uniswap.org/swap?chain=base_sepolia&outputCurrency=${GOAL_ADDRESS}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 block w-full text-right font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4] underline"
      >
        View on Uniswap →
      </a>
    </GoalSheet>
  );
}
