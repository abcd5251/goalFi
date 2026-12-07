// Generate a Kit-native TS client for the program from the Anchor IDL.
// Output goes into the frontend (src/solana/client) so app + keeper share one client.
import { createFromRoot } from "codama";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { rmSync, renameSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import idl from "../target/idl/goalfi_vault.json";

const tmp = mkdtempSync(join(tmpdir(), "codama-"));
const codama = createFromRoot(rootNodeFromAnchor(idl as any));
await codama.accept(renderVisitor(tmp, { formatCode: false, deleteFolderBeforeRendering: true, syncPackageJson: false }));
const out = new URL("../../goalfi-frontend/src/solana/client", import.meta.url).pathname;
rmSync(out, { recursive: true, force: true });
renameSync(join(tmp, "src/generated"), out);
// Vite does not shim `process` in the browser: use its own dev flag instead.
const walk = (d: string): void =>
  readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) return walk(p);
    const src = readFileSync(p, "utf8");
    const next = src.replaceAll("process.env['NODE_ENV'] !== 'production'", "import.meta.env.DEV");
    if (next !== src) writeFileSync(p, next);
  });
walk(out);
console.log("generated", out);
