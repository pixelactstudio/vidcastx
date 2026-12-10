# syntax=docker/dockerfile:1
#
# Vidcastx web app (TanStack Start): SSR on Node, served by apps/app/src/node-server.ts.
# Build from the repository root:
#   docker build -f apps/app/Dockerfile -t vidcastx-app .
#
# One image fits every install: nothing instance-specific is baked in. The public addresses
# (VITE_APP_URL, VITE_API_URL, VITE_DOCS_URL) and the server settings (API_URL, PORT) are read when the
# container starts; the server hands the addresses to the browser in each page (src/env.ts).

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
RUN pnpm exec turbo run build --filter=app

# --- 4. runtime ------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=4000
WORKDIR /repo
COPY --from=deps --chown=node:node /repo /repo
COPY --from=builder --chown=node:node /repo/apps/app/dist /repo/apps/app/dist
COPY --from=builder --chown=node:node /repo/apps/app/src/node-server.ts /repo/apps/app/src/node-server.ts
COPY --from=builder --chown=node:node /repo/apps/app/src/static-assets.ts /repo/apps/app/src/static-assets.ts
WORKDIR /repo/apps/app
USER node
EXPOSE 4000
CMD ["node", "src/node-server.ts"]
