/**
 * The instant exit's slippage tolerance — the presets the gear offers (Figma 710:4264) and
 * how they print.
 *
 * Lives in `lib/` rather than beside the component so the sheet can import the formatter
 * without dragging a component in, the same split `priceImpact.ts` keeps from
 * `GoalTradeSheet`.
 *
 * A tolerance is a floor REQUEST. It does not change what the vault charges — that is
 * `/vault/instant-exit-fee`'s utilization curve — only the minimum payout the LP will
 * accept if NAV moves between quote and execution. Turning one into an actual floor takes
 * `/vault/instant-exit-quote`; nothing here multiplies an amount by `1 - tolerance`.
 */

/**
 * Presets in basis points. Four, as drawn — the instant exit has no use for a free-text
 * field, because the vault's own dynamic fee dominates the cost and a tolerance wider than
 * 2% is indistinguishable from not setting one.
 */
export const SLIPPAGE_PRESETS_BPS = [10, 50, 100, 200] as const;

/** The design's selected preset. */
export const DEFAULT_SLIPPAGE_BPS = 50;

/** "0.5 %" — the design's spacing, and it keeps 1.0/2.0 from collapsing to 1/2. */
export const formatSlippage = (bps: number): string => `${(bps / 100).toFixed(1)} %`;

/**
 * The widest tolerance the picker can express.
 *
 * The design gives the control four presets and no free-text field, so this is a real
 * ceiling on what a user can ask for — not just a default. A trade whose measured price
 * impact needs more than this cannot be cleared by raising the setting, and the sheet has
 * to say so rather than pointing at a control that cannot get there.
 */
export const MAX_PRESET_SLIPPAGE_BPS =
  SLIPPAGE_PRESETS_BPS[SLIPPAGE_PRESETS_BPS.length - 1];
