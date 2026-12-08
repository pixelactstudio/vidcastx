# VidcastX — closing plan (v1.0)

**Goal:** finish VidcastX as a complete, self-hostable video platform. Upload → transcode → secure playback → share/embed → AI insights, driven by a clean REST API and runnable anywhere with `docker compose up`.

**Priority:** the API, the workers and the packages first, fully wired and tested. The UI is a basic, functional layer on top, to be redesigned later in Figma.

**Decisions (2026-12-07)**

- AI uses hosted APIs. Local models are optional, through an OpenAI-compatible base URL, and are not a v1 requirement.
- Player: `hls.js` on a plain `<video>` element (small, no UI opinions).
- UI: a fresh, basic UI. Nothing is reused from the current screens; only the `packages/ui` primitives stay.
- No hosted demo. "Runs anywhere" is proven by a production compose file tested on a clean machine, plus a screencast for the portfolio.

---

## What stays

- Monorepo, tooling, CI, Renovate, release-please, Husky
- Packages: `auth`, `database`, `queue`, `storage`, `redis`, `m2m`, `ui` (primitives only)
- API: `videos` and `folders` modules, multipart upload, internal token and status endpoints, fair dispatcher
- Transcoder: CLI FFmpeg → HLS ladder, poster, hover preview
- Auth: email/password, GitHub, Discord, organizations
- `apps/docs` (Fumadocs)
- Tables: auth (7), `video`, `asset`, `folder`, `webhook`, AI tables (`transcript`, `transcript_embedding`, `video_chapter`, `video_summary`, `ai_job`)

## What goes

- [x] Tables + schema files: live (`channel`, `stream`), distribution (`integration`, `distribution_log`), billing (6), analytics (11). Dropped in one migration.
- [x] All current `apps/app` routes and features (rebuilt in Phase 4)
- [x] API `users` stub module
- [x] Unused queue names (`VIDEO_THUMBNAIL`, `AI_METADATA`, `NOTIFICATIONS`, `transciptionQueue`)
- [x] API env importing the transcoder env (`HW_ENCODER`, `TRANSCODER_ID` in the API)
- [x] Stale `.env.example` entries (`NEXT_PUBLIC_*`, `packages/analytics`, `packages/seo`)
- [ ] PR #69 (libav), after porting its good parts; 12 merged remote branches; local `feat/dashboard`

## What's new

Playback IDs and signed private-bucket playback, public watch/embed, API keys, webhooks, view counter, AI pipeline (captions, chapters, summary, semantic search), role checks, SMTP email, Dockerfiles + production compose, new basic UI.

---

## Phase 0 — Clean up

- [ ] Merge security PRs: better-auth group (#108 + #109 + `renovate/better-auth` core bump together), #102 (fix docs types first), #101 _(bumps applied on `chore/v1-phase0`; close the Renovate PRs remotely)_
- [ ] Port from #69 into the CLI worker: `yuv420p` output, aligned GOP (`-g`/`-keyint_min`/`-sc_threshold 0`), `packages/queue/src/shutdown.ts`; then close #69 _(port done on `chore/v1-phase0`; close #69 remotely)_
- [ ] Delete the merged branches and local `feat/dashboard`
- [x] Migration dropping the cut tables; remove their schema files
- [x] Remove the `users` module, dead queue names; split API env from the transcoder env; clean `.env.example`

## Phase 1 — Complete the core API + worker

**Videos**

- [x] `GET /v1/videos/:id` returns assets + playback info (allowlist response, no `errorReason`/internal keys)
- [x] Real trash/restore/permanent delete; S3 cleanup of raw + processed + thumbnails + previews
- [x] Create accepts title, `folderId`, visibility; validate `folderId` belongs to the org
- [x] `complete` only from `draft`/upload state; verify the object exists (HEAD) before queueing
- [x] Sanitize file extension against an allowlist

**Playback**

- [x] `playback_id` per video (public / signed policy)
- [x] `GET /v1/playback/:playbackId/*.m3u8`: API serves playlists and rewrites segment lines to short-lived presigned URLs
- [x] Private bucket by default in compose; remove anonymous bucket access
- [x] Signed playback tokens (JWT) for `signed` videos

**Worker**

- [x] Report `failed` only on the final attempt; keep the original error
- [x] Idempotent asset writes (unique `(video_id, type)` + upsert)
- [x] Stale-job reaper: reset videos stuck in `dispatched`/`processing` past a timeout
- [x] No upscaling below source height; respect rotation; use `CONCURRENT_JOBS`
- [x] Poster/preview offset clamps for clips < 3s; fix upload progress math
- [x] SIGTERM graceful shutdown

**Security + correctness**

- [x] Role checks: owner/admin for destructive ops; member read/upload
- [x] Folders: log + map errors, never return raw DB messages; org-scope the `videoCount` subquery
- [x] M2M: constant-time secret compare, rate limit not keyed on `X-Forwarded-For`, add `aud`/`iss`
- [x] Configurable `trustedOrigins` / CORS via env

**Tests**

- [x] Integration tests against a real DB for videos, folders, playback, dispatcher, internal _(plus the stale-job reaper and M2M hardening)_

## Phase 2 — Developer surface

- [x] API keys (own org-scoped `api_key` table, hashed): create/list/revoke; `/v1` accepts `Authorization: Bearer <key>` or a session
- [x] Webhooks: endpoints CRUD, HMAC-signed deliveries via a BullMQ queue with retries; events `video.ready`, `video.failed`, `video.deleted`, `video.trashed` _(`video.ai.ready` is typed; Phase 3 emits it)_
- [x] Public `GET /v1/playback/:playbackId` metadata for the watch/embed pages
- [x] View counter: `POST /v1/playback/:playbackId/views` (deduped per viewer for 30 min via Redis), `views` on the video
- [x] OpenAPI spec published into `apps/docs` as the API reference (`pnpm --filter api openapi:export`, then `pnpm --filter docs api-reference`)

## Phase 3 — AI

- [x] `ai` queue + worker step after `ready`: extract audio (FFmpeg) → transcribe (hosted STT) → store `transcript` _(transcoder writes a 16 kHz mono mp3 `audio` asset; `video-ai` queue, worker in the API process)_
- [x] WebVTT captions as an asset + HLS subtitle track
- [x] Chapters + summary via Claude (model configurable by env) → `video_chapter`, `video_summary`
- [x] Embeddings (hosted) → `transcript_embedding` + HNSW index
- [x] `GET /v1/search?q=` semantic search across the org's library (jumps to timestamps) _(text search fallback without embeddings)_
- [x] `ai_job` tracking (status, tokens, cost); per-video re-run endpoint _(cost in cents is not computed yet: no price table)_
- [x] Provider adapter interface; optional OpenAI-compatible base URL for local models
- [x] AI is off when no keys are set; the core pipeline never depends on it

## Phase 4 — Basic UI (fresh)

- [x] Delete the current routes/features; new minimal screens on `packages/ui` primitives
- [x] Auth (sign in/up, verify email), org create/switch
- [x] Library: folders + videos grid, upload with progress
- [x] Video page: hls.js player + captions, status, chapters, summary, transcript, settings, trash
- [x] Search page
- [x] Developer: API keys, webhooks (endpoints + delivery log)
- [x] Members: invite, roles
- [x] Public watch page `/v/:playbackId` + embed `/embed/:playbackId`

## Phase 5 — Self-host + release

- [x] Dockerfiles: api (bun binary + `migrate` binary), app (TanStack Start node server, `src/node-server.ts`), worker (Node + FFmpeg) _(`turbo prune --docker`, non-root, pinned bases; `VITE_*` are build args)_
- [x] Fix the worker production build (bundle workspace packages) _(`workers/transcoder/tsup.config.ts`: one self-contained file)_
- [x] `docker-compose.prod.yml`: api, app, worker, Postgres+pgvector, Redis, MinIO, migrations job; env-driven credentials _(config: `prod.env.example`; `S3_PUBLIC_ENDPOINT` signs presigned URLs for browsers)_
- [x] SMTP email (verification, invites, reset), or verification off by env (`SMTP_*`, `EMAIL_FROM`, `EMAIL_VERIFICATION_REQUIRED`; Mailpit in the dev compose; forgot/reset and accept-invitation pages)
- [x] Healthchecks (`/health` on api/worker) (api: `GET /health`, `GET /ready`; worker: `GET :HEALTH_PORT/health`, default 4100)
- [x] Verify on a clean Linux machine from README steps only _(done on a clean compose project here: `pnpm test:system` green, 11 steps from sign-up to permanent delete; README steps still to write)_
- [x] Docs: self-hosting, configuration, API reference, webhooks, AI setup _(`apps/docs`: quickstart, self-hosting, email, AI, concepts, webhooks, architecture, contributing; the sign-in pages only offer social providers the API has configured, via `GET /api/auth-providers`)_
- [x] README (concise project page; `IDEA.md` and `CLAUDE.md` brought in line with the shipped scope)
- [ ] Screenshots + screencast (after the UI redesign); tag v1.0 via release-please

**Review fixes** (branch `fix/v1-review`, one commit each):

- [x] The transcoder heartbeats `processing` every 60 s, so the reaper no longer re-queues long transcodes (progress is not sent: the API stores none)
- [x] Worker status reports only apply to `dispatched`/`processing` videos (409 otherwise, 404 if gone) and write their assets in the same transaction; the worker stops quietly on 409/404 and names its temp dir by job id
- [x] Multipart init, sign-part, list-parts and abort require a draft (409); abort's UPDATE is conditional on draft and the organization
- [x] Account deletion revokes sessions through Better-Auth (Redis included); the principal resolver rejects soft-deleted users
- [x] Soft-deleted organizations get 403 (session and API key) and no webhook events or deliveries
- [x] Webhook SSRF: NAT64, 6to4 and IPv4-compatible ranges blocked; delivery resolves once and connects to the validated IP, with Host and TLS server name kept (http and https)
- [x] `docker-compose.prod.yml` and `prod.env.example` pass `STALE_JOB_*` and `AI_WORKER_ENABLED`; the self-hosting page no longer tells people to edit the compose file

**Done when:** a fresh machine runs `docker compose -f docker-compose.prod.yml up`, a user signs up, uploads, watches, shares, gets captions/chapters/summary, searches, and a developer does the same through the API with a key and receives webhooks.
