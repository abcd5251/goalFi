import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOOST_PRORATA_NOTE } from "@/lib/boostMultiplier";

/**
 * Token doc §5.1 and §12.1 both make the same demand: the 2.5x acceleration figure may never
 * be shown without saying it is a ceiling that pro-rates down when network-wide lock demand
 * outruns the dividend pool.
 *
 * §12.1 is the stricter of the two. It lists three things Line ①'s yield tooltip must carry
 * "at least" — the calculation method, the volatility disclosure, and this disclaimer — and
 * the disclaimer had ended up only on the lock sheets. That is the wrong place for it to live
 * alone: the 2.5x claim is stated as a multiple OF Line ①'s rate, so whoever reads the base
 * rate is exactly who needs to know the multiple is a ceiling.
 *
 * These assert the wiring by source, because the alternative is mounting `Profile` — which
 * needs wagmi, CDP and a dozen risk-engine routes — to check one string is present. The
 * failure mode being guarded is a surface quoting a boost and forgetting the note, and a
 * source check catches exactly that.
 */

/** Vitest runs from the repo root, so `src/…` resolves without needing import.meta gymnastics. */
const read = (path: string) => readFileSync(resolve(process.cwd(), "src", path), "utf8");

describe("§5.1 / §12.1 pro-rata disclosure", () => {
  it("names the ceiling, the multiple and the pro-rata outcome in one sentence", () => {
    expect(BOOST_PRORATA_NOTE).toMatch(/ceiling, not a guarantee/i);
    expect(BOOST_PRORATA_NOTE).toMatch(/1\.5x/);
    expect(BOOST_PRORATA_NOTE).toMatch(/2\.5x/);
    expect(BOOST_PRORATA_NOTE).toMatch(/pro-rated/i);
  });

  /** Both lock sheets quote `projectedBoostFromFactor`; both must carry the note. */
  it.each(["components/sheets/LockGoalSheet.tsx", "components/sheets/ManageLockSheet.tsx"])(
    "%s pairs its projected boost with the note",
    (path) => {
      const source = read(path);
      expect(source).toMatch(/formatBoost\(projectedBoost\)/);
      expect(source).toMatch(/BOOST_PRORATA_NOTE/);
    },
  );

  /** §12.1's third mandatory item, on the surface where Line ①'s rate is actually displayed. */
  it("carries the disclaimer in Line ①'s own basis note", () => {
    const source = read("pages/Profile.tsx");
    const note = source.slice(
      source.indexOf("const PLATFORM_APR_BASIS_NOTE"),
      source.indexOf("const YOUR_APR_BASIS_NOTE"),
    );
    expect(note).toContain("BOOST_PRORATA_NOTE");
  });

  /** §12.1's other two mandatory items, so a future edit cannot quietly drop one. */
  it("also carries the calculation method and the volatility disclosure", () => {
    const source = read("pages/Profile.tsx");
    const note = source.slice(
      source.indexOf("const PLATFORM_APR_BASIS_NOTE"),
      source.indexOf("const YOUR_APR_BASIS_NOTE"),
    );
    expect(note).toMatch(/NAV at window end/i);
    expect(note).toMatch(/not guaranteed/i);
  });
});
