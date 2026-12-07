FROM oven/bun:1.2-alpine AS build
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

ARG VITE_RPC_URL=https://sepolia.base.org
ARG VITE_API_ORIGIN=/matches
ARG VITE_RISK_ENGINE_BASE=/vault/v6/risk-engine

ENV VITE_RPC_URL=$VITE_RPC_URL
ENV VITE_API_ORIGIN=$VITE_API_ORIGIN
ENV VITE_RISK_ENGINE_BASE=$VITE_RISK_ENGINE_BASE

RUN bun run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
