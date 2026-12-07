export const MarketLinePill = ({
  label,
  active,
  onClick,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`relative before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-[''] h-[30px] min-w-12 rounded-[8px] border-[0.5px] px-3 font-oxanium text-[12px] font-semibold leading-4 transition ${
      active
        ? "border-[rgba(0,230,118,0.5)] bg-[#00E676] text-[#071019] shadow-[0_0_10px_rgba(0,230,118,0.6),0_0_6px_rgba(0,230,118,0.8)]"
        : "border-[rgba(0,230,118,0.5)] bg-[rgba(0,230,118,0.10)] text-[#00E676]"
    }`}
  >
    {label}
  </button>
);
