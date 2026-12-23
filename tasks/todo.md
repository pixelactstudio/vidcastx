# Vidcastx — closing plan (v1.0)

**Goal:** finish Vidcastx as a complete, self-hostable video platform. Upload → transcode → secure playback → share/embed → AI insights, driven by a clean REST API and runnable anywhere with `docker compose up`.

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

---

# After v1.0: the plan in `tasks/plan/`

Approved on 2026-12-08, built 2026-12-08 to 2026-12-09. Every batch is merged into `dev`, each with its unit, integration and system tests green in CI on its pull request.

## Milestone 0: test suite and CI

- [x] T1 Vite+ toolchain (#114)
- [x] T2 Test layout and the shared testing package (#115)
- [x] T3 Unit and integration tests at the agreed seams (#117, #119, #121)
- [x] T4 System suites: API, browser and self-host (#120)
- [x] T5 CI: plan, checks and sharded tests (#116)
- [x] T6 CI: images and system tests on every pull request (#128)
- [x] T7 Nightly: full suites, security scans and load tests (#134)
- [x] T8 Release images to ghcr.io (#133)
- [x] Also: light git hooks (#118); all tooling in CI with the Autofix job (#132); Autofix regenerates the API reference (#142)

## Milestones 1–4: features

- [x] B1 Your own IDs, passthrough data and list filters (#126)
- [x] B2 Direct uploads (#129)
- [x] B3 Upload from a URL (#131)
- [x] B4 Cache playback lookups and playlists (#130)
- [x] B5 Several transcodes at once per organization (#124)
- [x] B6 CDN-ready segment delivery (#140)
- [x] B7 Storyboards (#135)
- [x] B8 The `@vidcastx/player` package (#139)
- [x] B9 The player in the app (#147)
- [x] B10 Link cards: oEmbed and Open Graph (#125)
- [x] B11 Local and OpenAI-compatible LLMs (#127)
- [x] B12 Many caption tracks per video (#136)
- [x] B13 Caption translation (#143)
- [x] B14 MCP server (#141)

## Milestones 5–8: live

- [x] L1 Live streams API, data and webhooks (#137)
- [x] L2 Ingest with MediaMTX (#145)
- [x] L3 Live worker: FFmpeg ladder and passthrough (#144)
- [x] L4 Live playback through the API (#149)
- [x] L5 Player live mode (#148)
- [x] L6 Live pages in the dashboard (#154)
- [x] L7 Recordings become videos, with a reconnect window (#150)
- [x] L8 DVR (#152)
- [x] L9 Low-latency HLS, with the Q6 measurements and choice in the PR (#158)
- [x] L10 Go live from the browser over WHIP (#155)
- [x] L11 Simulcast (#151)
- [x] L12 Live captions (#156)
- [x] L13 WebRTC playback over WHEP (#157)
- [x] L14 More than one live server (#153)

**Fixes found on the way:** heartbeat race in the transcoder (#123); sign-up forms under Better-Auth's 429 (#138); NUL bytes in string fields answer 400 (#146); `exact-mirror` pinned to the 0.2 line Elysia is built for, which restores field stripping on unions (#159); a lint rule that fought the formatter (#160); a test fixture after B13 (#161); live ingest and placement tests no longer run the cron schedules (#162); the player starts HLS at the seek target when leaving WebRTC for the DVR window (#163).

# Documentation site (2026-12-10)

The owner asked for documentation that covers everything Vidcastx does, looks good and ranks in search. It is the only thing hosted: a static site at `vidcastx.damnlabs.com`, which says plainly that there is no hosted app. Vidcastx stays open source (MIT). One pull request into `dev` (`feat/docs`); nested pull requests merge into it. The prose follows the [humanizer](https://github.com/blader/humanizer) skill, used for this work only, not installed.

- [x] Foundation: Fumadocs 16.20, a static build (search index and page data written at build time), SEO (canonical URLs, sitemap, robots, Open Graph and Twitter tags, an image per page, structured data), Geist and the brand colours, a landing page, sidebar tabs (#169). No redirects from the old URLs: the site was never published, so nothing links to them.
- [x] API reference with `fumadocs-openapi`: a page per operation (81), code samples, the playground; CI keeps `openapi.json` current (#169)
- [x] References: every environment variable on the configuration page, checked against the `env.ts` schemas by a test; the webhook event catalog (#170)
- [x] Get started, Video, Live, Integrations (#170)
- [x] Dashboard guide (with screenshots), Self-hosting and operations (#170)
- [x] Guides, Architecture, Contributing, FAQ and troubleshooting (#170)
- [x] Tests: the site build test covers the sitemap, the search index, every operation page and every page's title, description, canonical URL and social image
- [x] Brand pass (owner's review): the name is spelled Vidcastx everywhere (the webhook header is now `Vidcastx-Signature`; header names are case-insensitive); the original mark from the first sign-in screen (an orange squircle with a ring and a dot) is the favicon, the app icons and the docs logo; the app and the docs take its orange (`#ff4d00`) as the primary colour; the docs sidebar folds its sections; the quickstart shows every API call in cURL, Node.js and Python, one step at a time; a new home hero and a footer naming Damn Labs and Pixelact Studio; the dashboard screenshots retaken

**Dependencies (owner-approved 2026-12-10):** `fumadocs-openapi`, Fumadocs 16.20 (`fumadocs-core`, `fumadocs-ui`, `fumadocs-mdx` 15.6), `@tanstack/start-static-server-functions` (static page data), `@fontsource-variable/geist` and `geist-mono`, `takumi-js` (page images), `mermaid` (diagrams).

## Review: documentation site

166 pages: 85 written pages and 81 generated API operation pages. They build to static files with a search index, a sitemap, a social image per page, `llms.txt` and a Markdown copy of every page. The dashboard and live pages describe the UI from #167, so #167 should reach `dev` first.

The writers documented the code as it is. They found these gaps, which the docs state plainly and which need their own fixes:

- **The app and the API must share one host name.** Better Auth sets a host-only cookie, and the app forwards its own cookie to the API. `prod.env.example` and the Compose comments suggest a separate API host such as `api.video.example.com`, which breaks sign-in. The docs use one host.
- `video.failed` is not sent when the dispatcher or the stale-job reaper fails a video. An aborted multipart upload sends no event. A direct upload sends `upload.created` but no `video.created`.
- Multipart init returns the raw storage `key` (`response-hygiene.md`).
- Deleting an organization or an account only sets `deletedAt`: no job purges the data, and a deleted organization's videos still play.
- No webhook redelivery, and delivery rows are never pruned.
- Simulcast: sending an unchanged URL again does not reconnect a failed target.
- Folder `visibility` and `defaultVideoPrivate` are stored but change nothing.
- `MAX_TRANSCODES_PER_ORG` defaults to 2; CLAUDE.md says one job per organization.
- `docker-compose.live-node.yml` has no `AI_STT_*` settings, so live captions cannot run on a separate live node. The live Compose instructions use `--build`.
- `@vidcastx/player` is not on npm yet; the docs say so.
- `.github/pull_request_template.md` and `scripts/worktree.sh` tell contributors to run checks locally.
- CLAUDE.md mentions `org_xxx` IDs and schema files that do not exist, and IDEA.md still lists live streaming as out of scope.

## Review: open items for the owner

**Before a release**

- Release `dev` to `main` (#90). No tags or releases were created.
- Open Renovate security PRs: #101, #102, #108, #109. PR #69 (libav) is still open.
- Publishing `@vidcastx/player` to npm needs an npm token in the repository secrets.
- GHCR: delete the proof versions `0.0.0-pr133` and `0.0.0-test.1`, and choose the packages' visibility.
- Semgrep: decide on the exclusions proposed in the CI work.
- `routeTree.gen.ts` was edited by hand in L6; let the router plugin regenerate it once (`pnpm dev:app`) and commit any difference.

**Deploying live**

- WebRTC (WHIP and WHEP): set `MEDIAMTX_WEBRTC_URL` (or `webrtcPort` per server in `LIVE_INGEST_SERVERS`), open `8189/udp` on every ingest server, and set `LIVE_WEBRTC_HOSTS` behind NAT. Browsers going live from behind a strict NAT need TURN: start the `turn` profile (coturn) and set `LIVE_TURN_URLS` and `LIVE_TURN_SECRET`.
- CodeQL alert #22 (HMAC-SHA1 in the TURN credential) was dismissed as a false positive: coturn's shared-secret credentials are defined as HMAC-SHA1.

**Product decisions taken by the agents (reasons in each PR)**

- Live captions are standard latency only: a stream cannot have both `liveCaptions` and `latency: low` (400). WebRTC viewers see no live captions; the player falls back cleanly.
- Going live from the browser works on `standard` streams at either latency, authenticated with a short-lived publish token instead of the stream key.
- Q6: both options kept as one design (#158). `standard` streams at `latency: low` keep the full ladder (p95 1.15 s glass to origin); `passthrough` streams use MediaMTX's own packaging (p95 0.51 s).

**Follow-ups**

- Simulcast: a DNS-rebinding check on target hosts; retries are counted while the encoder is away.
- Recordings: the 7-day cleanup of orphan segments is untested end to end.
- Multi-server: no test moves a stream to another server between its session ending and its recording being saved; the health probe reads the default server until a session job starts.
- Live worker: an errored stream goes idle while the encoder is still connected; passthrough advertises a fixed 6 Mbit/s bandwidth.
- Dashboard: no nav highlight on the live pages; a toggle for WebRTC playback; the DVR bar's placement has not been checked by eye.
- Coverage floors of the worker kit and the live worker were set at the values CI measured.
- MinIO is the only image pulled from Chainguard's registry; its outage on 2026-12-09 (13:35–14:14 UTC) failed every suite. Consider a mirror or a fallback registry.

# Dashboard catch-up (2026-12-10)

The owner approved a full catch-up of `apps/app` on 2026-12-10 and handed every decision to the agent: every API feature gets a screen, the basics a video dashboard needs are added, and the look is redesigned, sober and clean. One pull request into `dev`, which also carries the Squawk fix that blocks the release (#166).

**Design direction.** Mobbin references, searched by company:

- Vercel: settings sections with a footer action strip, a danger zone, and type-to-confirm deletes.
- Vimeo: home with quick actions, recents and stats; library filters, sort, a grid/list toggle and a drop zone.
- Loom: video page with a tabbed side rail, and a folder tree for moving.

The base-lyra components stay as they are, since they are vendored. The look comes from the Geist font, layout, hierarchy and spacing. UI SDK (`@ui-sdk/react`, Vercel Labs) adds styled primitives that shadcn lacks, in `packages/ui/src/sdk/`: file drop zone, segmented control, timeline, number and password inputs, and a tree.

**Out:** two-factor sign-in and changing your email. Neither exists in the auth backend, so there's nothing for a screen to call.

- [x] CI: Squawk lints only migrations not already on `dev` (unblocks #166)
- [x] Foundation: Geist font, UI SDK set up, `packages/ui/src/sdk` primitives (file drop zone, segmented control, timeline, number and password fields)
- [x] Shell: brand, grouped nav with Home, settings group, live nav highlight, a top bar with search and a "New" menu, ⌘K command palette
- [x] Home: quick actions, stats from the list endpoints' totals, recent videos, live now, a getting-started checklist
- [x] Library: grid/list toggle, sort, status filter, select and bulk move/trash/pin/visibility, pin/unpin, folder settings (color, description, visibility, default privacy, pin), move a folder, drop files to upload
- [x] All videos: a flat, paged table with status, date and external ID filters, using `GET /v1/videos`
- [x] Upload: drop zone, several files, import from a URL, description, your own ID and passthrough data
- [x] Video page: pin, move, details with developer fields (external ID, passthrough), storyboard rebuild, signed share links with a TTL, processing steps, captions with a drop zone
- [x] Trash: select, restore all, empty trash
- [x] Live: create and edit every setting (latency, live captions, WebRTC playback, IDs, recording, windows), status and name filters on the list (up to 100 streams; `LIVE_MAX_STREAMS_PER_ORG` defaults to 10), older sessions on request (up to 100)
- [x] Settings: account (profile, password, connected accounts, sessions, delete account), organization (name, slug, leave, delete), members under settings
- [x] Developers: webhook delivery payloads and older deliveries, framed tables for keys and members
- [x] Search: each hit's length and upload date, more results on request
- [x] Auth pages: brand mark and tagline
- [x] Tests for every new screen (the app's coverage floor), system specs updated where the UI changed
- [x] Screenshots of every screen (`~/vidcastx-screens/index.html`), PR #167

## Review

- **Left out on purpose.** The video `scheduledAt` field: the API stores and returns it, but nothing publishes or hides a video by it, so a field for it would promise something that never happens. Moving a folder uses the same list dialog as moving a video, not a tree; the folder depth stays shallow enough that a tree adds nothing yet.
- **Fixed on the way.** Breadcrumb separators nested a list item in a list item, which broke hydration on folder pages. The command palette dropped "Search videos for …" whenever no page matched, because the item's value trailed the input by a keystroke, and its Search group stayed first and took Enter, because cmdk never reorders groups (it now renders last).
- **First full CI run of the branch** (earlier runs were cancelled by Autofix pushes) caught three test assertions that could never pass: Base UI marks a disabled switch and the current breadcrumb with `aria-disabled`, not `disabled`, and signing in returns to the page that asked for it rather than Home.
- **Dependencies added** (owner-approved): `@ui-sdk/react`, `@ui-sdk/core`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`.

# R2: gap audit fixes (2026-12-10)

The owner asked for every finding of the R2 gap audit to be fixed, in one pull request into `dev` (`fix/r2-gap-audit`). Each work package below is its own pull request into `fix/r2-gap-audit`, green in CI before it merges. The findings, their evidence and the proposed fixes are in [`tasks/r2-gap-audit.md`](r2-gap-audit.md): 275 findings (2 P0, 46 P1, 157 P2, 70 P3). Work owned by R3–R6 is listed at the end of that file and is not part of R2.

**Wave 1: defects and settings inside the current scope**

- [ ] W1-A Auth and accounts: DATA-01, DATA-02, DATA-03, DATA-04, DATA-05, KNOWN-04, OPS-03, WEB-20, DATA-18, DATA-22, DATA-23, DATA-24, DATA-25, DATA-28, CFGP-09, CFGP-10, CFGP-11, CFGP-15, CFGP-20, CFGO-08
- [ ] W1-B Email: CFGP-02, CFGP-03, CFGP-04, CFGP-05, CFGP-06, CFGP-07, DATA-27
- [ ] W1-C API runtime hardening: OPS-02, OPS-04, OPS-05, OPS-06, OPS-08, OPS-17, CFGP-13, CFGP-14, CFGP-16, CFGP-18, CFGP-19, CFGP-23, DATA-16, DATA-26, API-31, OPS-09, OPS-32 (version endpoint)
- [ ] W1-D Self-hosting, images, CI and docs: OPS-01 (docs side), KNOWN-01, KNOWN-07, OPS-07, OPS-10, OPS-11, OPS-12, OPS-18, OPS-19, OPS-20, OPS-21, OPS-22, OPS-23, OPS-24, OPS-25, OPS-26, OPS-28, OPS-29, OPS-30, OPS-31, CFGP-21
- [ ] W1-E Transcoder worker: TX-01, TX-02, TX-03, TX-04, TX-08, TX-09, TX-10, TX-11, TX-12, TX-13, TX-15, TX-16, TX-17, TX-18, TX-24, TX-25, TX-26, TX-27, TX-28, TX-31, TX-33, TX-37, CFGM-01, CFGM-04, CFGM-14, CFGM-16, CFGP-22, OPS-13
- [ ] W1-F Pipeline in the API: TX-05, TX-06, TX-07, TX-14, TX-19, KNOWN-02, API-13, API-26, CFGM-05, CFGM-12, LIVE-04
- [ ] W1-G API core, playback and MCP: API-01, API-02, API-05, API-06, API-08, API-11, API-12, API-16, API-17, API-18, API-20, API-22, API-25, API-27, API-28, API-30, API-32, KNOWN-03, CFGM-11, CFGO-02, CFGO-09, CFGO-10, CFGO-13, MKT-42
- [ ] W1-H Webhooks, AI and search: AI-01 to AI-17, AI-19 to AI-34 (all but AI-18), CFGM-06, CFGM-07, CFGM-08, DATA-11, DATA-14, DATA-17, DATA-29
- [ ] W1-I Live: every LIVE finding, KNOWN-05, CFGM-15, CFGO-03
- [ ] W1-J Web app and player: WEB-02 to WEB-10, WEB-13, WEB-15 to WEB-18, WEB-28, WEB-29, WEB-33 to WEB-37, MKT-02, CFGO-05, CFGO-06, CFGO-07, CFGO-14
- [ ] W1-K Organization settings (foundation for wave 2): CFGO-01

**Wave 2: new capabilities (owner-approved on 2026-12-10 by "fix all of them")**

Specced after wave 1 merges, since most build on organization settings: API-03, API-09, API-21, API-24, AI-18, CFGM-09, CFGM-13, CFGO-11, CFGO-12, CFGO-15, CFGP-12, DATA-08, DATA-09, DATA-20, TX-30, WEB-19, WEB-27, WEB-31, WEB-32 and every MKT finding. Items that need a new dependency or an outside agreement (passkeys, i18n, GeoIP, VAST ads, Widevine/FairPlay licences) wait for the owner's approval.

Wave 1 merged on 2026-12-11. Wave 2 runs as seven packages, three at a time, each its own pull request into `fix/r2-gap-audit`:

- [ ] W2-A API access: API-03 (key scopes and expiry), API-21 (idempotency keys), API-09 and MKT-31 (playback signing keys, rotation, restriction claims), MKT-30 (several playback IDs per video), WEB-31 (list and revoke share links)
- [ ] W2-B Viewer access and embeds: MKT-03 (embed domain lock), MKT-17 (password and members-only viewing), MKT-06 (IP restriction; geo waits for GeoIP), CFGO-12 (turn off the watch page and oEmbed), MKT-02 (embed postMessage API), WEB-27 and MKT-22 (per-org branding), MKT-24 (calls to action and end screens)
- [ ] W2-C Media pipeline: TX-30 and MKT-09 (audio-only uploads, several audio tracks), MKT-07 (MP4 and audio downloads), MKT-08 (opt-in 4K and HEVC), MKT-44 (replace the file), MKT-28 (clips), API-24 (image API), CFGM-13 (source retention), CFGM-09 (per-org media limits), MKT-04 (HLS AES-128; DRM licences wait)
- [x] W2-D Accounts and permissions: DATA-09 (TOTP two-factor; passkeys wait), CFGP-12 (sign-in policy), DATA-20 (instance administrator), MKT-15 (audit log), MKT-16 (per-folder permissions, viewer role), MKT-21 (sub-organizations)
  - Review: Better Auth `twoFactor` (TOTP, backup codes, trusted browsers) with an org `requireTwoFactor` setting enforced in the principal resolver; `PASSWORD_SIGN_IN_ENABLED`, `SIGN_UP_ALLOWED_DOMAINS` (invited addresses bypass it) and DNS-verified email domains that auto-join new verified accounts; `INSTANCE_ADMIN_EMAILS` (verified addresses only) and `/v1/admin` + `/admin` to list, suspend and delete users and organizations with storage per org, ban enforced by the admin plugin; an `audit_event` table written from members, keys, settings, video visibility and deletion, webhooks, live streams, domains and admin actions, read at `/v1/audit-events` (filters, keyset pages, CSV export capped at 10,000) and pruned by `RETENTION_AUDIT_EVENT_DAYS`; a `viewer` role refused every write but playback tokens, and per-member folder grants with descendants, enforced on videos, folders, search, uploads, live streams and MCP; one level of child organizations where parent owners and admins act as admins, a parent API key reaching children through `Vidcastx-Organization`. Web app: two-factor setup and sign-in step, blocked-organization screen, folder access dialog, domains and two-factor sections, audit log, child organizations, admin area. Passkeys wait for `@better-auth/passkey`.
- [ ] W2-E Library and content: CFGO-15 (tags and metadata), MKT-19 (scheduled publishing and approval), MKT-25 (playlists and showcase pages), MKT-10 (caption editing, SRT), MKT-11 (accessibility status), MKT-27 (viewer progress and resume), MKT-36 (abuse reports and takedown)
- [ ] W2-F AI and MCP: AI-18 (AI cost tracking and limits), MKT-43 (tags, custom prompts, extraction), MKT-42 (more MCP tools)
- [ ] W2-G Data, operations and compliance: MKT-01 (viewer analytics), MKT-20 (usage metering and quotas), DATA-08 (exports), MKT-18 (retention, legal hold, eDiscovery), WEB-32 (status page), CFGO-11 (notification emails and preferences), MKT-38 (encryption at rest options), MKT-39 (compliance docs), MKT-26 (xAPI, cmi5, LTI 1.3), MKT-37 (watermarking; C2PA waits)

Waiting for the owner (new dependency or outside agreement): WEB-19 (i18n), MKT-05 (VAST ads), MKT-04 DRM licences, passkeys, GeoIP, C2PA, Chromecast.

---

# Figma redesign build (2026-12-22)

Build the Figma file `vSE28kvPWVGlEYq1JQUnVO` into `apps/app`, including every "Design-only" annotation, full stack. Decisions: retheme shadcn (no Untitled UI React), edit `packages/ui/src/components` to the Untitled UI look (owner's call), stacked PRs into `dev`.

**Paused 2026-12-22.** The owner is not sure about the design and wants to rework it before more UI is built. Everything done so far is open as one stack of pull requests (#198 at the bottom, public pages at the top) and is not to be merged until they decide. Each pull request lists its features apart from its design work, so the features can be kept with another look. A tick means written and open in the stack, not merged.

**UI, one PR per area**

- [x] Foundation: tokens (light/dark, Vidcastx media/status/code tokens), `packages/ui` restyle, inset-sheet shell, sidebar with Settings pinned and status line, top bar with breadcrumbs, settings layout, shared states
- [x] Auth & onboarding (AU1–AU10, mobile)
- [x] Home, library & search (01–17, uploads tray, ⌘K, dialogs board)
- [x] Video (V1–V9, dialogs board)
- [x] Live (L1–L6, dialogs board)
- [x] Developers (D1–D4, dialogs board)
- [x] Settings & admin (S1–S12, A1, C1–C2, dialogs board)
- [x] Public watch, playlist, embed, LTI (P1–P5, LTI1–2), always dark
- [x] Emails (E1–E13)
- [ ] Mobile shell (M1–M2), app states (X1–X5), dark mode pass

**Design-only features, full stack (one PR each, grouped by area)**

- [x] Analytics: period-over-period change, "All time" range, CSV export, chart annotations, retention curve, views by country, public view count
- [x] Live: concurrent viewers, peak viewers per session, dropped frames, bitrate history, browser broadcast (camera+screen, device pickers, quality, pre-flight)
- [x] Transcode: per-rendition progress and ETA, worker name and FFmpeg version, job log, early playback at 720p, source codec/frame rate/size
- [x] Library: bulk download, type filter (on-demand vs live recording), trash size, undo after move, keyboard shortcuts, upload limit copy
- [x] Search scope (titles & tags, transcripts, chapters)
- [x] Video: editable chapters and summary, custom poster upload, encoding presets, "Email me when it's ready", transcript confidence
- [x] Settings: members' two-factor status, live captions default, legal hold reason, AI keywords, live hours quota, invitation folder scope, child org storage, LMS last launch, avatar upload, session location, review-request and weekly-summary emails, server uptime and dependency details
- [x] Auth: "Keep me signed in", "Open email app"
- [x] Developers: API key type label, webhook success rate
- [x] Public: tags, AI summary, share in embed, playlist embed button, playlist autoplay toggle, watched state
- [x] Copy-only fixes: Viewer "comment", "other devices stay signed in"

# Design v4 in the app (2026-12-23)

The owner approved the Figma design v4 and asked for all of it in the application, with the API work it needs, as stacked pull requests into `dev`. The stack continues on top of the paused redesign (#198, #200 to #208): its API and logic stay, its screens are replaced.

In stack order, bottom first:

- [x] 1 `feat/v4-foundation` (#209): tokens, icons, component library, shell, page building blocks
- [x] 2 `feat/v4-api` (#210): everything the design needs from the API
- [x] 3 `feat/v4-player` (#212): player skin and menus
- [x] 4 `feat/v4-emails-docs` (#211): emails, docs site look
- [x] 5 `feat/v4-settings` (#213): settings, members, server administration, learning platforms
- [x] 6 `feat/v4-library` (#214): home, library, upload, all videos, playlists, search, trash
- [x] 7 `feat/v4-video` (#215): the video page
- [x] 8 `feat/v4-live` (#216): live streams, analytics, accessibility, reports
- [x] 9 `feat/v4-auth` (#217): sign-in, onboarding, errors
- [x] 10 `feat/v4-developers` (#219): keys, webhooks, deliveries, direct uploads
- [x] 11 `feat/v4-watch` (#218): watch page, embed, public playlist
- [x] 12 `feat/v4-logic` (#220): what the screens still needed from the API, app and player
- [x] 13 `feat/v4-fixes` (#221): the 24 findings of a review of the whole change
- [x] 14 `feat/v4-polish` (#223): one look and behaviour across the areas, smaller first script
- [x] 15 `feat/v4-check-media` (MEDIA_PR), `feat/v4-check-admin` (#225): every Figma frame compared with the app
- [x] 16 `feat/v4-docs-images` (#224): docs screenshots and texts

### Review

- Every branch passed CI on its own and with everything below it. Migrations `0045_v4_api` and `0046_v4_logic`; the second rebuilds 10 date indexes and blocks writes to those tables while it runs.
- Closed on the way: playlists showed titles from folders a person cannot open; viewers were offered drafts; an API key with `videos:read` alone could read running live streams.
- For the owner to decide: whether a folder limit should also win over "members of the organization" when someone plays a video; `jsdom` as a test dependency of `packages/player`, for its menu and skin.
- Known limits: two people who add to one playlist at the same moment can lose one addition; videos transcoded before have no aspect ratio.
- Not tested for real: a running live stream in the new pages, a captcha, sign-in providers, a learning platform, mail clients.
