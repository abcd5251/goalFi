import { ChevronRight } from "lucide-react";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";

export interface PickableMatch {
  matchId: string;
  label: string;
}

/**
 * Parlay ticket → match: a ticket spans several fixtures, so tapping it lists them and the
 * player picks which one to open (GOA-487). One row per distinct match, in ticket order.
 */
export function uniquePickableMatches(
  legs: ReadonlyArray<{ matchId: string; matchLabel?: string; match?: string }>,
): PickableMatch[] {
  const seen = new Set<string>();
  const out: PickableMatch[] = [];
  for (const leg of legs) {
    const id = String(leg.matchId ?? "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ matchId: id, label: leg.matchLabel || leg.match || `Match #${id}` });
  }
  return out;
}

export function MatchPickerDrawer({
  open,
  matches,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  matches: PickableMatch[];
  onOpenChange: (open: boolean) => void;
  onSelect: (matchId: string) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="z-[70] mx-auto max-w-[430px] border-[rgba(241,249,255,0.07)] bg-[#0b151f]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="font-oxanium text-[16px] font-bold text-[#F1F9FF]">Open a match</DrawerTitle>
          <DrawerDescription className="font-oxanium text-[12px] text-[#9FBAD4]">
            This ticket covers {matches.length} matches. Choose one to see its markets.
          </DrawerDescription>
        </DrawerHeader>
        <ul className="flex flex-col gap-2 px-4 pb-[calc(24px+env(safe-area-inset-bottom,0px))]">
          {matches.map((m) => (
            <li key={m.matchId}>
              <button
                type="button"
                onClick={() => onSelect(m.matchId)}
                className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[10px] bg-[rgba(0,207,255,0.1)] px-4 py-3 text-left"
              >
                <span className="font-oxanium text-[14px] font-semibold text-[#F1F9FF]">{m.label}</span>
                <ChevronRight className="size-4 shrink-0 text-[#9FBAD4]" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </DrawerContent>
    </Drawer>
  );
}
