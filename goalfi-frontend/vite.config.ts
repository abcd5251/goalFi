import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { brotliCompress as brotliCompressCb, constants, gzip as gzipCb } from "node:zlib";
import { componentTagger } from "lovable-tagger";
import { execFileSync } from "node:child_process";
import { sentryVitePlugin } from "@sentry/vite-plugin";

const gzip = promisify(gzipCb);
const brotliCompress = promisify(brotliCompressCb);

const rootDir = __dirname;

// HH:MM the build ran, baked directly into the bundle — lets the playground
// show proof a fresh deployment shipped without wiring up an env variable.
const buildTime = new Date().toTimeString().slice(0, 5);

/**
 * The git SHA this bundle is built from. Tags every Sentry event with the deploy
 * that produced it, and names the uploaded source maps so Sentry can match a
 * minified frame back to its original line. Must be identical in the bundle and
 * in the upload, which is why both read this one value.
 */
const sentryRelease = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    // Not a git checkout (a Docker build from a tarball, say). Better to ship
    // untagged events than to invent a release name.
    return "";
  }
})();

/*
 * Source maps are uploaded only when the build has an auth token, which in
 * practice means CI. Note the flag also gates `build.sourcemap` below: emitting
 * maps without uploading them would leave them in `dist/`, and `dist/` is tarred
 * up and served verbatim by nginx — i.e. it would publish our sources.
 */
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const uploadSourceMaps = Boolean(sentryAuthToken);

/**
 * Emit .gz and .br next to every text asset so nginx can serve them with
 * `gzip_static` / `brotli_static` instead of compressing per request.
 *
 * Written inline against node's zlib rather than pulling in a plugin: the
 * dependency audit for this app was already flagging unused packages, and this
 * is twenty lines.
 */
function precompressAssets(): Plugin {
  return {
    name: "goalfi-precompress",
    apply: "build",
    enforce: "post",
    async writeBundle(options, bundle) {
      const outDir = options.dir;
      if (!outDir) return;

      const compressible = Object.keys(bundle).filter((name) =>
        /\.(js|css|html|json|svg|webmanifest)$/.test(name),
      );

      await Promise.all(
        compressible.map(async (name) => {
          const filePath = path.join(outDir, name);
          const source = await readFile(filePath);
          // Below ~1 KB the header overhead outweighs the saving and nginx's
          // gzip_min_length would skip it anyway.
          if (source.byteLength < 1024) return;

          const [gz, br] = await Promise.all([
            gzip(source, { level: 9 }),
            brotliCompress(source, {
              params: {
                [constants.BROTLI_PARAM_QUALITY]: 11,
                [constants.BROTLI_PARAM_SIZE_HINT]: source.byteLength,
              },
            }),
          ]);

          await Promise.all([
            writeFile(`${filePath}.gz`, gz),
            writeFile(`${filePath}.br`, br),
          ]);
        }),
      );
    },
  };
}

/** Both the dev server and `vite preview` front the same backend. */
const backendProxy = {
  "/matches/api/v1": {
    target: "https://dev.goalfi.io",
    changeOrigin: true,
  },
  "/vault/v6/risk-engine": {
    target: "https://dev.goalfi.io",
    changeOrigin: true,
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    __APP_BUILD_TIME__: JSON.stringify(buildTime),
    __SENTRY_RELEASE__: JSON.stringify(sentryRelease),
  },
  server: {
    host: "127.0.0.1",
    port: 8080,
    hmr: {
      overlay: false,
    },
    proxy: backendProxy,
  },
  // `vite preview` does not inherit `server.proxy`, so without this the
  // production build cannot be smoke-tested against the backend.
  preview: {
    host: "127.0.0.1",
    proxy: backendProxy,
  },
  plugins: [
    react(),
    precompressAssets(),
    mode === "development" && componentTagger(),
    // Last, so the debug IDs it stamps into each chunk are already on disk by
    // the time `precompressAssets` reads the files back to gzip them.
    uploadSourceMaps &&
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: sentryAuthToken,
        release: { name: sentryRelease || undefined },
        sourcemaps: {
          // Sentry has the maps once the upload succeeds, and `dist/` ships to
          // nginx as-is, so they must not survive the build.
          filesToDeleteAfterUpload: ["./dist/**/*.map"],
        },
        /*
         * Loud, but not fatal. A silent skip is the failure mode the docs warn
         * about — it ships unreadable stack traces and nobody notices — so make
         * it shout. Throwing instead would couple production deploys of a live
         * app to Sentry's upload API being reachable, which is a worse trade:
         * one release with minified frames is recoverable, a blocked hotfix is
         * not.
         */
        errorHandler: (error) => {
          console.error(
            "\n[sentry] SOURCE MAP UPLOAD FAILED — this release will have minified stack traces.\n",
            error,
          );
        },
      }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "./src"),
      // Force single React instance — required to avoid CDP SDK duplicate-React crashes
      react: path.resolve(rootDir, "./node_modules/react"),
      "react-dom": path.resolve(rootDir, "./node_modules/react-dom"),
      "react/jsx-runtime": path.resolve(rootDir, "./node_modules/react/jsx-runtime.js"),
      "react/jsx-dev-runtime": path.resolve(rootDir, "./node_modules/react/jsx-dev-runtime.js"),
    },
    dedupe: ["wagmi", "viem", "@tanstack/react-query", "react", "react-dom"],
  },
  build: {
    // Mobile-only app: every browser that can run the CDP embedded wallet
    // supports es2022, so skip esbuild's downleveling.
    target: "es2022",
    // "hidden" emits the maps but leaves no `//# sourceMappingURL` comment
    // behind, so browsers never fetch them — only Sentry, from its own copy.
    sourcemap: uploadSourceMaps ? "hidden" : false,
    // Vite's gzip report cost ~13s on a 2.5 MB chunk and we measure with the
    // precompress plugin below instead.
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
        // Route-level `lazy()` in App.tsx does the heavy lifting here; this only
        // peels off long-lived vendor caching on top.
        //
        // Deliberately narrow. Splitting anything that touches React at module
        // init (Radix, @tanstack, wagmi, @coinbase) produced chunk-evaluation
        // cycles that left React undefined at import time and rendered a blank
        // screen — first "Cannot read properties of undefined (reading
        // 'forwardRef')" from Radix, then the same for 'createContext' from
        // wagmi. `@coinbase/cdp-react` also ships its own React copy, so it
        // cannot be safely separated from the instance the alias below pins.
        // Only React-free crypto leaves are split out; do not widen this
        // without re-running a real browser smoke test of a cold load.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/[\\/]node_modules[\\/](viem|ox|abitype|@noble|@scure)[\\/]/.test(id)) return "vendor-crypto";
        },
      },
    },
  },
  optimizeDeps: {
    include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
}));
