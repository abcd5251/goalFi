import { useEffect } from "react";

/**
 * Overlays in this app are hand-rolled `fixed inset-0` elements rendered inside
 * `.app-shell` — which is the only vertical scroll container (see index.css).
 * Without a lock, dragging the dim backdrop scrolls the page underneath and the
 * sheet appears to slide against the content.
 *
 * The lock pins the shell with `overflow: hidden` and restores the scroll offset
 * on release, so the visible content never jumps. Reference counted, so nested
 * overlays (bet flow over a stake drawer) release correctly.
 */
let lockCount = 0;
let savedScrollTop = 0;

/** Lock `.app-shell` scrolling while `active` is true. */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;

    const shell = document.querySelector<HTMLElement>(".app-shell");
    if (!shell) return;

    if (lockCount === 0) {
      savedScrollTop = shell.scrollTop;
      shell.style.overflowY = "hidden";
      shell.dataset.scrollLocked = "true";
    }
    lockCount += 1;

    return () => {
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount > 0) return;
      shell.style.overflowY = "";
      delete shell.dataset.scrollLocked;
      shell.scrollTop = savedScrollTop;
    };
  }, [active]);
}
