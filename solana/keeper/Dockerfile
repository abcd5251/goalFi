# GoalFi keeper (oracle + payout crank + gas station + flow bot) for a hosted devnet demo.
# Build context is the repo root (the keeper imports goalfi-frontend/src/solana/{sdk,risk}.ts):
#   docker build -f solana/keeper/Dockerfile .
# Railway: RAILWAY_DOCKERFILE_PATH=solana/keeper/Dockerfile. Env vars: see solana/keeper/README.md.
FROM oven/bun:1.3-slim

WORKDIR /app
# Dependencies live in /app/node_modules so that both solana/ and goalfi-frontend/src/solana resolve them.
COPY solana/package.json solana/bun.lock ./
RUN bun install --frozen-lockfile --production

COPY solana/scripts ./solana/scripts
COPY solana/keeper ./solana/keeper
COPY goalfi-frontend/src/solana ./goalfi-frontend/src/solana

ENV CLUSTER=devnet \
    HOST=0.0.0.0 \
    TRUST_PROXY=1 \
    KEYS_DIR=/data/keys \
    FLOW_BOT_DIR=/data/bots \
    FLOW_OUT=/tmp/flowbots.json

WORKDIR /app/solana
CMD ["sh", "keeper/entrypoint.sh"]
