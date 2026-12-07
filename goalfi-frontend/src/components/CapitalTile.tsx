/**
 * One capital figure on the Vault Health Dashboard — Figma 2717:4527 / 2762:5189.
 *
 * The `basis` tag is the point of this component, not decoration. LP Setup V1.7 §V and V2.5
 * Correction 1 require the dashboard to distinguish "display only" from "risk denominator":
 * Global TVL is a custody headline that includes the player chip pool and must never drive a
 * risk calculation, while Active TVL is the only figure that legitimately can. Showing four
 * similar-looking dollar amounts with no such marking is exactly how the two get conflated.
 *
 * Figma puts that tag on the caption line under the figure rather than beside the label, and
 * gives the two untagged tiles no caption at all — so the marked pair reads as the pair that
 * has something to say. The longer explanation survives as the tile's `title`.
 */

export type CapitalBasis = "display" | "risk" | null;

interface CapitalTileProps {
  label: string;
  /** Pre-formatted figure, or "—" when unavailable. */
  value: string;
  /** Overrides the caption the `basis` would otherwise supply. */
  caption?: string;
  /** The long-form explanation, surfaced on hover/long-press rather than on the tile face. */
  title?: string;
  basis?: CapitalBasis;
}

const BASIS_COPY: Record<"display" | "risk", string> = {
  display: "Display only",
  risk: "Risk denominator",
};

export const CapitalTile = ({
  label,
  value,
  caption,
  title,
  basis = null,
}: CapitalTileProps) => {
  const subtitle = caption ?? (basis ? BASIS_COPY[basis] : undefined);

  return (
    <div
      className="flex flex-col rounded-[8px] bg-[rgba(212,255,0,0.1)] px-2 pb-[9px] pt-2"
      title={title}
    >
      <p className="font-oxanium text-[12px] font-semibold uppercase leading-4 tracking-[0.6px] text-[#F1F9FF]">
        {label}
      </p>
      <p className="font-oxanium text-[20px] font-bold leading-9 text-[#D4FF00]">{value}</p>
      {subtitle && (
        <p className="font-oxanium text-[12px] font-normal leading-[18px] text-[#9FBAD4]">
          {subtitle}
        </p>
      )}
    </div>
  );
};

export default CapitalTile;
