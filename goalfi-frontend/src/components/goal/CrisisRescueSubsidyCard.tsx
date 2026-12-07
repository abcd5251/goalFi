import { GoalCard, HeroRow, VestScheduleRow, WarningNote } from "./goalUi";
import type { VestTrack } from "./TokenIncentiveVestingCard";

const formatAmount = (value: number) =>
  value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Figma 2925:6019 / 2923:5953 / 2925:5985 — all crisis-vesting states. */
export const CrisisRescueSubsidyCard = ({
  track,
  goalUsdPrice,
  privacyMode,
}: {
  track: VestTrack;
  goalUsdPrice: number | null;
  privacyMode: boolean;
}) => {
  const progress = track.progress;
  const totalAmount = track.totalAmount ?? track.amount;
  const claimableAmount = track.claimableAmount ?? "0";
  const unvestedAmount = track.unvestedAmount;
  const total = Number(totalAmount.replace(/,/g, ""));
  const unlocked = Number(claimableAmount.replace(/,/g, ""));
  const safeTotal = Number.isFinite(total) ? total : 0;
  const safeUnlocked = Number.isFinite(unlocked) ? Math.min(Math.max(unlocked, 0), safeTotal) : 0;
  const parsedUnvested = unvestedAmount === undefined ? NaN : Number(unvestedAmount.replace(/,/g, ""));
  const remaining = Number.isFinite(parsedUnvested)
    ? Math.max(0, parsedUnvested)
    : Math.max(0, safeTotal - safeUnlocked);
  const complete = progress?.complete ?? false;
  const totalDays = progress?.totalDays;
  const daysVested = progress?.daysVested;
  const daysLeft = totalDays === undefined || daysVested === undefined
    ? "—"
    : String(Math.max(0, totalDays - daysVested));
  const display = (value: string) => (privacyMode ? "••••" : value);
  // HeroRow adds the approximation tilde, so this is the bare amount.
  const usd = privacyMode
    ? "$••••"
    : goalUsdPrice === null || !Number.isFinite(safeTotal)
      ? null
      : `$${(safeTotal * goalUsdPrice).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

  return (
    <GoalCard
      ariaLabel="Crisis rescue subsidy"
      label="Crisis rescue subsidy"
      sublabel="(esGOAL · Sub-Ledger B / Treasury)"
      gap={10}
    >
      <HeroRow value={display(totalAmount)} unit="esGoal" usd={usd} tone="lime" />

      <div className="flex w-full flex-col gap-[12px] pb-[8px]">
        <VestScheduleRow
          elapsed={daysVested === undefined ? "—" : String(daysVested)}
          remaining={daysLeft}
          total={totalDays === undefined ? "—" : String(totalDays)}
          tone="primary"
        />

        <div className="flex w-full flex-col gap-[6px] px-[4px]">
          <div className="flex h-[10px] w-full gap-[4px] overflow-hidden rounded-[5px]">
            {!complete && safeUnlocked > 0 && (
              <div
                className="h-full shrink-0 rounded-l-[5px] bg-[#FF9500] transition-[width] duration-500"
                style={{ width: `calc(${Math.min(progress?.percentUnlocked ?? 0, 100)}% - 2px)` }}
              />
            )}
            <div
              className={`h-full min-w-0 flex-1 ${complete ? "rounded-[5px]" : "rounded-r-[5px] bg-[rgba(0,207,255,0.2)]"}`}
              style={complete ? { backgroundImage: "linear-gradient(90deg, #00E676 0%, #D4FF00 100%)" } : undefined}
            />
          </div>

          <p className="w-full text-center font-oxanium text-[14px] font-semibold leading-[22px] text-[#F1F9FF]">
            {complete ? (
              <><span className="text-[#D4FF00]">{display(formatAmount(safeTotal))}</span>{" esGOAL Unlocked"}</>
            ) : (
              <>
                <span className={safeUnlocked > 0 ? "text-[#D4FF00]" : "text-[#9FBAD4]"}>
                  {display(formatAmount(safeUnlocked))}
                </span>
                {" esGoal · "}
                <span className="text-[#D4FF00]">{display(formatAmount(remaining))}</span>
                {" esGOAL remaining"}
              </>
            )}
          </p>
        </div>

        <WarningNote>
          365-day linear vesting. Any principal withdrawal during this period will burn 100% of
          the remaining balance. No instant claim option.
        </WarningNote>
      </div>
    </GoalCard>
  );
};
