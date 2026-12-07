import { Gift } from "lucide-react";
import { useEsGoalPosition, useLine3Status } from "@/hooks/useDashboardRequirements";
import { tierPositionView } from "@/lib/tierPosition";
import { formatPoolTokens } from "@/lib/line3Status";

/**
 * The Sub-Ledger A reward moment on the deposit and lock sheets (U2 / Token doc §9.1.2–9.1.3).
 *
 * U2 asks for eligible / earned / cap-exhausted / programme-dormant states "while avoiding
 * promises when the reward pool may already be exhausted". This renders **nothing at all** in
 * three of those four cases, which is the point:
 *
 *  - **pool-empty** → silent. Advertising a tier whose cap is consumed is the exact promise U2
 *    warns about; `awardOneTime` returns zero with no error once the cap is gone.
 *  - **dormant / never accrued** → silent. The programme has produced nothing, so an award
 *    note beside a Confirm button would promise something that cannot arrive. The $Goal tab's
 *    position card explains the dormant state in full; a deposit sheet is the wrong place to
 *    learn it.
 *  - **unreadable pool** → silent, because we cannot tell "available" from "exhausted".
 *
 * That leaves two states worth a line. The "available" one deliberately quotes NO amount — no
 * rate, example or cap — because a figure beside a Confirm button reads as a promise and the
 * weekly batch, not the sheet, decides what is granted (QA case 18).
 *
 * The condition is still stated alongside them: the award lands at the weekly batch and only if
 * the position is still in place. An LP who deposits and withdraws inside the week would
 * otherwise be waiting for an award that was never going to come.
 *
 * Tier 2A's copy is built by `tierParams.ts` rather than from `ratePct` directly, because the
 * 5% headline is unreachable at Tier 2A's own minimum — the 1-year coefficient is 0.35, so
 * $500 for 1 year earns $8.75, not $25.
 */
export function TierRewardNote({
  wallet,
  tier,
}: {
  wallet: `0x${string}` | undefined;
  tier: "tier1" | "tier2";
}) {
  const position = useEsGoalPosition(wallet);
  // Both gated on the wallet for the same reason as the position: with no wallet this renders
  // nothing, so opening a deposit sheet must not fetch programme state it cannot use.
  const status = useLine3Status(wallet, !!wallet);

  if (!wallet || !position.data) return null;
  const view = tierPositionView(position.data, status.data);
  if (!view.producing) return null;

  const entry = view.tiers.find((candidate) => candidate.key === tier);
  if (!entry) return null;

  if (entry.state === "earned" && entry.award) {
    return (
      <Note>
        {`Already earned: ${formatPoolTokens(entry.award.amountTokens)} esGOAL from the ${
          tier === "tier1" ? "first-deposit" : "first-lock"
        } reward. It is granted once per wallet, so this ${
          tier === "tier1" ? "deposit" : "lock"
        } does not earn it again.`}
      </Note>
    );
  }

  if (entry.state === "available") {
    // No rate, example or cap: nothing here may read as an amount the player has been promised.
    // The batch decides whether and how much is granted, so the note states the condition only.
    return (
      <Note>
        {`First ${
          tier === "tier1" ? "deposits" : "locks"
        } above the programme threshold can earn a one-time esGOAL reward. It is granted at the weekly batch, and only if your position is still in place when the batch runs.`}
      </Note>
    );
  }

  return null;
}

/** Informational, not a call to action — deliberately quieter than the warning notes. */
function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-full items-start gap-2.5 rounded-[10px] bg-[rgba(0,230,118,0.08)] px-3.5 py-3">
      <Gift className="mt-0.5 size-[15px] shrink-0 text-[#00E676]" />
      <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#00E676]">
        {children}
      </p>
    </div>
  );
}

export default TierRewardNote;
