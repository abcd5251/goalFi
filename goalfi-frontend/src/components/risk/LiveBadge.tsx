import type { Conn } from "@/hooks/useRiskBook";

const COPY: Record<Conn, { dot: string; text: string }> = {
  connecting: { dot: "bg-risk-line", text: "connecting" },
  live: { dot: "bg-risk-profit", text: "live" },
  polling: { dot: "bg-risk-live", text: "polling 10s" },
  offline: { dot: "bg-risk-loss", text: "offline" },
};

export function LiveBadge({ conn, slot }: { conn: Conn; slot: number | null }) {
  const c = COPY[conn];
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-risk-surface px-3 py-1 font-oxanium text-[12px] text-[#F1F9FF]" role="status" aria-live="off">
      <span className="relative flex h-2 w-2" aria-hidden>
        {(conn === "live" || conn === "polling") && <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping ${c.dot}`} />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${c.dot}`} />
      </span>
      {c.text}
      {slot != null && conn !== "offline" && <span className="tabular-nums text-[#9FBAD4]">· slot {slot.toLocaleString("en-US")}</span>}
    </span>
  );
}
