import { ComingSoonSheet } from "./ComingSoonSheet";
import buzzIcon from "@/assets/coming-soon/buzz.svg";

interface BuzzComingSoonSheetProps {
  /** Dismiss the sheet (backdrop tap, "Maybe Later", etc.). */
  onClose: () => void;
  /** Invoked with the entered email when the user taps "Notify Me" / submits. */
  onNotify?: (email: string) => void;
}

/**
 * Shown on entering the Buzz section (Figma 2221:6623). Buzz is a Phase 2
 * surface running in beta, so the sheet sets that expectation before the topic
 * list — which is live data — scrolls into view behind it.
 */
export const BuzzComingSoonSheet = ({ onClose, onNotify }: BuzzComingSoonSheetProps) => (
  <ComingSoonSheet
    icon={<img src={buzzIcon} alt="" aria-hidden="true" className="block size-full" />}
    title="Buzz"
    phaseCallout={
      <>
        Decentralized Topic Market in beta...
        <br />
        Phase 2 opening soon!
      </>
    }
    description="Be the first to participate in real-money prediction markets. Early joiners earn exclusive airdrop allocations."
    onClose={onClose}
    onNotify={onNotify}
  />
);
