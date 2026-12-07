import { ComingSoonSheet } from "./ComingSoonSheet";
import giftIcon from "@/assets/quest-rewards/gift.svg";

interface QuestRewardsSheetProps {
  /** Dismiss the sheet (backdrop tap, "Maybe Later", etc.). */
  onClose: () => void;
  /** Invoked with the entered email when the user taps "Notify Me" / submits. */
  onNotify?: (email: string) => void;
}

/**
 * Bottom sheet shown when a user taps a Career Growth Center quest card on the
 * Profile screen (Figma 1410:1641). Announces that Quest Rewards are coming in
 * Phase 2 and lets the user register an email for early access.
 */
export const QuestRewardsSheet = ({ onClose, onNotify }: QuestRewardsSheetProps) => (
  <ComingSoonSheet
    icon={<img src={giftIcon} alt="" aria-hidden="true" className="block size-full" />}
    title="Quest Rewards"
    phaseCallout={
      <>
        Career Growth Center
        <br />
        Phase 2 opening soon!
      </>
    }
    description="Earn XP by betting, winning streaks, inviting friends and more. Exclusive rewards for early users."
    onClose={onClose}
    onNotify={onNotify}
  />
);
