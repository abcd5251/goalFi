import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // The legacy risk-engine client has no default host; its URL-shape tests need one.
    env: { VITE_RISK_ENGINE_BASE: "https://dev.goalfi.io/vault/v6/risk-engine" },
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      // Logic layers only: pages and presentational components are covered by their own
      // render tests, and counting the shadcn primitives would drown the signal.
      include: ["src/lib/**", "src/services/**", "src/hooks/**", "src/store/**"],
      exclude: ["**/*.test.{ts,tsx}"],
      reporter: ["text-summary", "json-summary", "html"],
      // A floor about a point under today's numbers: it stops coverage sliding without failing
      // on noise. Raise it as coverage grows; never lower it to get a change through.
      thresholds: { lines: 82, statements: 82, branches: 84, functions: 73 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
