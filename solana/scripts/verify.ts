// Proof of Solvency, from the command line: `bun scripts/verify.ts [--rpc URL]`.
// Reads the raw Vault / Market / Bet accounts and the vault's token balance straight from an RPC
// node and recomputes every safety invariant with the same module the Risk Room panel uses.
// Nothing from the keeper or the UI is trusted. Exit code 0 = all hold, 1 = a check failed.
import { createSolanaRpc } from "@solana/kit";
import * as sdk from "../../goalfi-frontend/src/solana/sdk";
import { usdcStr, verifySolvency } from "../../goalfi-frontend/src/solana/solvency";

const argv = process.argv.slice(2);
const flag = (n: string) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const rpcUrl = flag("--rpc") ?? process.env.RPC_URL ?? sdk.deployment.rpcUrl;
const verbose = argv.includes("-v") || argv.includes("--verbose");
const rpc = createSolanaRpc(rpcUrl) as unknown as sdk.GoalFiRpc;

const [state, markets, bets, slot] = await Promise.all([
  sdk.fetchVaultState(rpc),
  sdk.fetchAllMarkets(rpc),
  sdk.fetchAllBets(rpc),
  rpc.getSlot({ commitment: "confirmed" }).send(),
]);
if (!state) {
  console.error(`No GoalFi vault found at ${new URL(rpcUrl).host} (program ${sdk.PROGRAM_ID}).`);
  process.exit(2);
}

const report = verifySolvency({
  vault: state.vault,
  balance: state.balance,
  shareSupply: state.shareSupply,
  markets: markets.map((m) => ({ address: String(m.address), data: m.data })),
  bets: bets.map((b) => ({ address: String(b.address), data: b.data })),
});

const G = process.stdout.isTTY ? "\x1b[32m" : "";
const R = process.stdout.isTTY ? "\x1b[31m" : "";
const Y = process.stdout.isTTY ? "\x1b[33m" : "";
const D = process.stdout.isTTY ? "\x1b[2m" : "";
const X = process.stdout.isTTY ? "\x1b[0m" : "";

console.log(`GoalFi Proof of Solvency · ${new URL(rpcUrl).host} · slot ${slot} · program ${sdk.PROGRAM_ID}`);
console.log(
  `${report.accounts} accounts read: ${markets.length} markets, ${bets.length} bets · vault ${usdcStr(state.balance)} · TVL ${usdcStr(state.tvl)} · locked ${usdcStr(state.vault.locked)}\n`,
);
const book = report.checks.filter((c) => c.group === "book");
const perMarket = report.checks.filter((c) => c.group !== "book");
const line = (c: (typeof report.checks)[number]) => {
  const mark = !c.pass ? `${R}✗${X}` : c.warn ? `${Y}✓${X}` : `${G}✓${X}`;
  console.log(`${mark} ${c.label}${c.warn ? `${Y}  (flag: above today's red line)${X}` : ""}`);
  if (!c.pass || verbose || c.warn) {
    console.log(`${D}    expected ${c.expected}\n    actual   ${c.actual}${X}`);
  }
};
console.log("Book-wide");
book.forEach(line);
console.log(`\nPer market (${markets.length})`);
perMarket.forEach(line);
console.log(
  `\n${report.ok ? `${G}✓ ${report.passed}/${report.total} invariants hold${X}` : `${R}✗ ${report.total - report.passed} of ${report.total} invariants FAILED${X}`}`,
);
process.exit(report.ok ? 0 : 1);
