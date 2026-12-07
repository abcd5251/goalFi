#!/usr/bin/env node
// Post-deploy smoke test: exercises the live site the way a user's phone does, so a release
// that loads `/` but cannot open a match, a parlay or one of its own JS chunks fails the deploy
// instead of reaching users. Usage: node scripts/smoke.mjs [baseUrl]   (default https://app.goalfi.io)
//
// Each check retries, because a single backend blip must not roll back a good frontend; a check
// that fails every attempt is a real outage.

const BASE = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? "https://app.goalfi.io").replace(/\/$/, "");
const API = `${BASE}/matches/api/v1`;
const ATTEMPTS = 4;
const RETRY_MS = 5_000;
const TIMEOUT_MS = 20_000;

// The store's own default preference is "auto", which is NOT what the app sends: it must send an
// IANA name. Using a real one here is the point — the request below mirrors the app's.
const TIMEZONE = "Europe/Rome";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "*/*" } });
  return res;
}

async function check(name, fn) {
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const detail = await fn();
      console.log(`ok    ${name}${detail ? ` — ${detail}` : ""}`);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < ATTEMPTS) await sleep(RETRY_MS);
    }
  }
  console.error(`FAIL  ${name} — ${lastError instanceof Error ? lastError.message : lastError}`);
  failures.push(name);
}

const expectOk = async (url, contentType) => {
  const res = await get(url);
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (contentType && !type.includes(contentType)) throw new Error(`${url} -> content-type ${type}`);
  return res;
};

await check("index.html references only chunks that exist", async () => {
  const html = await (await expectOk(`${BASE}/`, "text/html")).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  if (assets.length === 0) throw new Error("index.html lists no /assets/ files");
  for (const asset of assets) {
    // A SPA fallback answers a missing chunk with index.html and a 200, so check the type too.
    await expectOk(`${BASE}${asset}`, asset.endsWith(".css") ? "text/css" : "javascript");
  }
  return `${assets.length} assets`;
});

let legIds = [];
await check("smart parlay endpoint answers", async () => {
  const body = await (await expectOk(`${API}/parlay/smart?legs=3`, "json")).json();
  // No parlay is a valid answer (INSUFFICIENT_CANDIDATES); a broken shape is not.
  legIds = (body?.parlay?.legs ?? []).map((leg) => String(leg.matchId));
  return `${legIds.length} legs`;
});

await check("today's match list answers", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const params = new URLSearchParams({ date: today, timezone: TIMEZONE });
  const body = await (await expectOk(`${API}/matches?${params}`, "json")).json();
  if (!Array.isArray(body?.matches)) throw new Error("response has no matches array");
  return `${body.matches.length} matches`;
});

// The flow behind "tap a parlay leg": every leg's match must open through the detail endpoint.
for (const id of legIds) {
  await check(`parlay leg match ${id} opens`, async () => {
    const params = new URLSearchParams({ timezone: TIMEZONE });
    const body = await (await expectOk(`${API}/matches/${id}?${params}`, "json")).json();
    if (String(body?.id) !== id) throw new Error(`asked for ${id}, got ${body?.id}`);
    return `${body.homeTeam} vs ${body.awayTeam}`;
  });
}

if (failures.length > 0) {
  console.error(`\n${failures.length} smoke check(s) failed against ${BASE}: ${failures.join("; ")}`);
  process.exit(1);
}
console.log(`\nSmoke passed against ${BASE}`);
