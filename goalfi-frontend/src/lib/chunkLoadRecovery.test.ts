import { beforeEach, describe, expect, it } from "vitest";
import {
  decideChunkLoadRecovery,
  isChunkLoadError,
  type ChunkRecoveryEnvironment,
} from "@/lib/chunkLoadRecovery";

/**
 * Pins the behaviour behind GOALFI-FRONTEND-5: a tab left open across a deploy
 * asks for `assets/Profile-<oldhash>.js`, which the new release directory no
 * longer contains, and the Profile tab renders an error card until the user
 * refreshes by hand.
 */

function fakeEnvironment(initial: string | null = null) {
  let stored = initial;
  const env: ChunkRecoveryEnvironment = {
    readSessionStorage: () => stored,
    writeSessionStorage: (value) => {
      stored = value;
    },
  };
  return { env, read: () => stored };
}

describe("isChunkLoadError", () => {
  it("recognises Chrome's wording, which is what Sentry actually recorded", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: https://test.app.goalfi.io/assets/Profile-DY80pf60.js",
        ),
      ),
    ).toBe(true);
  });

  it("recognises Firefox's and Safari's different wording for the same failure", () => {
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
  });

  it("recognises the SPA fallback serving index.html in place of a missing chunk", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of \"text/html\". Strict MIME type checking is enforced for module scripts per HTML spec. 'text/html' is not a valid JavaScript MIME type.",
        ),
      ),
    ).toBe(true);
  });

  it("is false for an ordinary render error, which must not trigger a reload", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(
      false,
    );
  });

  it("is false for non-Error rejections", () => {
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError({ message: "Failed to fetch dynamically imported module" })).toBe(false);
  });
});

describe("decideChunkLoadRecovery", () => {
  const staleChunk = new TypeError(
    "Failed to fetch dynamically imported module: https://test.app.goalfi.io/assets/Profile-DY80pf60.js",
  );

  it("reloads the first time a chunk goes missing", () => {
    const { env } = fakeEnvironment();
    expect(decideChunkLoadRecovery(staleChunk, "Profile", env)).toBe("reload");
  });

  it("records the module so a second failure cannot loop the tab", () => {
    const { env, read } = fakeEnvironment();
    decideChunkLoadRecovery(staleChunk, "Profile", env);
    expect(read()).toBe(JSON.stringify(["Profile"]));
    expect(decideChunkLoadRecovery(staleChunk, "Profile", env)).toBe("rethrow");
  });

  it("still reloads for a different chunk that has not been retried yet", () => {
    const { env } = fakeEnvironment(JSON.stringify(["Profile"]));
    expect(decideChunkLoadRecovery(staleChunk, "Trade", env)).toBe("reload");
  });

  it("rethrows anything that is not a chunk load failure", () => {
    const { env, read } = fakeEnvironment();
    expect(decideChunkLoadRecovery(new TypeError("boom"), "Profile", env)).toBe("rethrow");
    expect(read()).toBeNull();
  });

  it("treats an unparseable marker as empty rather than throwing inside the import", () => {
    const { env } = fakeEnvironment("not json");
    expect(decideChunkLoadRecovery(staleChunk, "Profile", env)).toBe("reload");
  });
});
