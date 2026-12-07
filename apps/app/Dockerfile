# syntax=docker/dockerfile:1
#
# VidcastX web app (TanStack Start): SSR on Node, served by apps/app/src/node-server.ts.
# Build from the repository root:
#   docker build -f apps/app/Dockerfile -t vidcastx-app \
#     --build-arg VITE_APP_URL=https://app.example.com --build-arg VITE_API_URL=https://api.example.com .
#
# VITE_* values are inlined into the browser bundle at build time, so changing one means rebuilding
# the image. Server-only settings (API_URL, PORT) are read at runtime.

ARG NODE_IMAGE=node:24.21.0-bookworm-slim
ARG PNPM_VERSION=11.15.0
ARG TURBO_VERSION=2.11.2

# --- 1. prune the monorepo to the app and what it depends on --------------------------------
FROM ${NODE_IMAGE} AS pruner
ARG TURBO_VERSION
RUN npm install --global turbo@${TURBO_VERSION}
WORKDIR /repo
COPY . .
RUN turbo prune app --docker

# --- 2. production dependencies only (what the SSR bundle imports at runtime) ----------------
FROM ${NODE_IMAGE} AS deps
ARG PNPM_VERSION
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN npm pkg delete scripts.postinstall scripts.prepare
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --prod --frozen-lockfile --store-dir=/pnpm/store

# --- 3. build --------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS builder
ARG PNPM_VERSION
ENV TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 CI=true
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN npm pkg delete scripts.postinstall scripts.prepare
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY --from=pruner /repo/out/full/ .
# Public URLs baked into the browser bundle.
ARG VITE_APP_URL=http://localhost:4000
ARG VITE_API_URL=http://localhost:4001
ARG VITE_DOCS_URL=
ENV VITE_APP_URL=${VITE_APP_URL} VITE_API_URL=${VITE_API_URL} VITE_DOCS_URL=${VITE_DOCS_URL}
RUN pnpm exec turbo run build --filter=app

# --- 4. runtime ------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=4000
WORKDIR /repo
COPY --from=deps --chown=node:node /repo /repo
COPY --from=builder --chown=node:node /repo/apps/app/dist /repo/apps/app/dist
COPY --from=builder --chown=node:node /repo/apps/app/src/node-server.ts /repo/apps/app/src/node-server.ts
WORKDIR /repo/apps/app
USER node
EXPOSE 4000
CMD ["node", "src/node-server.ts"]
