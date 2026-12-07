/** Number formatting shared by the Risk Room. Amounts are USDC base units (6 decimals). */
export const usd = (base: bigint, digits = 2) => {
  const n = Number(base) / 1e6;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

/** Signed, with a real minus sign: +$12.40 / −$3.00. */
export const signedUsd = (base: bigint, digits = 2) =>
  `${base > 0n ? "+" : base < 0n ? "−" : ""}$${usd(base < 0n ? -base : base, digits)}`;

/** Compact for grid cells: +12, −1.2k. */
export const compact = (base: bigint) => {
  const v = Number(base) / 1e6;
  const a = Math.abs(v);
  const s = a >= 10_000 ? `${(a / 1000).toFixed(0)}k` : a >= 1000 ? `${(a / 1000).toFixed(1)}k` : a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(0) : a.toFixed(1);
  return v === 0 ? "0" : `${v < 0 ? "−" : "+"}${s}`;
};

export function kickoffLabel(kickoffSecs: number, nowMs: number): string {
  const d = kickoffSecs - Math.floor(nowMs / 1000);
  if (d <= 0) return Math.abs(d) < 3 * 3600 ? "In play" : "Started";
  if (d < 3600) return `in ${Math.max(1, Math.round(d / 60))}m`;
  if (d < 86_400) return `in ${Math.floor(d / 3600)}h ${Math.round((d % 3600) / 60)}m`;
  return `in ${Math.floor(d / 86_400)}d ${Math.floor((d % 86_400) / 3600)}h`;
}

export function ago(tsSecs: number, nowMs: number): string {
  const d = Math.max(0, Math.floor(nowMs / 1000) - tsSecs);
  if (d < 10) return "just now";
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86_400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86_400)}d ago`;
}

const TAIL_NAME: Record<number, string> = { 36: "Home win, 6+ goals", 38: "Draw, 6+ goals each", 37: "Away win, 6+ goals" };

export function cellName(s: number, home: string, away: string): string {
  if (s >= 36) return `${TAIL_NAME[s]} (${s === 36 ? home : s === 37 ? away : "draw"})`;
  return `${home} ${Math.floor(s / 6)}, ${away} ${s % 6}`;
}

