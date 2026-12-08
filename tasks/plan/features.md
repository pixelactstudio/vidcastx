# VidcastX plan: decisions Q1–Q3 and batches B1–B14

The approved work (2026-12-08), written as issues. Linear's free plan refused new issues because the workspace is at its issue limit, so the specs live here until there is room. Each section is ready to become one issue: the title is the issue title, the milestone is named, and "Blocked by" gives the relations.

Labels to use: decisions get `wayfinder:grilling`. Batches get `Feature` or `Improvement`, plus `ready-for-agent`, except B6, B8 and B14, which get `ready-for-agent` only after their decision is settled.

## Order

| #   | Title                                              | Milestone | Blocked by |
| --- | -------------------------------------------------- | --------- | ---------- |
| Q1  | How should video segments reach a CDN?             | 2         | –          |
| Q2  | What should @vidcastx/player be built on?          | 3         | –          |
| Q3  | Where should the MCP server live?                  | 4         | –          |
| B1  | Your own IDs, passthrough data and list filters    | 1         | –          |
| B2  | Direct uploads                                     | 1         | B1         |
| B3  | Upload from a URL                                  | 1         | B1         |
| B4  | Cache playback lookups and playlists               | 2         | –          |
| B5  | More than one transcode at a time per organization | 2         | –          |
| B6  | CDN-ready segment delivery                         | 2         | Q1, B4     |
| B7  | Storyboards for scrub previews                     | 3         | –          |
| B8  | The @vidcastx/player package                       | 3         | Q2, B7     |
| B9  | Use the player in the app                          | 3         | B8         |
| B10 | Link cards: oEmbed and Open Graph                  | 3         | –          |
| B11 | Local and OpenAI-compatible LLMs                   | 4         | –          |
| B12 | Many caption tracks per video                      | 4         | –          |
| B13 | Caption translation                                | 4         | B11, B12   |
| B14 | MCP server                                         | 4         | Q3, B3     |

**How every batch is built.** The test suite and CI batches (T1–T8, milestone 0) come first; see the document "VidcastX test suite and CI: decisions Q4–Q5, batches T1–T8". After that, every batch here is built test-first with the `tdd` skill, only at the seams the owner confirmed in Q5. A batch is done when, besides its own list, its unit, integration and system tests pass in CI on its pull request (not only locally), the type check, lint and format checks pass, and any schema change ships with its migration (`pnpm db:migrate`, never `db:push`). Where a "Done when" item below says "tests", read it as tests at those levels.

---

> > > ## Q1 · How should video segments reach a CDN?

**Milestone:** 2 · Delivery and throughput. **Assignee:** owner. **Unblocks:** B6.

The API rewrites every rendition playlist on each request and presigns every segment for two hours. Those URLs are different for every viewer, so a CDN cannot cache them, and the storage server (MinIO) sends every byte of every view.

**Options**

- **A. Two delivery modes (recommended).** Keep today's presigned mode as the default for setups without a CDN. Add a `cdn` mode with `PLAYBACK_CDN_URL`: playlists point at stable segment URLs, and the API serves the segments as the CDN's origin with long, immutable cache headers. Public videos cache freely. Signed videos carry the token in the URL, and the edge checks it (a Cloudflare Worker template, Bunny token auth, or nginx `secure_link`).
- **B. Public segment folder.** Segments of public videos live under a public-read, unguessable path and the CDN points at the bucket. Signed videos stay presigned and are not cached.
- **C. Everything through the API.** Simplest, but the API carries all video traffic.

**Questions for the owner**

- A, B or C?
- Must signed (private) videos be cached by the CDN in the first version, or may they stay presigned for now?

> > >

> > > ## Q2 · What should @vidcastx/player be built on?

**Milestone:** 3 · Player and link cards. **Assignee:** owner. **Unblocks:** B8.

The player package needs controls, menus, a timeline with chapters and storyboard previews, and keyboard support. A new dependency needs the owner's approval (`.claude/rules/dependencies.md`).

**Options**

- **A. Video.js v10 (recommended).** A ground-up rebuild by the people behind Video.js, Media Chrome, Vidstack, Plyr and Mux Player, reported stable since autumn 2026. Web components and React, small bundles. Media Chrome's ideas move into it, and Media Chrome itself will be retired.
- **B. Media Chrome.** Mature web-component controls, but its future lives inside Video.js v10.
- **C. Our own controls on hls.js.** No new dependency, but the most work: we build and test every control, menu and accessibility detail.

**Questions for the owner**

- A, B or C?
- At decision time, check the chosen library's current release, license and HLS support.

> > >

> > > ## Q3 · Where should the MCP server live?

**Milestone:** 4 · AI. **Assignee:** owner. **Unblocks:** B14.

An MCP server lets AI agents (Claude Code, Claude Desktop, Cursor and others) search a VidcastX library, read transcripts and link to exact moments.

**Options**

- **A. Inside the API at** `/mcp` **(recommended).** A remote endpoint (Streamable HTTP) that takes the same API key as `/v1`. Nothing to install; works with every client that supports remote MCP servers.
- **B. A separate** `@vidcastx/mcp` **npm package.** Runs locally (stdio) and calls the public API with an API key. Works with clients that only support local servers; one more package to publish.
- **A now, B later** as a thin wrapper, if local-only clients ask for it.

**Questions for the owner**

- A, B, or A then B?
- Approve the official MCP TypeScript SDK (`@modelcontextprotocol/sdk`) as a new dependency?

> > >

---

> > > ## B1 · Your own IDs, passthrough data and list filters

**Milestone:** 1 · Uploads and metadata. **Labels:** Feature, ready-for-agent.

Developers need to link a VidcastX video to a record in their own app and find it again.

**What to build**

- Two new video fields, set on create and update:
  - `externalId`: up to 128 characters, indexed per organization, not unique.
  - `passthrough`: up to 1,000 characters of text the API stores and returns untouched.
- Both appear in every video response and in every webhook payload.
- `GET /v1/videos` gets filters: `status`, `folderId`, `externalId`, `createdAfter`, `createdBefore`.
- Cursor pagination (`cursor` in, `nextCursor` out) next to the existing `page`, which keeps working.
- New webhook events: `video.created`, `video.updated` and `video.processing`.

**Done when**

- [ ] API tests cover both fields on create and update, every filter, and cursor paging over several pages.
- [ ] Webhook tests cover the three new events.
- [ ] The docs (videos API and webhooks pages) are updated.

**Agent notes**

- Do not reuse the `videos.metadata` jsonb column: it is internal (`.claude/rules/response-hygiene.md`). Add new columns.
- Schema: `packages/database/src/schema/video-schema.ts`. Routes and shapes: `apps/api/src/modules/v1/videos/{model,service,presenter,index}.ts`.
- Webhook payloads are the `PublicVideo` from `presenter.ts`, so adding the fields to `presentVideo` covers them. Event types: `apps/api/src/webhooks/events.ts`; emit helper: `apps/api/src/modules/v1/videos/events.ts`.
- `video.processing` goes out when the transcoder first reports `processing` (`PATCH /internal/videos/:id/status` in `apps/api/src/modules/internal/index.ts`). Heartbeats repeat `processing`, so send it only on the transition.
- The dashboard's webhook form lists event types: `apps/app/src/features/developers`.

> > >

> > > ## B2 · Direct uploads

**Milestone:** 1 · Uploads and metadata. **Labels:** Feature, ready-for-agent. **Blocked by:** B1.

A developer's server creates an upload with its API key and hands the browser a URL. The browser uploads the file without any key. Today every upload step needs a session or an admin API key (`apps/api/src/modules/v1/videos/index.ts:65`).

**What to build**

- `POST /v1/uploads` with the new video's settings (title, description, folder, visibility, `externalId`, `passthrough`), `corsOrigin`, and `timeoutSeconds` (default one hour). It creates the draft video at once and returns `{ id, videoId, url, status, expiresAt }`. The `url` carries a secret upload token.
- The browser runs the existing multipart steps (init, sign-part, list-parts, complete, abort) under that URL, authorized by the upload token instead of a session or key, with CORS limited to `corsOrigin`.
- `GET /v1/uploads/:id`, `GET /v1/uploads` and `POST /v1/uploads/:id/cancel`.
- Statuses: `waiting`, then `completed` (the video is queued), or `cancelled`, `timed_out` or `errored`.
- A cron job times out stale uploads: it aborts the multipart upload and deletes the draft.
- Webhooks: `upload.created`, `upload.completed`, `upload.cancelled`, `upload.timed_out`.
- Docs page "Direct uploads" with a copy-paste example: a plain HTML page using Uppy against the upload URL.

Approach: S3 multipart signed by the API under the upload token. No new dependency, and Uppy's S3 plugin already speaks it. tus is out of scope.

**Done when**

- [ ] Tests run the whole browser flow with only the upload token, and refuse a wrong token, an expired upload, a cancelled upload and a wrong origin.
- [ ] The timeout cron aborts and cleans up (tested).
- [ ] Webhook tests cover the four events.
- [ ] The system test uploads through a direct upload.

**Agent notes**

- Reuse the multipart functions in `VideoService` (`apps/api/src/modules/v1/videos/service.ts`).
- Store the upload token as a SHA-256 hash, like API keys (`packages/database/src/schema/api-key-schema.ts`).
- CORS: the app-wide policy refuses unknown origins. The playback routes work around it with `allowAnyOrigin` and an `onRequest` preflight hook (`answerViewsPreflight`, registered in `apps/api/src/app.ts`); do the same per upload, using its `corsOrigin`.
- Cron jobs take a Redis lock first: `apps/api/src/modules/internal/cron.ts`.
- Rate-limit part signing per upload.

> > >

> > > ## B3 · Upload from a URL

**Milestone:** 1 · Uploads and metadata. **Labels:** Feature, ready-for-agent. **Blocked by:** B1.

**What to build**

- `POST /v1/videos` accepts `input: { url }` instead of a file upload. The API fetches the file into storage and queues it like an upload.
- Fetching runs on a new `video-ingest` BullMQ queue in the API process (like the webhook worker), streaming into `raw/` without holding the file in memory.
- The fetch goes through the webhook SSRF guard: http and https only, no private or special addresses, connect to the address that was checked, few redirects and each one re-checked.
- Limits: `INGEST_MAX_BYTES`, connect and total timeouts, and a `Content-Type` of `video/*` or `application/octet-stream`.
- The video stays `draft` while fetching. A failure marks it `failed` with a client-safe reason ("Could not fetch the source URL") and sends `video.failed`.
- `INGEST_ALLOW_PRIVATE_URLS` for development and tests, like `WEBHOOKS_ALLOW_PRIVATE_URLS`.

**Done when**

- [ ] Tests with a local file server: success, too large, wrong content type, a private address refused, a redirect to a private address refused, a timeout.
- [ ] The new settings are in `env.ts`, `.env.example`, `prod.env.example` and `docker-compose.prod.yml`.
- [ ] The videos docs are updated.

**Agent notes**

- SSRF guard: `apps/api/src/webhooks/url-guard.ts` and how `deliver.ts` pins the checked address.
- `uploadFile` in `packages/storage/src/index.ts` uses `@aws-sdk/lib-storage` `Upload` (multipart), but its parameter is typed `fs.ReadStream`; widen it to a `Readable` or add a sibling for web streams.
- New queue and job type: `packages/queue`.

> > >

> > > ## B4 · Cache playback lookups and playlists

**Milestone:** 2 · Delivery and throughput. **Labels:** Improvement, ready-for-agent.

Every playback request (metadata, master playlist, each rendition playlist, poster, captions) runs a database query with joins, and every playlist request also reads the playlist file from storage.

**What to build**

- Cache the playback lookup in Redis per playback ID with a short lifetime (about 60 seconds).
- Delete the cached entry whenever something a viewer can see changes: ready, failed, title or visibility edits, trash, restore, permanent delete, and AI writing captions or chapters.
- Cache playlist files read from storage (they never change after transcoding) with a long lifetime.
- A load script with no new dependency (`apps/api/scripts/playback-load.ts`, Bun `fetch`) simulates viewers fetching the master playlist, a rendition and segments, and prints p50 and p95 latency, requests per second and errors.

**Done when**

- [ ] A test proves a cached playback request makes no database query.
- [ ] Tests prove each change above shows on the next request. In particular, making a public video private refuses tokenless playback right away.
- [ ] The PR shows load-script numbers before and after.

**Agent notes**

- Lookup: `findPlayable` in `apps/api/src/modules/v1/playback/service.ts:89`. Playlist reads: `objectStorage().readText` in the same file.
- Places that change playback: `VideoService.updateMetadata`, `moveToTrash`, `restoreFromTrash` (`apps/api/src/modules/v1/videos/service.ts`), `deleteVideoPermanently` (`trash.ts`), the internal status endpoint (`apps/api/src/modules/internal/index.ts`), and the AI pipeline's caption and chapter writes (`apps/api/src/ai/pipeline.ts`).
- Security first: a stale cache must never let a now-private video play without a token. Invalidate on every visibility change; the short lifetime is only a backstop.

> > >

> > > ## B5 · More than one transcode at a time per organization

**Milestone:** 2 · Delivery and throughput. **Labels:** Improvement, ready-for-agent.

The dispatcher lets each organization run exactly one transcode at a time. A self-hosted install usually has one organization, so it transcodes one video at a time no matter how many workers or `CONCURRENT_JOBS` it has.

**What to build**

- New setting `MAX_TRANSCODES_PER_ORG` (default 2).
- The dispatcher lets each organization run up to that many at once and stays fair: it fills organizations in turns, oldest video first, so one busy organization cannot starve the others.
- Workers still cap the total through their own concurrency.

**Done when**

- [ ] Unit tests for the dispatch plan: one organization with five queued videos gets the limit; two organizations share fairly; videos already running count toward the limit.
- [ ] The dispatcher integration test passes.
- [ ] The setting is in `env.ts`, `.env.example`, `prod.env.example` and `docker-compose.prod.yml`, and the transcoding docs page explains it.

**Agent notes**

- `planDispatch` in `apps/api/src/modules/internal/dispatcher.ts:22` takes a set of busy organization IDs. Change it to running counts per organization.
- Tests: `apps/api/test/dispatcher.test.ts`. The stale-job reaper (`reaper.ts`) is unaffected.

> > >

> > > ## B6 · CDN-ready segment delivery

**Milestone:** 2 · Delivery and throughput. **Labels:** Feature (add ready-for-agent after Q1). **Blocked by:** Q1, B4.

Written for option A of Q1; adjust to the decision.

**What to build**

- `PLAYBACK_DELIVERY` (`presigned` by default, or `cdn`) and `PLAYBACK_CDN_URL`.
- In `cdn` mode, rendition playlists point at stable segment URLs on the CDN. The API serves those segments as the CDN's origin, streaming from storage, with `Cache-Control: public, max-age=31536000, immutable` for public videos. Range and HEAD requests work.
- Signed videos: the token travels in the URL; the API checks it as the origin, and edge templates check it at the CDN: a Cloudflare Worker, nginx (`secure_link` or `auth_request`), and Bunny token authentication.
- Docs page "Serving video through a CDN": Cloudflare with R2, Bunny, and nginx caching; what is cached and for how long; how signed videos stay private.

**Done when**

- [ ] Tests: playlist URLs in both modes; the segment route serves bytes with the right headers; signed segments refused without a token and with a bad one; path traversal refused.
- [ ] The PR shows the B4 load script against a local caching proxy, before and after.

**Agent notes**

- Playlist rewriting: `apps/api/src/modules/v1/playback/playlist.ts` (`resolvePlaylistKey` already refuses paths that leave the video's folder). Presigning: `renditionPlaylist` in `service.ts:212`.
- Cache rules today: `cacheControl` in `apps/api/src/modules/v1/playback/index.ts`.

> > >

> > > ## B7 · Storyboards for scrub previews

**Milestone:** 3 · Player and link cards. **Labels:** Feature, ready-for-agent.

A storyboard is a set of small frames shown above the timeline while the viewer scrubs.

**What to build**

- The transcoder takes a frame every few seconds (spacing grows with duration, so long videos stay at a few hundred frames), tiles them into JPEG sprite sheets, and writes a WebVTT file that maps each time range to a tile (`sheet.jpg#xywh=…`).
- Stored under `storyboards/{orgId}/{videoId}/` and recorded as the `storyboard` asset (the type already exists). Best effort like the poster: a failure never fails the job.
- Playback: `GET /v1/playback/:playbackId/storyboard.vtt`, with sheet URLs presigned (and the token carried for signed videos), and `storyboardUrl` in the playback metadata.
- Existing videos: `POST /v1/videos/:id/storyboard` (owner or admin, API keys qualify) queues a storyboard-only job from the kept source file.

**Done when**

- [ ] Transcoder unit tests cover the frame spacing, tile layout and VTT output.
- [ ] API tests cover the storyboard route for public, signed and missing cases, and the backfill endpoint.
- [ ] The system test finds a storyboard for its sample video.
- [ ] The playback docs are updated.

**Agent notes**

- FFmpeg filter chain along the lines of `fps=1/N,scale=160:-2,tile=10x10`.
- One asset per type per video (`asset_videoId_type_uidx`, `video-schema.ts:142`): record the VTT key as the asset and keep the sheets next to it.
- Follow the poster and preview pattern in `workers/transcoder/src/index.ts` and add `storyboardKey` to the `ready` report and the internal status endpoint's body.
- Storyboard-only jobs: add a job kind to `TranscodeJobData` in `packages/queue`; the source stays at `raw/{orgId}/{videoId}.{ext}`.

> > >

> > > ## B8 · The @vidcastx/player package

**Milestone:** 3 · Player and link cards. **Labels:** Feature (add ready-for-agent after Q2). **Blocked by:** Q2, B7.

**What to build**

- New package `packages/player`, published to npm as `@vidcastx/player`, plus a CDN build that works from one script tag.
- A web component: `<vidcastx-player playback-id="pb_…" token="…" api-url="https://…">`, with attributes for start time, autoplay, muted, loop and a poster override.
- A React wrapper: `@vidcastx/player/react`.
- It loads the playback metadata and plays HLS (natively on Safari, hls.js elsewhere).
- Features:
  - chapters marked on the timeline and listed in a menu
  - storyboard thumbnails while scrubbing
  - captions menu (all tracks), quality menu, playback speed
  - keyboard shortcuts, picture-in-picture, fullscreen
  - theming with CSS variables
  - the view beacon to the existing views endpoint
- Accessible: every control reachable by keyboard and labelled.
- Events for developers: `play`, `pause`, `ended`, `timeupdate`, `chapterchange`, `error`.

**Done when**

- [ ] Unit tests for the logic outside the UI: metadata to tracks and chapters, URL building, the beacon.
- [ ] A test page in the repository plays a public and a signed video.
- [ ] The PR reports the bundle size.
- [ ] The package README and a docs page exist; release-please knows the package.

**Agent notes**

- Port, do not rewrite: `apps/app/src/features/player` (`use-hls-playback.ts` with its fatal-error retries, `utils/playback-source.ts`), `features/watch/utils/viewer-id.ts` and `features/watch/hooks/use-record-view.ts`.
- The package stands alone: no `packages/ui`, no Tailwind.
- Release config: `release-please-config.json`.

> > >

> > > ## B9 · Use the player in the app

**Milestone:** 3 · Player and link cards. **Labels:** Feature, ready-for-agent. **Blocked by:** B8.

**What to build**

- The watch page, the embed page and the dashboard's video page use `@vidcastx/player` (workspace dependency).
- The share card offers the web-component snippet next to the iframe snippet.
- The chapters list and the transcript panel still seek the player, through its API.
- `apps/app/src/features/player` is removed once nothing uses it.

**Done when**

- [ ] The app's existing watch, embed and video-page tests pass.
- [ ] The PR notes a manual check: the watch page, the embed inside a page on another origin, and seeking from the transcript in the dashboard.

**Agent notes**

- Users of the current player: `features/watch/components/public-player.tsx`, `features/videos/components/video-player-panel.tsx`, and the `VideoPlayerHandle` seek handle used by the chapters list and transcript panel.
- Share snippets: `apps/app/src/lib/share-links.ts`.

> > >

> > > ## B10 · Link cards: oEmbed and Open Graph

**Milestone:** 3 · Player and link cards. **Labels:** Feature, ready-for-agent.

A shared watch link should unfurl as a rich card with a poster and title, and play inline where the app allows an embedded player.

**What to build**

- `GET /oembed?url=…&maxwidth=…&maxheight=…&format=json` on the app: type `video`, iframe HTML of the embed page, title, thumbnail, width and height, provider name. Unknown links and private (signed) videos get 404.
- The watch page `<head>` gets:
  - an oEmbed discovery link
  - Open Graph tags: `og:title`, `og:description`, `og:image` (poster), `og:video` (embed URL, type `text/html`) with width and height
  - a player card: `twitter:card=player`, `twitter:player` (embed URL) with width and height
- Only public videos get cards; all URLs are absolute.
- Known limit: Discord and some other apps play inline only from a direct MP4 file, which needs the MP4 downloads item (not approved yet). They still show the card.

**Done when**

- [ ] Tests for the oEmbed handler: public, private, unknown, `maxwidth` and `maxheight`.
- [ ] The watch-head tests cover the new tags.
- [ ] The PR notes a manual check with an Open Graph checker and an oEmbed checker.

**Agent notes**

- Head tags: `apps/app/src/features/watch/utils/watch-head.ts` and its test.
- The oEmbed route is a TanStack Start server route in `apps/app/src/routes/`; load data with the existing `loadPlayback` server function (`features/watch/api/playback.functions.ts`).

> > >

> > > ## B11 · Local and OpenAI-compatible LLMs

**Milestone:** 4 · AI. **Labels:** Feature, ready-for-agent.

Transcription and embeddings already accept any OpenAI-compatible server, but chapters and summaries work only with Anthropic. With this batch the whole AI pipeline can run offline.

**What to build**

- New settings `AI_LLM_BASE_URL` and `AI_LLM_API_KEY` (optional for local servers), next to `AI_LLM_MODEL`. Optional `AI_LLM_PROVIDER` (`anthropic` or `openai-compatible`); when unset, a base URL means OpenAI-compatible and `ANTHROPIC_API_KEY` means Anthropic, as today.
- The OpenAI-compatible provider asks for JSON, validates it with the same insights schema, retries once with a repair prompt on invalid output, and fails with a clear error after that.
- The provider name stored on the AI job reflects the provider actually used.
- Docs: a working Ollama setup and a vLLM example, plus a fully offline setup (a local Whisper-compatible server for speech-to-text and local embeddings).

**Done when**

- [ ] Provider tests against the fake AI server: valid JSON; invalid then valid; invalid twice.
- [ ] Config tests cover provider selection.
- [ ] The settings are in `env.ts`, `.env.example`, `prod.env.example` and `docker-compose.prod.yml`.
- [ ] The AI configuration docs page is updated.

**Agent notes**

- Config: `resolveAiConfig` in `apps/api/src/ai/config.ts` (`llm` is Anthropic-only at line 66).
- Providers: `apps/api/src/ai/providers/anthropic.ts` and `openai-compatible.ts`. `InsightsProvider`: `apps/api/src/ai/types.ts`.
- `STAGE_PROVIDER` in `apps/api/src/ai/stages.ts` hard-codes `anthropic` for `generate_metadata`; derive it from the config.
- Fake server: `apps/api/test/helpers/fake-ai.ts`.

> > >

> > > ## B12 · Many caption tracks per video

**Milestone:** 4 · AI. **Labels:** Feature, ready-for-agent.

A video can hold only one caption track today, because the asset table allows one asset per type per video. Captions need their own table.

**What to build**

- New `caption_track` table: video, language, label, source (`generated`, `translated` or `uploaded`), storage key, timestamps. One track per language per video.
- A data migration moves existing `captions` assets into it.
- Playback: one subtitles rendition per track in the master playlist; the metadata lists every track; caption files and subtitle playlists are looked up by language.
- API:
  - `GET /v1/videos/:id/captions` lists tracks.
  - `POST /v1/videos/:id/captions` uploads your own WebVTT for a language (validated, size-limited) and replaces an existing track in that language.
  - `DELETE /v1/videos/:id/captions/:language` removes one (owner or admin, API keys qualify).
- New webhook event `video.captions.ready` when a track is added, with its language and source.
- The AI pipeline writes its generated track through the new table.

**Done when**

- [ ] The migration, including the data move, is committed with the schema.
- [ ] Tests: two tracks appear in the master playlist and the metadata; upload, replace and delete work; signed videos carry the token on every caption URL; the webhook fires.
- [ ] The playback and videos docs are updated.

**Agent notes**

- The one-track limit: `asset_videoId_type_uidx` in `packages/database/src/schema/video-schema.ts:142`.
- AI writes captions in `apps/api/src/ai/pipeline.ts` (around line 75) as a `captions` asset; switch it to the new table.
- Playback assumes one track: `Playable.captions` in `apps/api/src/modules/v1/playback/service.ts` and `addSubtitleRendition` in `playlist.ts`. Generalize both to a list.
- Use the `migration-runner` agent for the migration.

> > >

> > > ## B13 · Caption translation

**Milestone:** 4 · AI. **Labels:** Feature, ready-for-agent. **Blocked by:** B11, B12.

**What to build**

- A `translate` AI stage (the job type already exists): the LLM translates caption cues into a target language and keeps every cue's timing. Cues go in batches; the count and order are checked; a failed batch is retried once.
- `POST /v1/videos/:id/captions/translate` with `{ languages: ["es", "fr"] }` (owner or admin, API keys qualify) queues it. Each finished language becomes a `translated` track and sends `video.captions.ready`.
- `AI_CAPTION_LANGUAGES` (for example `es,fr,de`): languages translated automatically after every transcript.
- Token use is recorded on the `ai_job` row; the insights status shows translation progress.

**Done when**

- [ ] Tests with the fake AI: translation keeps timings; a mismatched cue count retries, then fails cleanly; automatic languages run after the transcript; the endpoint refuses when AI is off, the video is not ready, or it has no captions.
- [ ] The setting is wired everywhere settings live, and the AI docs cover translation.

**Agent notes**

- Stages and planning: `apps/api/src/ai/stages.ts` (`AI_STAGES`, `plannedStages`), runner in `pipeline.ts`, scheduling in `schedule.ts`.
- VTT helpers: `apps/api/src/ai/vtt.ts`.

> > >

> > > ## B14 · MCP server

**Milestone:** 4 · AI. **Labels:** Feature (add ready-for-agent after Q3). **Blocked by:** Q3, B3.

Written for option A of Q3; adjust to the decision.

**What to build**

- `/mcp` on the API (Streamable HTTP), authenticated with an API key like `/v1`.
- Tools:
  - `search_videos(query, limit)`: moments with timestamps.
  - `list_videos(filters)` and `get_video(videoId)`.
  - `get_transcript(videoId, from?, to?)`.
  - `get_insights(videoId)`: summary, chapters, topics.
  - `get_watch_link(videoId, atSeconds)`: a watch URL that starts at that moment, with a token for private videos.
  - `create_video_from_url(url, title?)` (uses B3).
  - `update_video(videoId, title?, description?, visibility?)`.
- Nothing destructive: no trash and no delete.
- Docs page: connecting Claude Code, Claude Desktop, Cursor and other MCP clients.

**Done when**

- [ ] Tests call every tool through an MCP client against the test server.
- [ ] Unauthenticated calls and calls for another organization's videos are refused.
- [ ] Tool outputs follow `.claude/rules/response-hygiene.md` (no storage keys, no internal fields).

**Agent notes**

- Reuse the services behind `/v1` rather than calling HTTP: search (`apps/api/src/ai/search.ts`), transcript and insights (`apps/api/src/ai/read.ts`), videos (`VideoService`, `presentVideo`).
- Principal resolution: `resolvePrincipal` in `apps/api/src/auth/principal.ts`.

> > >
