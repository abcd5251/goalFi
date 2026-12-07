import { CardFootnote, GoalCard } from "./goalUi";

/**
 * GOVERNANCE VOTING WEIGHT — Figma 2925:6051, the screen's closing card.
 *
 * Weight is holdings plus the locked amount, and unlike Boosted Yield it carries no LP gate —
 * which is the one thing the card has to say, because every other number on this screen is
 * LP-gated and a reader has by now been trained to assume this one is too.
 *
 * The figure is painted `text/secondary` at zero and `text/primary` once there is weight, and
 * the amber prompt only appears at zero: with weight already earned it would be telling the
 * holder to do something they have done.
 */
export const GovernanceWeightCard = ({
  votingWeight,
  privacyMode,
}: {
  /** Formatted weight, or `null` while the read is still unknown. */
  votingWeight: string | null;
  privacyMode: boolean;
}) => {
  const hasWeight =
    votingWeight !== null && Number(votingWeight.replace(/,/g, "")) > 0;

  return (
    <GoalCard ariaLabel="Governance voting weight" label="Governance voting weight">
      <div className="flex w-full items-center justify-between px-[4px]">
        <p
          className={`font-oxanium text-[28px] font-bold leading-[36px] ${
            hasWeight ? "text-[#F1F9FF]" : "text-[#9FBAD4]"
          }`}
        >
          {privacyMode ? "••••" : (votingWeight ?? "—")}
        </p>
      </div>

      <CardFootnote>Holdings + locked amount · No LP status required</CardFootnote>

      {!hasWeight && !privacyMode && (
        <CardFootnote tone="warning">
          Buy or earn $GOAL to participate in governance
        </CardFootnote>
      )}
    </GoalCard>
  );
};

export default GovernanceWeightCard;
