/** Decimals every LP surface shows the NAV at — card note, chart headline, withdraw sheet. */
export const NAV_DECIMALS = 4;

export const formatNav = (nav: number) => nav.toFixed(NAV_DECIMALS);

const usable = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/**
 * One NAV for every LP surface. `/profile/overview` reports `vault.sharePrice` (and the
 * position value and share count) rounded to 2 decimals, so any product built from them
 * disagrees with the chart. The vault's own `convertToAssets` is what deposits and withdrawals
 * price at, so it wins; the full-precision curve point and then the reported price are fallbacks.
 */
export function pickLpNav(
  onChainNav: number | null,
  curveLatestNav: number | null | undefined,
  reportedSharePrice: number | null,
): number | null {
  if (usable(onChainNav)) return onChainNav;
  if (usable(curveLatestNav)) return curveLatestNav;
  return usable(reportedSharePrice) ? reportedSharePrice : null;
}

/** Floors to whole cents (epsilon absorbs float dust) — a withdrawable figure must never round up. */
export function floorToCents(value: number): number {
  return Math.floor(value * 100 + 1e-9) / 100;
}
