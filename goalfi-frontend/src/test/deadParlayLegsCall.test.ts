import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * `GET /trade/parlay/default-legs` was never built. matches-api only ever exposed
 * `parlay/smart`, so the call 404'd on every mount of `useHydrateStore`, logged through
 * `.catch(console.error)`, and seeded nothing.
 *
 * Found by walking the deployed app on 2026-09-14: it was the loudest thing in the console,
 * firing once per route change. Pinned here because the symptom is invisible in the UI — the
 * parlay cart is built by the user adding legs, so nothing looked broken.
 */
const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("dead parlay default-legs call", () => {
  it("is gone from the API surface", () => {
    const api = read("lib/api.ts");
    expect(api).not.toContain("default-legs");
    expect(api).not.toContain("getDefaultParlayLegs");
    expect(api).not.toContain("DefaultParlayLegsResponse");
  });

  it("is gone from store hydration", () => {
    expect(read("hooks/useHydrateStore.ts")).not.toContain("getDefaultParlayLegs");
  });

  /** The real parlay endpoint is `parlay/smart`, and it stays. */
  it("keeps the Smart Parlay call that does exist", () => {
    expect(read("lib/api.ts")).toContain("/parlay/smart?");
  });
});
