# Vidcastx: product statement

Vidcastx is open-source (MIT), self-hostable video infrastructure. You upload a video or go live, it is transcoded into adaptive HLS, and it plays back securely from your own S3-compatible storage through a public watch page, an embed, the Vidcastx player or your own player. A developer API, webhooks and optional AI features sit on top.

It is Mux-shaped: when a resource, endpoint or event needs a design, the Mux model (playback IDs, public or signed playback, signed webhooks) is the reference, and it deviates only for self-hosting or readability. It is also a finished showcase: a complete platform whose every stage is plain, readable code.

The plan and progress live in [`tasks/todo.md`](tasks/todo.md). How it works is documented in [`apps/docs`](apps/docs), and code conventions in [`.claude/rules/`](.claude/rules/).

## Audience

1. Developers embedding video in a product (course platforms, SaaS onboarding and demo videos, internal tools) who want to run the infrastructure themselves.
2. Teams that must keep video on infrastructure they control: agencies, publishers, schools and regulated organizations, for cost, privacy or data-residency reasons.
3. Engineers learning how video infrastructure works, who clone the repository to read a real upload, transcode, HLS, live and playback pipeline.

## Principles

- **Self-host first.** `docker compose up` runs the whole stack. Every required dependency is open source and runs locally, and any S3-compatible store works. Cloud services are optional adapters.
- **The API orchestrates and never touches video bytes.** Uploads go from the client to storage, transcoding happens in workers, and delivery reads from storage through presigned URLs.
- **Private by default.** The bucket is never public. New videos need a signed playback token. API responses expose explicit allowlists, never database rows.
- **AI is optional.** The core pipeline never depends on it. With no provider configured, everything else works unchanged.
- **Narrow and solid.** A feature ships with tests, docs and a working path through the web app.

## V1 scope

### In

- **Upload.** Resumable S3 multipart uploads from the browser, with presigned part URLs.
- **Transcode.** FFmpeg to an HLS ABR ladder (up to 1080p, never above the source), a poster, a hover preview and a speech audio track. Fair scheduling (one active transcode per organization), retries and a stale-job reaper.
- **Playback.** Playback IDs with a `public` or `signed` policy, playlists served by the API with presigned segments, signed JWT playback tokens, and WebVTT captions as an HLS subtitle track.
- **Share.** A public watch page at `/v/:playbackId` and an embed at `/embed/:playbackId`, with deduplicated view counting.
- **AI (optional, hosted).** Speech-to-text through any OpenAI-compatible endpoint, embeddings through any OpenAI-compatible endpoint, and chapters and a summary with Claude. Semantic search across the library, with a text fallback.
- **Developer surface.** Organization-scoped API keys, HMAC-signed webhooks with retries and a delivery log, and a generated OpenAPI reference.
- **Teams.** Organizations, members, invitations and the roles owner, admin and member. Email and password sign-in, with GitHub and Discord when configured. SMTP email (Mailpit in development).
- **Library.** Nested folders and a trash with 30-day retention.
- **Self-hosting.** `docker-compose.prod.yml` with `prod.env.example`, migrations that run before the API starts, `/health` and `/ready`, and a system test (`pnpm test:system`) that drives the whole stack.

### Added after v1 (approved by the owner)

- **Live streaming.** RTMP, RTMPS, SRT and WebRTC (WHIP) ingest through MediaMTX, HLS, Low-Latency HLS and WebRTC (WHEP) playback, a DVR window, live captions, recordings saved as videos, simulcast, and several ingest servers and live workers.
- **Player.** The `@vidcastx/player` web component and React wrapper, published to npm.
- **Delivery.** Uploads from a URL, direct uploads, CDN delivery with the API as the origin, oEmbed.
- **Agents.** An MCP server on the API.
- **Operations.** Scheduled backups, managed Postgres and Redis, scoped service accounts, signed and scanned images.

### Out

These are explicitly not part of Vidcastx v1:

- **Billing and usage metering.**
- **Distribution:** cross-posting on-demand videos to other platforms, and a built-in CDN. Put your own CDN in front (live streams can be simulcast).
- **DRM.** Signed playback restricts who gets a stream; segments are not encrypted.
- **Advanced analytics:** watch time, engagement, quality-of-experience metrics. The only metric is a deduplicated view count per video.
- Also left out: deployment kits (Terraform, Helm), local-model support for chapters and summaries, chunked parallel transcoding (`workers/transcoder/ROADMAP.md`), API client SDKs, and a hosted Vidcastx cloud.

Anything outside the "In" list needs the owner's approval before it is built.

## Done

V1 is done when, on a clean machine, `docker compose -f docker-compose.prod.yml up` brings the stack up healthy and the system test passes: sign up, create an API key, upload a clip, receive a signed `video.ready` webhook, play it, search it, trash it and delete it. The documentation matches that behavior.
