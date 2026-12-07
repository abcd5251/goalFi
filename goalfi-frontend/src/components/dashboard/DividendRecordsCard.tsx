import { RetryNotice } from "@/components/RetryNotice";
import type { DividendLedgerResponse } from "@/services/riskEngine";

/**
 * DIVIDEND RECORDS — the other half of Token doc §XII's "Real Yield (USDC)" track.
 *
 * §XII asks that track to show "the current NAV growth curve + the shareholder dividend
 * pool's acceleration-dividend records". The curve was already here; these records were not,
 * and the curve alone cannot stand in for them — Line ② pays USDC straight to the LP's
 * balance and never touches the share price, so a NAV chart is silent about every dividend
 * ever paid.
 *
 * Each row is the amount the engine froze at distribution time (APR spec §4.4), so a later
 * $GOAL price move can never rewrite a past payout. `accruedUsd` is the balance still under
 * LP Setup §IV's 5 USDC threshold, which rolls forward to the next Tuesday 02:00 UTC batch
 * rather than being dropped — worth showing, because an LP who sees a $0 payout history and
 * no accrued line would reasonably conclude the dividend engine had never run for them.
 *
 * An empty history is a real state, not a failure: Line ② only funds once reserve health
 * clears §5.5's 20% gate, so through the cold start most LPs correctly have no rows at all.
 * `/vault/health` now reports whether that gate is open and where the reserve actually sits,
 * so the empty state names the reason instead of leaving the LP to guess whether the engine
 * ran at all — the live vault is at 0.51%, nowhere near the gate.
 */

const dollars = (value: number, masked: boolean) => {
  if (masked) return "$••••";
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const payoutDate = (atUnix: number) =>
  new Date(atUnix * 1000).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

/** Newest first — an LP checks the latest payout far more often than the first one. */
const ROW_LIMIT = 5;

export function DividendRecordsCard({
  data,
  loading,
  unavailableReason,
  masked,
  gateOpen,
  reserveHealthPercent,
  onRetry,
}: {
  data: DividendLedgerResponse | null;
  loading: boolean;
  unavailableReason: string | null;
  masked: boolean;
  /** §5.5's ≥20% reserve-health gate, from `/vault/health`. `null` when unreadable. */
  gateOpen: boolean | null;
  /** Where the reserve actually sits, so the gate copy can cite it. `null` when unreadable. */
  reserveHealthPercent: number | null;
  onRetry: () => void;
}) {
  const rows = data ? [...data.distributions].sort((a, b) => b.atUnix - a.atUnix) : [];
  const shown = rows.slice(0, ROW_LIMIT);
  const hidden = rows.length - shown.length;

  // Only claim the gate is shut when the engine actually said so. An unreadable health figure
  // falls back to the generic sentence rather than asserting a state we did not read.
  const emptyNote =
    gateOpen === false
      ? `No dividend has been paid to this wallet yet. Boosted yield funds only once the platform reserve passes 20% health${
          reserveHealthPercent === null ? "" : ` — it is at ${reserveHealthPercent.toFixed(2)}%`
        }, so no batch has run.`
      : gateOpen === true
        ? "No dividend has been paid to this wallet yet. The 20% reserve-health gate is open, so the next weekly batch is the first that can pay you."
        : "No dividend has been paid to this wallet yet. Boosted yield only funds once the platform reserve passes 20% health, then pays in weekly batches.";

  return (
    <section
      className="rounded-[8px] bg-[rgba(212,255,0,0.08)] px-2 py-[9px]"
      aria-label="Dividend records"
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-oxanium text-[12px] font-semibold uppercase leading-[16px] tracking-[0.6px] text-[#F1F9FF]">
          Dividend records
        </p>
        <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
          Boosted yield · paid in USDC
        </p>
      </div>

      {loading && (
        <p
          aria-live="polite"
          className="mt-2 font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]"
        >
          Loading dividend records…
        </p>
      )}

      {!loading && unavailableReason && (
        <RetryNotice
          message={unavailableReason}
          retryLabel="Retry dividend records"
          onRetry={onRetry}
          className="mt-2"
        />
      )}

      {!loading && !unavailableReason && data && (
        <>
          <div className="mt-2 flex items-baseline justify-between gap-3">
            <div>
              <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">Paid to date</p>
              <p className="font-oxanium text-[20px] font-bold leading-[28px] text-[#00E676]">
                {dollars(data.paidUsd, masked)}
              </p>
            </div>
            {/* Below the 5 USDC threshold nothing is transferred, but nothing is lost either —
                §IV rolls the balance into the following week's batch. */}
            <div className="text-right">
              <p className="font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
                Accrued, under the 5 USDC threshold
              </p>
              <p className="font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
                {dollars(data.accruedUsd, masked)}
              </p>
            </div>
          </div>

          {shown.length > 0 ? (
            <ul className="mt-2 flex flex-col">
              {shown.map((row) => (
                <li
                  key={`${row.roundId ?? "round"}-${row.atUnix}`}
                  className="flex items-baseline justify-between gap-3 border-t border-white/[0.06] py-[6px] first:border-t-0"
                >
                  <span className="font-oxanium text-[12px] leading-[18px] text-[#F1F9FF]">
                    {payoutDate(row.atUnix)}
                  </span>
                  <span className="font-oxanium text-[12px] leading-[18px] text-[#9FBAD4]">
                    {row.token}
                  </span>
                  <span
                    className="font-oxanium text-[13px] font-semibold leading-[18px] text-[#00E676]"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    + {dollars(row.amountUsd, masked)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 font-oxanium text-[10px] leading-[15px] text-[#9FBAD4]">
              {emptyNote}
            </p>
          )}

          {hidden > 0 && (
            <p className="mt-1 font-oxanium text-[10px] leading-[14px] text-[#9FBAD4]">
              + {hidden} earlier payout{hidden === 1 ? "" : "s"} in wallet history
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default DividendRecordsCard;
