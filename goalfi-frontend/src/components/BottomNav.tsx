import type { ReactElement } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/store/useAppStore";
import {
  TrophyIcon,
  ChartBarIcon,
  VaultIcon,
  UserIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";
import { FireIcon } from "@/components/icons/FireIcon";

/**
 * Feed uses the design system's custom Fire outline (Figma 2200:5087), which is
 * not a Phosphor glyph, so the table carries a render function per tab rather
 * than a Phosphor component reference.
 */
type TabIcon = (props: { className: string; size: number }) => ReactElement;

const phosphor =
  (Icon: PhosphorIcon): TabIcon =>
  ({ className, size }) => <Icon size={size} weight="bold" className={className} />;

const tabs: { icon: TabIcon; label: string }[] = [
  // FireIcon is sized by class, not a numeric prop; Feed is never the 24px Trade slot.
  { icon: ({ className }) => <FireIcon className={`${className} size-5 shrink-0`} />, label: "Feed" },
  { icon: phosphor(TrophyIcon), label: "Match" },
  { icon: phosphor(ChartBarIcon), label: "Trade" },
  { icon: phosphor(VaultIcon), label: "Vault" },
  { icon: phosphor(UserIcon), label: "Profile" },
];

const BottomNav = () => {
  const { activeTab, setActiveTab, parlayCart, betFlowOpen, closeBetFlow } = useAppStore(
    useShallow((s) => ({
      activeTab: s.activeTab,
      setActiveTab: s.setActiveTab,
      parlayCart: s.parlayCart,
      betFlowOpen: s.betFlowOpen,
      closeBetFlow: s.closeBetFlow,
    })),
  );
  const tradeTabIndex = 2;
  const tradeTab = tabs[tradeTabIndex];
  const isTradeActive = activeTab === tradeTabIndex;

  const navigateToTab = (tab: number) => {
    // A confirmation is scoped to the page it was opened from. Do not leave a
    // global overlay hanging over a different bottom-nav destination.
    if (betFlowOpen && tab !== activeTab) {
      closeBetFlow();
    }
    setActiveTab(tab);
  };

  const renderStandardTab = (tab: { icon: TabIcon; label: string }, i: number) => {
    // Risk Room (activeTab 5) lives under the Vault tab on phones: the two pages link to each other.
    const isActive = activeTab === i || (i === 3 && activeTab === 5);

    return (
      <button
        key={tab.label}
        onClick={() => navigateToTab(i)}
        aria-label={tab.label}
        aria-current={isActive ? "page" : undefined}
        className="relative flex h-[52px] w-full flex-col items-center justify-center gap-1"
      >
        {tab.icon({
          size: 20,
          className: isActive
            ? "text-[#00E676] drop-shadow-[0_0_8px_rgba(0,230,118,0.4)] drop-shadow-[0_0_4px_rgba(0,230,118,0.6)]"
            : "text-[#9FBAD4]",
        })}
        <span
          className={`font-oxanium tracking-[0.2px] text-[10px] leading-none ${
            isActive ? "font-semibold text-[#00E676]" : "font-normal text-[#9FBAD4]"
          }`}
        >
          {tab.label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary"
      className="fixed bottom-0 left-1/2 z-[60] w-full max-w-[430px] -translate-x-1/2 border-t bg-[#0b151f]"
      style={{ borderColor: "rgba(241,249,255,0.07)" }}
    >
      {/* No fixed height here: this box carries the safe-area padding, and with
          `border-box` a height would eat the inset instead of extending the bar. */}
      <div className="relative px-2 pb-[env(safe-area-inset-bottom,0px)]">
        <div className="grid h-[70px] grid-cols-5 items-start pt-3">
          {tabs.map((tab, i) => {
            if (i === tradeTabIndex) return <div key={tab.label} />;
            return renderStandardTab(tab, i);
          })}
        </div>

        {/* Elevated Trade button */}
        <button
          onClick={() => navigateToTab(tradeTabIndex)}
          aria-label={
            parlayCart.length > 0 ? `Trade (${parlayCart.length} legs in parlay)` : "Trade"
          }
          aria-current={isTradeActive ? "page" : undefined}
          className={`absolute left-1/2 top-[-14px] flex size-[60px] -translate-x-1/2 flex-col items-center justify-center gap-[6px] rounded-[14px] border bg-[#0b151f] transition ${
            isTradeActive
              ? "border-[#00E676] shadow-[0px_0px_4px_0px_rgba(0,230,118,0.6),0px_0px_8px_0px_rgba(0,230,118,0.4)]"
              : "border-[rgba(241,249,255,0.2)]"
          }`}
        >
          {tradeTab.icon({
            size: 24,
            className: isTradeActive ? "text-[#00E676]" : "text-[#9FBAD4]",
          })}
          <span
            className={`font-oxanium font-semibold text-[10px] leading-none tracking-[0.2px] ${
              isTradeActive ? "text-[#00E676]" : "text-[#9FBAD4]"
            }`}
          >
            Trade
          </span>
          {parlayCart.length > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-goalfi-warning-red px-1 text-[9px] font-bold text-white">
              {parlayCart.length}
            </span>
          )}
        </button>
      </div>
    </nav>
  );
};

export default BottomNav;
