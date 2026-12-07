import { ListBullets } from "@phosphor-icons/react";
import {
  CardFootnote,
  GoalCard,
  GradientButton,
  GradientOutlineButton,
  GradientCardLabel,
  HeroRow,
  IconButton,
  StatPill,
  StatTile,
  StatTileRow,
} from "./goalUi";

/**
 * MY TOKEN POSITION — Figma 2861:3694.
 *
 * The position is stated in USDC, because that is the only figure that means the same thing
 * across the three buckets: Free, Locked and Vesting are the same token at the same price,
 * and it is the price — not the holding — that moves day to day. The Free/Locked/Vesting
 * tiles below carry the quantities, and the caption names the price they were converted at,
 * so the headline is always checkable against them.
 *
 * Only Free $GOAL is tradable. Locked $GOAL and vesting esGOAL are inside the position value
 * but deliberately do not increase the Sell balance; the disclaimer says so rather than
 * letting an LP discover it at the sheet.
 */
/** "41 days old", "5h old", or "age unknown" for a feed with no timestamp. */
const staleAgeLabel = (ageSeconds: number) => {
  if (!Number.isFinite(ageSeconds)) return "age unknown";
  const days = Math.floor(ageSeconds / 86_400);
  return days >= 1 ? `${days} day${days === 1 ? "" : "s"} old` : `${Math.max(1, Math.floor(ageSeconds / 3600))}h old`;
};

export const TokenBalanceCard = ({
  freeBalance,
  lockedBalance,
  vestingBalance,
  goalUsdPrice,
  priceStaleAgeSeconds = null,
  priceChange24hPct,
  marketEnabled,
  marketDisabledReason,
  privacyMode,
  onBuy,
  onSell,
  onHistory,
}: {
  freeBalance: string;
  lockedBalance: string;
  vestingBalance: string;
  goalUsdPrice: number | null;
  /**
   * Set when the price feed is stale (risk-engine #107): the age of its last round, in
   * seconds, or `Infinity` when the age is unknown. `null` = the price is live.
   */
  priceStaleAgeSeconds?: number | null;
  /**
   * 24h move in the $GOAL price, in percent, or null when the history does not span a day.
   * The position's value moves with the price, so this is the honest source for the design's
   * "Today's PnL" — it is a price move on a held quantity, not a realised gain.
   */
  priceChange24hPct: number | null;
  marketEnabled: boolean;
  marketDisabledReason: string;
  privacyMode: boolean;
  onBuy: () => void;
  onSell: () => void;
  /** Opens the wallet history sheet — the design's ListBullets button on the heading row. */
  onHistory: () => void;
}) => {
  const toNumber = (value: string) => {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const free = toNumber(freeBalance);
  const locked = toNumber(lockedBalance);
  const vesting = toNumber(vestingBalance);
  const total = free + locked + vesting;
  const hasBalance = free > 0;

  /** Tile quantities keep 2dp; the caption's running total does not, as Figma writes it. */
  const formatTokens = (value: number) =>
    value.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const formatTokensLoose = (value: number) =>
    value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const formatUsd = (value: number) =>
    value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatPrice = (value: number) =>
    `$${value.toLocaleString(undefined, {
      minimumFractionDigits: value < 1 ? 4 : 2,
      maximumFractionDigits: value < 1 ? 4 : 2,
    })}`;

  const totalUsd = goalUsdPrice === null ? null : total * goalUsdPrice;

  /**
   * Today's move on the position, in USDC.
   *
   * Derived from the price move rather than from a balance series: `V − V / (1 + pct)` is
   * exactly what the current holding was worth a day ago at the old price. It is `null`
   * whenever either input is missing, and the pill then shows an em-dash — a zero here would
   * read as "flat today" when the truth is "we don't have a day of price history yet".
   */
  const todayPnlUsd =
    totalUsd === null || priceChange24hPct === null
      ? null
      : totalUsd - totalUsd / (1 + priceChange24hPct / 100);

  const pnlPillValue = (() => {
    if (privacyMode) return "••••";
    if (todayPnlUsd === null || priceChange24hPct === null) return "—";
    const sign = todayPnlUsd < 0 ? "−" : "+";
    return `${sign}$${formatUsd(Math.abs(todayPnlUsd))} (${priceChange24hPct >= 0 ? "+" : "−"}${Math.abs(
      priceChange24hPct,
    ).toFixed(1)}%)`;
  })();

  const tileUsd = (tokens: number) => {
    if (privacyMode) return "≈ $••••";
    if (goalUsdPrice === null) return "≈ —";
    return `≈ $${formatUsd(tokens * goalUsdPrice)}`;
  };

  return (
    <div className="flex w-full flex-col gap-[4px]">
      <GoalCard
        ariaLabel="My token position"
        gap={8}
        label={<GradientCardLabel>My token position</GradientCardLabel>}
        action={
          <IconButton label="Wallet history" onClick={onHistory}>
            <ListBullets size={20} />
          </IconButton>
        }
        headerExtra={
          <HeroRow
            value={privacyMode ? "••••" : totalUsd === null ? "—" : formatUsd(totalUsd)}
            unit="USDC"
            usd={null}
            action={<span />}
          />
        }
      >
        <StatPill label="Today's PnL" value={pnlPillValue} />

        <CardFootnote>
          {privacyMode ? "≈ •••• tokens total (GOAL + esGOAL)" : `≈ ${formatTokensLoose(total)} tokens total (GOAL + esGOAL)`}
          {goalUsdPrice === null
            ? " · Current price unavailable"
            : priceStaleAgeSeconds !== null
              ? ` · Last price ${formatPrice(goalUsdPrice)}/GOAL (${staleAgeLabel(priceStaleAgeSeconds)}, feed not updating)`
              : ` · Current price ${formatPrice(goalUsdPrice)}/GOAL`}
        </CardFootnote>

        <div className="flex items-center gap-[10px]">
          <GradientButton onClick={onBuy} disabled={!marketEnabled} className="flex-1">
            Buy
          </GradientButton>
          {/* A wallet with nothing free has nothing to sell, so the design's second action
              becomes the honest disabled state rather than disappearing and re-flowing the
              row the moment a balance lands. */}
          <GradientOutlineButton
            onClick={onSell}
            disabled={!marketEnabled || !hasBalance}
            className="flex-1"
          >
            Sell
          </GradientOutlineButton>
        </div>

        {!marketEnabled && <CardFootnote tone="primary">{marketDisabledReason}</CardFootnote>}

        <CardFootnote>
          Only the Free portion is tradable. Locked and vesting tokens must be unlocked or
          claimed first before they can be sold. Buying uses wallet balance; sell proceeds
          return to wallet balance.
        </CardFootnote>
      </GoalCard>

      <StatTileRow>
        {[
          { label: "Free", tokens: free },
          { label: "Locked", tokens: locked },
          { label: "Vesting", tokens: vesting },
        ].map((item) => (
          <StatTile
            key={item.label}
            label={item.label}
            value={privacyMode ? "••••" : formatTokens(item.tokens)}
            sub={tileUsd(item.tokens)}
          />
        ))}
      </StatTileRow>
    </div>
  );
};
