import { useEffect, useState } from "react";
import { checkForNewBuild } from "@/lib/appVersion";

const POLL_MS = 5 * 60_000;
/** Returning to the tab checks at once, but never more often than this. */
const MIN_GAP_MS = 60_000;

/** True once a newer build is live. Stays true (a reload is the only way to clear it). */
export function useNewVersionAvailable(): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (available) return;
    let last = 0;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState === "hidden" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      if (await checkForNewBuild()) {
        if (!stopped) setAvailable(true);
      }
    };
    const timer = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [available]);

  return available;
}
