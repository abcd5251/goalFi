/**
 * Detects that a newer build was deployed while this tab stayed open.
 *
 * A single-page app keeps running the JavaScript it loaded until the tab reloads, so a player
 * who left GoalFi open across a deploy keeps seeing the old behaviour and old error texts.
 * Vite names the entry bundle by content hash (`/assets/index-<hash>.js`), and `index.html`
 * is served `no-cache`, so a changed hash in a fresh `index.html` means a new release.
 */
const ENTRY_RE = /\/assets\/index-[A-Za-z0-9_-]+\.js/;

/** The entry-bundle path named in an `index.html` body, or null when there isn't one. */
export function entryBundleFromHtml(html: string): string | null {
  return html.match(ENTRY_RE)?.[0] ?? null;
}

/** The entry bundle this tab is running, or null in dev where nothing is hashed. */
export function runningEntryBundle(doc: Document = document): string | null {
  for (const s of Array.from(doc.scripts)) {
    const m = s.src.match(ENTRY_RE);
    if (m) return m[0];
  }
  return null;
}

/** True when the deployed `index.html` points at a different entry bundle than this tab runs. */
export function isNewerBuildAvailable(running: string | null, deployedHtml: string): boolean {
  if (!running) return false;
  const deployed = entryBundleFromHtml(deployedHtml);
  return deployed !== null && deployed !== running;
}

/** Fetches the live `index.html`; false on any failure so a flaky network never nags the player. */
export async function checkForNewBuild(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl("/index.html", { cache: "no-store", headers: { Accept: "text/html" } });
    if (!res.ok) return false;
    return isNewerBuildAvailable(runningEntryBundle(), await res.text());
  } catch {
    return false;
  }
}
