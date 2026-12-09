# syntax=docker/dockerfile:1
#
# VidcastX live worker: Node + FFmpeg from the distro, one bundled file.
# Build from the repository root:
#   docker build -f workers/live/Dockerfile -t vidcastx-live-worker .

ARG NODE_IMAGE=node:24.21.0-bookworm-slim
ARG PNPM_VERSION=11.15.0
ARG TURBO_VERSION=2.11.2

# --- 1. prune the monorepo to the worker and what it depends on ------------------------------
FROM ${NODE_IMAGE} AS pruner
ARG TURBO_VERSION
RUN npm install --global turbo@${TURBO_VERSION}
WORKDIR /repo
COPY . .
RUN turbo prune live-worker --docker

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
RUN pnpm exec turbo run build --filter=live-worker

# --- 3. runtime ------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
RUN apt-get update \
    && apt-get install --yes --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*
# The HLS windows live here (a few MB per stream); compose mounts a volume on it. The recordings
# volume, shared with MediaMTX, is mounted on the second: owned by node, so a new volume is too.
RUN mkdir -p /var/lib/vidcastx-live /var/lib/vidcastx-recordings \
    && chown node:node /var/lib/vidcastx-live /var/lib/vidcastx-recordings
ENV NODE_ENV=production LIVE_HTTP_PORT=4200 LIVE_OUTPUT_DIR=/var/lib/vidcastx-live \
    LIVE_RECORDINGS_DIR=/var/lib/vidcastx-recordings
WORKDIR /app
COPY --from=builder --chown=node:node /repo/workers/live/dist/index.js /app/index.js
USER node
EXPOSE 4200
CMD ["node", "/app/index.js"]
