#!/bin/sh
# Container entrypoint for the hosted keeper.
# Keys come from env (ORACLE_KEY, SPONSOR_KEY: base58 or JSON byte array; see scripts/env.ts).
# FLOW_BOT_KEYS (optional): JSON array of keypair byte arrays, written to $FLOW_BOT_DIR/bot<N>.json so the flow-bot
# wallets stay the ones listed in goalfi-frontend/public/flowbots.json across restarts.
set -eu
mkdir -p "${FLOW_BOT_DIR:-/data/bots}" "${KEYS_DIR:-/data/keys}"
if [ -n "${FLOW_BOT_KEYS:-}" ]; then
  bun -e '
    const dir = (process.env.FLOW_BOT_DIR ?? "/data/bots").replace(/\/?$/, "/");
    const keys = JSON.parse(process.env.FLOW_BOT_KEYS);
    keys.forEach((k, i) => Bun.write(`${dir}bot${i + 1}.json`, JSON.stringify(k)));
    console.log(`flow bot keys: ${keys.length} written to ${dir}`);
  '
fi
# Railway (and most PaaS) inject PORT; the keeper reads GAS_STATION_PORT.
export GAS_STATION_PORT="${GAS_STATION_PORT:-${PORT:-8790}}"
exec bun keeper/keeper.ts
