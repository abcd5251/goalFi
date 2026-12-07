import { describe, expect, it, vi } from "vitest";
import { checkForNewBuild, entryBundleFromHtml, isNewerBuildAvailable } from "@/lib/appVersion";

const html = (hash: string) =>
  `<html><head><script type="module" crossorigin src="/assets/index-${hash}.js"></script></head></html>`;

describe("new build detection", () => {
  it("reads the entry bundle from index.html", () => {
    expect(entryBundleFromHtml(html("DH1mzQeW"))).toBe("/assets/index-DH1mzQeW.js");
    expect(entryBundleFromHtml(html("-FddHLXQ"))).toBe("/assets/index--FddHLXQ.js");
    expect(entryBundleFromHtml("<html></html>")).toBeNull();
  });
  it("flags a different hash, not the same one", () => {
    expect(isNewerBuildAvailable("/assets/index-old.js", html("new"))).toBe(true);
    expect(isNewerBuildAvailable("/assets/index-same.js", html("same"))).toBe(false);
  });
  it("never nags in dev or when index.html has no bundle", () => {
    expect(isNewerBuildAvailable(null, html("new"))).toBe(false);
    expect(isNewerBuildAvailable("/assets/index-old.js", "<html></html>")).toBe(false);
  });
  it("is quiet on network failure or a bad response", async () => {
    expect(await checkForNewBuild(vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch)).toBe(false);
    expect(await checkForNewBuild(vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch)).toBe(false);
  });
});
