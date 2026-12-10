# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

VidcastX is open-source (MIT), self-hostable, Mux-shaped video infrastructure built as a Turbo monorepo using pnpm workspaces: resumable uploads, FFmpeg transcoding to HLS, secure playback through the API, a public watch page and embed, optional AI (transcripts, captions, chapters, summary, semantic search), API keys, signed webhooks, organizations and SMTP email. Live streaming, billing, distribution and advanced analytics are out of scope.

`IDEA.md` defines the product and the V1 scope; check it before building a feature, and treat anything outside V1 as needing the owner's approval. The plan and progress live in `tasks/todo.md`.

## Commands

**Nothing runs locally except using the app.** No formatting, lint, type checks, tests, migration generation, lockfile updates or builds on this machine, for people and agents alike. Write the code, commit, push, and read the result in GitHub Actions (`gh pr checks <n>`, `gh run view <id> --log-failed`). CI's Autofix job formats, generates the migration and updates the lockfile, commits each fix on the branch and starts CI again; pull before you push more.

### Using the app (the only local commands)

```bash
docker compose up -d         # Start PostgreSQL, Redis, MinIO and Mailpit (dev mail catcher)
pnpm dev                     # Run all apps in dev mode
pnpm dev:app                 # Run apps/app and its dependencies only
pnpm dev:api                 # Run apps/api and its dependencies only
pnpm dev:docs                # Run the docs site (apps/docs, port 4002)
pnpm db:migrate              # Apply committed migrations to the local database
pnpm db:studio               # Open Drizzle Studio
pnpm worktree:new <branch>   # New worktree from origin/dev, env files copied, deps installed
pnpm worktree:setup          # Prepare a worktree created by another tool
```

### Run in CI (never locally)

| What                 | Where in `.github/workflows/ci.yml`                                         | Script                                                                 |
| -------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Format (Oxfmt)       | Autofix: `vp fmt . --write`, committed as `style: format`                   | `pnpm format:fix`                                                      |
| Migration generation | Autofix: drizzle-kit generate, committed as `build(db): generate migration` | `pnpm --filter studio db:generate --name=<branch slug>`                |
| API reference        | Autofix: committed as `docs: regenerate the API reference`                  | `pnpm --filter api openapi:export`                                     |
| Lockfile             | Autofix: committed as `build: update lockfile`                              | `pnpm install --lockfile-only`                                         |
| Lint, knip, sherif   | Checks                                                                      | `pnpm lint`, `pnpm knip`, `pnpm lint:ws`                               |
| Type check, builds   | Checks                                                                      | `pnpm check-types`, `pnpm build`                                       |
| Migration checks     | Checks: unchanged and in order, Squawk, replay on an empty database         | `scripts/check-migrations.sh`                                          |
| Unit, integration    | Tests (sharded), Test report (coverage floors)                              | `pnpm test:unit`, `pnpm test:integration`                              |
| System suites        | Images, System                                                              | `pnpm test:system` (apps/system)                                       |

Lint and format are configured in the root `vite.config.ts` (Vite+), knip in `knip.jsonc`, TypeScript in `tooling/typescript-config/`. Before modifying any of those, read `.claude/rules/tooling.md` — several flags are explicitly off for documented reasons (e.g. `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`). `pnpm db:push` is never used.

### Tests

Tests are Vitest, in every workspace: `*.test.ts` (unit, pure logic) and `*.integration.test.ts` (real Postgres, Redis and MinIO via Testcontainers). The system suites in `apps/system` run against the production images. All of them run in CI only: write the test, push, and read the CI result.

Self-hosting runs from `docker-compose.prod.yml` configured by `prod.env` (copy `prod.env.example`).

## Architecture

### Monorepo Layout

- **`apps/api`** — Elysia (Bun) REST API server, port `4001`. Routes live in `src/modules/v1/` (videos, folders, playback, search, api-keys, webhooks); `src/modules/internal/` serves the transcoder and hosts the cron jobs (dispatcher, stale-job reaper, trash purge); `src/modules/health/` serves `/health` and `/ready`. The same process runs the webhook worker (`src/webhooks/`) and the optional AI worker (`src/ai/`).
- **`apps/app`** — TanStack Start (Vite + SSR) web app, port `4000`: library, video page, search, developer pages, members, and the public `/v/:playbackId` watch page and `/embed/:playbackId` embed. All new frontend work lands here. Production serves it with `src/node-server.ts`.
- **`apps/docs`** — Fumadocs documentation site on TanStack Start, port `4002`. Runs fully offline; user-facing and how-it-works docs go here.
- **`workers/transcoder`** — Node worker that drives the FFmpeg CLI: HLS ABR ladder, poster, hover preview and a speech audio track.
- **`apps/studio`** — launcher for Drizzle Studio and the `db:*` scripts (no source code).
- **`apps/system`** — system test suites (Vitest API suite, Playwright browser suite, self-host install and upgrade) against stacks built from the production images; `src/run.ts` drives them.
- **`packages/database`** — Drizzle ORM schemas and migrations. All schema files are in `src/schema/`.
- **`packages/auth`** — Better-Auth configuration shared between API and the frontend apps.
- **`packages/queue`** — BullMQ queues (`video-transcode`, `video-ai`, `webhook-delivery`) and job types shared between the API and the transcoder worker.
- **`packages/m2m`** — client-credentials client the transcoder uses to call the API's internal endpoints.
- **`packages/storage`** — S3 abstraction layer (presigned URLs, multipart, upload/download, delete).
- **`packages/redis`** — Shared ioredis client.
- **`packages/testing`** — shared test setup: Testcontainers (Postgres with pgvector, Redis, MinIO), a template database cloned per test file, fixtures, fakes, FFmpeg `lavfi` media and the Vitest config helper.
- **`packages/ui`** — Shadcn/Radix component library and the single source of truth for theme tokens.
- **`tooling/`** — Shared TypeScript configs. Lint and format live in the root `vite.config.ts`; see `.claude/rules/tooling.md` for the full posture (TS strict flags, lint rules, format options, Vite+ git hooks, knip).

### API Design (Elysia)

Routes use the `.group()` pattern for nested resources with guard middleware for auth. All v1 routes are registered in `apps/api/src/modules/v1/index.ts`. Internal admin endpoints are separate under `modules/internal/`. Bearer token auth is handled via `@elysiajs/bearer`. OpenAPI docs are auto-generated.

### Authentication

Better-Auth with Drizzle adapter: email/password always, GitHub and Discord OAuth only when both id and secret are set (`GET /api/auth-providers` tells the web app which). Sessions use Redis as secondary storage. JWTs use the `jose` library (worker tokens, playback tokens). Role-based access control: Owner, Admin, Member at the organization level. Servers authenticate with org-scoped API keys (`Authorization: Bearer vcx_live_…`, admin role, cannot manage keys). Email goes through SMTP (`packages/auth/src/email`); with no `SMTP_HOST` it is only logged.

### Database

Drizzle ORM on PostgreSQL (with pgvector for embeddings). Entity IDs use nanoid with type prefixes (e.g., `vid_xxx`, `org_xxx`). Soft delete (trash) pattern used for videos. Schema files map to domain areas: `video-schema.ts`, `auth-schema.ts`, `analytics-schema.ts`, `billing-schema.ts`, etc.

### Video Pipeline

1. Client requests multipart upload → API returns S3 presigned URLs
2. Client uploads directly to S3 (Uppy with resumable chunks); `multipart/complete` marks the video `queued`
3. A cron in the API (dispatcher, every 5 s) enqueues one job per organization at a time (BullMQ → Redis)
4. Transcoder worker picks up the job, runs FFmpeg, uploads HLS, poster, preview and audio, and reports status to the API's internal endpoints
5. Video status progresses: `draft → uploaded → queued → dispatched → processing → ready | failed` (`uploaded` is momentary; a stale-job reaper re-queues then fails stuck videos)
6. On `ready` the API emits webhooks and, if AI is configured, queues the `video-ai` run (transcript, captions, chapters, summary, embeddings)
7. Playback: `/api/v1/playback/:playbackId/*` is public; the API rewrites HLS playlists and presigns segments, so the bucket stays private. `signed` videos need a `?token=` JWT

Storage keys: `raw/`, `processed/`, `thumbnails/`, `previews/`, `audio/`, `captions/` prefixed by org (see `apps/docs` architecture pages).

### Frontend (apps/app — TanStack Start)

The active frontend lives in `apps/app`.

- File-based routing under `apps/app/src/routes/`
- Reads via route `loader` / `beforeLoad` or `createServerFn()`; mutations go straight from the client to Elysia (no app-server hop)
- Forms: `@tanstack/react-form` + Zod, schemas in each feature's `validator/`
- Server cache: TanStack Query; global client state: zustand under each feature's `stores/`; URL state: nuqs
- File uploads: Uppy with S3 multipart
- shadcn theme tokens and the `border-border` base layer live in `packages/ui/src/styles/globals.css` — never re-import `tailwindcss` after it
- Full conventions live in `.claude/rules/frontend.md` and `.claude/rules/features.md`

### Environment Variables

Each app uses `@t3-oss/env-core` for Zod-validated environment variables defined in `env.ts`. Scripts requiring `.env` use the `with-env` dotenv CLI wrapper.

## Code Style Guidelines

Canonical style rules live in `.claude/rules/code-style.md` + `typesafety.md` + `error-handling.md`. Lint enforces most of them in CI (type-aware strict rules), and CI's Autofix job formats.

Quick reminders:

- Avoid deeply nested code — break into named helpers.
- Catch specific error types, never generic `Error`. Log message + stack.
- No `any`, no non-null assertions, no unchecked casts (see `typesafety.md`).
- No `enum` / `namespace` — `erasableSyntaxOnly` rejects them. Use `as const` objects or union types.
- Use `#app/*` subpath imports in `apps/app`, never `process.env.X` directly (always via `env.ts`).

## API Best Practices (Elysia)

Recent improvements to `apps/api` aligned with Elysia skill best practices:

### Schema & Validation

- **TypeBox** (`t.*`) for all request/response schemas (auto-generates OpenAPI docs)
- `drizzle-typebox` derives schemas from database tables, single source of truth
- All routes have request AND response schemas with proper HTTP status codes
- Centralized error handling via `server.ts` `onError` hook

### Error Handling

- Guards return `status()` instead of throwing errors
- Validation errors return 400 with field-level messages
- Consistent error shape: `{ error: string }`
- Proper status codes: 400 (validation), 401 (auth), 403 (forbidden), 404 (not found), 500 (server)

### Architecture & Organization

- All Elysia instances have `name` property for logging and deduplication
- Organization validation at v1 router level (shared middleware, not duplicated)
- Auth macro uses `resolve` pattern for type-safe user/session injection
- Named async functions for all handlers (better debugging + OTel spans)

### Plugins & Performance

- `@elysiajs/server-timing` for dev performance profiling
- `@elysiajs/openapi` with response schemas for auto-generated API docs
- OpenTelemetry instrumentation with named functions for better tracing
- `@elysiajs/cron` runs the scheduled jobs in `modules/internal/cron.ts` (each takes a Redis lock first)

### Security

- M2M (machine-to-machine) authentication via JWT + rate limiting
- `/internal/token` endpoint rate-limited to 10 requests/minute per IP
- Separate `/internal` controller for worker communication
- Status updates from transcoder validated and logged

### Type Safety (Eden Treaty)

- API exports `export type App = typeof server` for client type generation
- `apps/app` consumes the API via Eden Treaty for fully type-safe calls
- See `apps/api/EDEN_SETUP.md` for integration guide

## Workflow Orchestration

### 1. Plan-Mode Default

- Enter plan mode for any non-trivial task — 3+ steps or any architectural decision.
- If a plan starts going sideways, stop and re-plan instead of pushing through.
- Use plan mode for verification steps, not only for building.
- Write detailed specs upfront to reduce ambiguity downstream.

### 2. Subagents

- Offload research, exploration, and parallel analysis to subagents to keep the main context window clean.
- For complex problems, throw more compute at them via parallel subagents.
- One focused task per subagent.

### 3. Self-Improvement Loop

- After any correction from the user, update `tasks/lessons.md` with the pattern.
- Write rules for yourself that prevent the same mistake from happening again.
- Iterate on these lessons ruthlessly until the mistake rate drops.
- Review `tasks/lessons.md` at the start of every session for the relevant project.

### 4. Verification Before Done

- Never mark a task complete without proving it works.
- Diff behavior between `main` and your changes when relevant.
- Ask "would a staff engineer approve this?" before declaring done.
- Push and read CI: tests, logs and checks green on the head commit demonstrate correctness — don't infer it.

### 5. Demand Elegance (Balanced)

- For non-trivial changes, pause and ask "is there a more elegant way?"
- If a fix feels hacky, redo it with the framing "knowing everything I know now, implement the elegant solution."
- Skip this for simple, obvious fixes — don't over-engineer.
- Challenge your own work before presenting it.

### 6. Autonomous Bug Fixing

- When given a bug report, just fix it — don't ask for hand-holding.
- Point at logs, errors, and failing tests, then resolve them.
- Zero context switching should be required from the user.
- Go fix failing CI tests without being told how.

## Task Management

1. **Plan First** — write the plan to `tasks/todo.md` as checkable items.
2. **Verify the Plan** — check in with the user before starting implementation.
3. **Track Progress** — mark items complete as you go.
4. **Explain Changes** — high-level summary at each step.
5. **Document Results** — add the review to `tasks/todo.md`.
6. **Capture Lessons** — update `tasks/lessons.md` after every correction.

## Core Principles

- **Simplicity First** — make every change as simple as possible. Touch the minimum code needed.
- **No Laziness** — find root causes. No temporary fixes. Senior-engineer standards.
- **Minimal Impact** — changes should only touch what's necessary. Don't introduce regressions on the way to a fix.

## Commits

Commits use the user's configured `user.name` / `user.email`. **Never add a `Co-Authored-By: Claude` trailer, "🤖 Generated with ..." footer, or any other automated attribution** in commit messages or PR bodies. See `.claude/rules/commit-discipline.md`.

## Rules index

Read the relevant rule before acting in that domain:

- `tooling.md` — TS/Oxlint/Oxfmt/git-hook posture, which flags are off + why
- `api.md` — Elysia conventions
- `frontend.md` — TanStack Start (apps/app) conventions, backend-package boundary
- `features.md` — `apps/app/src/features/<name>/` structure + barrels
- `file-conventions.md` — kebab-case filenames, where to put new files
- `typesafety.md` — no `any`, no casts, no non-null assertions
- `error-handling.md` — narrow catches, log stack + message, never swallow
- `env-safety.md` — all env vars go through `env.ts`, never read `.env` directly
- `database.md` — Drizzle schema + migrations (never `db:push`)
- `dependencies.md` — never install without explicit user approval
- `git-workflow.md` — fresh base, merge main on long branches, confirm destructives
- `commit-discipline.md` — Conventional Commits, one logical change per commit
- `pre-change-verification.md` — read before edit, trace callers before refactor
- `response-hygiene.md` — never expose internal fields via API responses
- `shadcn.md` — never edit `packages/ui/src/components/**`, fix at use-site
- `code-style.md` — style reminders (most enforced by `vp lint`)
