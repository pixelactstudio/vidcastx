# syntax=docker/dockerfile:1
#
# Vidcastx API: one Bun-compiled binary, plus the `migrate` binary that applies database migrations.
# Build from the repository root:
#   docker build -f apps/api/Dockerfile -t vidcastx-api .
#
# Entry points in the image:
#   /app/index    the API (default)
#   /app/migrate  applies pending migrations and exits (the compose `migrate` service runs it)

ARG NODE_IMAGE=node:24.24.0-bookworm-slim
ARG BUN_IMAGE=oven/bun:1.5.0-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709
ARG RUNTIME_IMAGE=debian:trixie-slim
ARG PNPM_VERSION=11.15.0
ARG TURBO_VERSION=2.11.2

FROM ${BUN_IMAGE} AS bun

# --- 1. prune the monorepo to the API and what it depends on --------------------------------
FROM ${NODE_IMAGE} AS pruner
ARG TURBO_VERSION
RUN npm install --global turbo@${TURBO_VERSION}
WORKDIR /repo
COPY . .
RUN turbo prune api --docker

# --- 2. install + build ----------------------------------------------------------------------
FROM ${NODE_IMAGE} AS builder
ARG PNPM_VERSION
ENV TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 CI=true
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /repo
# Manifests first: this layer (and the install below) only changes when dependencies do.
COPY --from=pruner /repo/out/json/ .
# The root `prepare` (git hooks) is for development.
RUN npm pkg delete scripts.prepare
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY --from=pruner /repo/out/full/ .
RUN pnpm exec turbo run build --filter=api
RUN cd apps/api && SKIP_ENV_VALIDATION=1 bun build --compile --minify-whitespace --minify-syntax --target bun \
    --outfile dist/migrate ../../packages/database/src/migrate.ts

# --- 3. runtime ------------------------------------------------------------------------------
FROM ${RUNTIME_IMAGE} AS runtime
# The release and commit /health and /version report. Compose passes VIDCASTX_TAG; a plain build says `local`.
ARG VIDCASTX_VERSION=local
ARG VIDCASTX_REVISION
RUN useradd --system --uid 10001 --user-group --home-dir /app --shell /usr/sbin/nologin vidcastx
WORKDIR /app
COPY --from=builder --chown=vidcastx:vidcastx /repo/apps/api/dist/index /app/index
COPY --from=builder --chown=vidcastx:vidcastx /repo/apps/api/dist/migrate /app/migrate
COPY --from=builder --chown=vidcastx:vidcastx /repo/packages/database/drizzle /app/drizzle
ENV NODE_ENV=production PORT=4001 MIGRATIONS_FOLDER=/app/drizzle \
    VIDCASTX_VERSION=${VIDCASTX_VERSION} VIDCASTX_REVISION=${VIDCASTX_REVISION}
USER vidcastx
EXPOSE 4001
CMD ["/app/index"]
