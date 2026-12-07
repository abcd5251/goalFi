import { describe, expect, it } from "vitest";
import { isThirdPartyNoise } from "@/lib/sentryNoiseFilter";

/**
 * The fixtures below are trimmed copies of real staging events, so these tests
 * fail loudly if the filter is ever widened into something that would have
 * swallowed a genuine crash.
 */

function withFrames(filenames: string[]) {
  return {
    exception: {
      values: [{ stacktrace: { frames: filenames.map((filename) => ({ filename })) } }],
    },
  };
}

describe("isThirdPartyNoise", () => {
  it("drops a wallet extension's rejection, which arrives stackless in extra", () => {
    // GOALFI-FRONTEND-4.
    expect(
      isThirdPartyNoise({
        extra: {
          __serialized__: {
            code: 4900,
            message: "The provider is disconnected from all chains.",
            stack:
              "Error: The provider is disconnected from all chains.\n    at s (chrome-extension://acmacodkjbdgmoleebolmdjonilkdbch/background.js:4:8155985)",
          },
        },
      }),
    ).toBe(true);
  });

  it("drops an event whose frames are all inside an extension", () => {
    expect(isThirdPartyNoise(withFrames(["chrome-extension://abc/background.js"]))).toBe(true);
    expect(isThirdPartyNoise(withFrames(["moz-extension://abc/content.js"]))).toBe(true);
  });

  it("drops the injected-script stack overflow, which never touches our bundle", () => {
    // GOALFI-FRONTEND-7: recorded on /trade, frames attributed to /match.
    expect(isThirdPartyNoise(withFrames(["/match", "/match", "/trade", "/trade"]))).toBe(true);
  });

  it("keeps a crash with even one frame in our own chunks", () => {
    expect(
      isThirdPartyNoise(
        withFrames([
          "chrome-extension://abc/inject.js",
          "https://test.app.goalfi.io/assets/index-DlawxPt3.js",
        ]),
      ),
    ).toBe(false);
  });

  it("keeps an ordinary render error from a route chunk", () => {
    expect(
      isThirdPartyNoise(withFrames(["https://app.goalfi.io/assets/Profile-DY80pf60.js"])),
    ).toBe(false);
  });

  it("keeps a stackless event — the failed dynamic import has no frames at all", () => {
    // GOALFI-FRONTEND-5 is exactly this shape and is a real bug.
    expect(isThirdPartyNoise({})).toBe(false);
    expect(isThirdPartyNoise({ exception: { values: [{}] } })).toBe(false);
  });

  it("keeps an event whose extra carries no extension stack", () => {
    expect(isThirdPartyNoise({ extra: { __serialized__: { message: "boom" } } })).toBe(false);
  });
});
