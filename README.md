# Vidcastx

**Self-hostable video infrastructure.** Upload a video or go live, get adaptive HLS streaming, a player, a public watch page and embed, signed webhooks and an API, all running on your own servers and your own S3-compatible storage.

## Features

- **Uploads.** Resumable multipart uploads straight from the browser to S3 with presigned part URLs, direct uploads that need no API key in the browser, and uploads from a URL that the API fetches.
- **FFmpeg transcoding.** An adaptive H.264 HLS ladder up to 1080p (never above the source), a poster, a hover preview, a scrub storyboard and a speech track, from a worker you can scale. Transcodes are shared fairly between organizations.
- **Secure playback.** Playback IDs with a `public` or `signed` policy. The API serves the playlists and presigns every segment, so the bucket stays private, or acts as the origin of your CDN. Signed playback uses short-lived JWT tokens you mint from your backend.
- **Player, watch page and embed.** The `@vidcastx/player` web component and React wrapper (chapters, storyboard, captions, quality, live DVR), a public watch page at `/v/:playbackId`, an embed at `/embed/:playbackId`, oEmbed and deduplicated view counts.
- **Live streaming (optional).** Ingest over RTMP, RTMPS and SRT, or from a browser over WebRTC (WHIP). HLS, Low-Latency HLS or WebRTC playback, a DVR window, live captions, a recording of every session as a normal video, simulcast to other platforms, and several ingest servers.
- **AI (optional).** Transcripts, generated and translated captions (OpenAI-compatible speech-to-text), chapters and a summary (Claude or any OpenAI-compatible chat model), and semantic search (OpenAI-compatible embeddings, with a plain-text fallback). Nothing else depends on it.
- **Developer surface.** Organization-scoped API keys, HMAC-signed webhooks with retries and a delivery log, a generated OpenAPI reference, and an MCP server for AI agents.
- **Teams.** Organizations, members, invitations and the roles owner, admin and member. Sign-in with email and password, GitHub and Discord. Email through any SMTP server (Mailpit in development). Folders and a 30-day trash.
- **Operable.** One `docker-compose.prod.yml` (amd64 and arm64), `/health` and `/ready` probes, migrations that run before the API starts, scheduled backups, signed images, and system suites that install, upgrade and restore the whole stack in CI.

What it deliberately does not do: billing and usage metering, publishing on-demand videos to other platforms, a built-in CDN, DRM, and analytics beyond a view count. See [IDEA.md](IDEA.md).

## Architecture

```mermaid
flowchart LR
  browser["Browser or player"] --> proxy["Reverse proxy<br/>(one host name)"]
  proxy --> app["Web app<br/>apps/app"]
  proxy -->|"/api/*"| api["API (Elysia on Bun)<br/>apps/api"]
  browser -->|"presigned multipart upload"| storage[("S3-compatible storage<br/>(private bucket)")]
  browser -->|"presigned HLS segments<br/>(or through your CDN)"| storage
  api --> postgres[("PostgreSQL + pgvector")]
  api --> redis[("Redis + BullMQ")]
  redis -->|"video-transcode"| worker["Transcoder (FFmpeg)<br/>workers/transcoder"]
  storage --> worker
  worker -->|"HLS, poster, preview, storyboard, audio"| storage
  worker -->|"status callbacks"| api
  encoder["Encoder or browser<br/>(RTMP, SRT, WHIP)"] -.->|"live, optional"| mediamtx["MediaMTX"]
  mediamtx -.-> live["Live worker (FFmpeg)<br/>workers/live"]
  live -.->|"recordings"| storage
  api -->|"signed webhooks"| hooks["Your endpoints"]
  api -.->|"optional"| ai["AI providers"]
```

The API orchestrates and never touches video bytes. See the [architecture docs](apps/docs/content/docs/architecture/overview.mdx) for the queues, the scheduler, live streaming and the storage layout.

## Self-host

You need Docker with Compose, `git` and `openssl`.

No release is published yet: there is no `vX.Y.Z` tag and no release image on ghcr.io. Until v1 is out, build the images from the `dev` branch:

```bash
# 1. Get the code
git clone --branch dev https://github.com/pixelactstudio/vidcastx.git
cd vidcastx

# 2. Create the configuration and fill in the secrets (see the comments in prod.env.example;
#    `openssl rand -hex 32` makes a good one). Keep VIDCASTX_TAG=local: it builds the images here.
cp prod.env.example prod.env
$EDITOR prod.env

# 3. Build the images and start everything
docker compose -f docker-compose.prod.yml --env-file prod.env up -d --build
```

Once a release exists, check out its tag, set `VIDCASTX_TAG` to its version and drop `--build`: the images (amd64 and arm64) are then pulled from `ghcr.io/pixelactstudio`. The [install guide](apps/docs/content/docs/self-hosting/install.mdx) has both paths.

The web app is at <http://localhost:4000> and the API at <http://localhost:4001>. For a real deployment, put a reverse proxy with TLS in front and serve the web app and the API on one host name (`/api/*` to the API, the rest to the web app): with two host names, signing in loops. The [self-hosting guide](apps/docs/content/docs/self-hosting/index.mdx) explains every variable, `S3_PUBLIC_ENDPOINT`, live streaming, managed databases, upgrades and backups.

## Development

Needs Node.js 24 (`.node-version`), pnpm 11 (`corepack enable`), Bun, Docker and FFmpeg.

```bash
git clone https://github.com/pixelactstudio/vidcastx.git
cd vidcastx
cp .env.example .env
pnpm install
docker compose up -d      # Postgres, Redis, MinIO, Mailpit
pnpm db:migrate
pnpm dev
```

| Service        | URL                             |
| -------------- | ------------------------------- |
| Web app        | <http://localhost:4000>         |
| API            | <http://localhost:4001>         |
| OpenAPI viewer | <http://localhost:4001/openapi> |
| Docs           | <http://localhost:4002>         |
| MinIO console  | <http://localhost:9001>         |
| Mailpit inbox  | <http://localhost:8025>         |

The example configuration is for local development only. Replace every secret before using a shared environment. Run several branches side by side with `pnpm worktree:new <branch>`.

## Tests

Formatting, lint, type checks, tests and builds run in GitHub Actions on every pull request, not on your machine: commit, push and read the checks. The unit tests cover pure logic; the integration tests run against real Postgres, Redis and MinIO started by Testcontainers; the system suites drive a freshly built production stack (API, browser and self-host install and upgrade). CI's Autofix job formats, generates database migrations and updates the lockfile, and commits each fix on the pull request's branch. See [Contributing](apps/docs/content/docs/contributing/index.mdx#checks).

## Documentation

The docs site is in `apps/docs` and runs offline: `pnpm dev:docs` serves it at <http://localhost:4002>. It is not hosted yet, so read the MDX sources under [`apps/docs/content/docs`](apps/docs/content/docs) on GitHub or run it locally. It covers the quickstart, self-hosting, live streaming, email and AI configuration, core concepts, webhooks, the player, the API reference and the architecture.

## Contributing

Branch from `dev`, open a pull request into `dev`, and use a [Conventional Commits](https://www.conventionalcommits.org) title. `main` is the release branch; release-please turns the commits merged there into versioned releases and a changelog. Repository conventions live in [CLAUDE.md](CLAUDE.md) and `.claude/rules/`.

## Security

Do not report vulnerabilities in public issues. Use [GitHub private vulnerability reporting](https://github.com/pixelactstudio/vidcastx/security/advisories/new); [.github/SECURITY.md](.github/SECURITY.md) has the policy.

## License

[MIT](LICENSE) © 2024-2026 Pixelact Studio. The transcoder and live worker images also ship FFmpeg under the GPL; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
