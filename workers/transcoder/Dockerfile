# syntax=docker/dockerfile:1
#
# Vidcastx transcoder worker: Node + FFmpeg from the distro, one bundled file.
# Build from the repository root:
#   docker build -f workers/transcoder/Dockerfile -t vidcastx-transcoder .

ARG NODE_IMAGE=node:24.21.0-bookworm-slim
ARG PNPM_VERSION=11.15.0
ARG TURBO_VERSION=2.11.2

# --- 1. prune the monorepo to the worker and what it depends on ------------------------------
FROM ${NODE_IMAGE} AS pruner
ARG TURBO_VERSION
RUN npm install --global turbo@${TURBO_VERSION}
WORKDIR /repo
COPY . .
RUN turbo prune transcoder --docker

# --- 2. install + build (tsup bundles the workspace packages and dependencies) ---------------
FROM ${NODE_IMAGE} AS builder
ARG PNPM_VERSION
ENV TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 CI=true
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN npm pkg delete scripts.postinstall scripts.prepare
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY --from=pruner /repo/out/full/ .
RUN pnpm exec turbo run build --filter=transcoder

# --- 3. runtime ------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HEALTH_PORT=4100
WORKDIR /app
COPY --from=builder --chown=node:node /repo/workers/transcoder/dist/index.js /app/index.js
USER node
EXPOSE 4100
CMD ["node", "/app/index.js"]
