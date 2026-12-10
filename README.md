# Vidcastx

**Self-hostable video infrastructure.** Upload a video, get adaptive HLS streaming, a public watch page and embed, signed webhooks and an API, all running on your own servers and your own S3-compatible storage.

## Features

- **Resumable uploads.** Multipart uploads go from the browser straight to S3 with presigned part URLs.
- **FFmpeg transcoding.** An adaptive HLS ladder up to 1080p, a poster, a hover preview and a speech track, produced by a worker you can scale.
- **Secure playback.** Playback IDs with a `public` or `signed` policy. The API serves the playlists and presigns every segment, so the bucket stays private. Signed playback uses short-lived JWT tokens you mint from your backend.
- **Watch and embed.** A public watch page at `/v/:playbackId` and an embeddable player at `/embed/:playbackId`, with deduplicated view counts.
- **AI (optional).** Transcripts and captions (OpenAI-compatible speech-to-text), chapters and a summary (Claude), and semantic search (OpenAI-compatible embeddings, with a plain-text fallback). Nothing else depends on it.
- **Developer surface.** Organization-scoped API keys, HMAC-signed webhooks with retries and a delivery log, and a generated OpenAPI reference.
- **Teams.** Organizations, members, invitations and the roles owner, admin and member. Email through any SMTP server (Mailpit in development). Folders and a 30-day trash.
- **Operable.** One `docker-compose.prod.yml`, `/health` and `/ready` probes, forward-only migrations and a system test that drives the whole stack.

What it deliberately does not do: live streaming, billing, content distribution and advanced analytics. See [IDEA.md](IDEA.md).

## Architecture

```mermaid
flowchart LR
  browser["Browser"] --> app["Web app<br/>apps/app"]
  app --> api["API (Elysia on Bun)<br/>apps/api"]
  browser -->|"presigned multipart upload"| storage[("S3-compatible storage<br/>(private bucket)")]
  browser -->|"presigned HLS segments"| storage
  api --> postgres[("PostgreSQL + pgvector")]
  api --> redis[("Redis + BullMQ")]
  redis -->|"video-transcode"| worker["Transcoder (FFmpeg)<br/>workers/transcoder"]
  storage --> worker
  worker -->|"HLS, poster, preview, audio"| storage
  worker -->|"status callbacks"| api
  api -->|"signed webhooks"| hooks["Your endpoints"]
  api -.->|"optional"| ai["AI providers"]
```

The API orchestrates and never touches video bytes. See the [architecture docs](apps/docs/content/docs/architecture/overview.mdx) for the queues, the scheduler and the storage layout.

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

The web app is at <http://localhost:4000> and the API at <http://localhost:4001>. For a real deployment, put a reverse proxy with TLS in front and serve the web app and the API on one host name (`/api/*` to the API, the rest to the web app): with two host names, signing in loops. The self-hosting guide explains every variable, `S3_PUBLIC_ENDPOINT`, upgrades and backups.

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

The docs site is in `apps/docs` and runs offline: `pnpm dev:docs` serves it at <http://localhost:4002>. It covers the quickstart, self-hosting, email and AI configuration, core concepts, webhooks, the API reference and the architecture.

## Contributing

Branch from `dev`, open a pull request into `dev`, and use a [Conventional Commits](https://www.conventionalcommits.org) title. `main` is the release branch; release-please turns the commits merged there into versioned releases and a changelog. Repository conventions live in [CLAUDE.md](CLAUDE.md) and `.claude/rules/`.

## Security

Do not report vulnerabilities in public issues. Use [GitHub private vulnerability reporting](https://github.com/pixelactstudio/vidcastx/security/advisories/new) or the contact route in [.github/SECURITY.md](.github/SECURITY.md).

## License

[MIT](LICENSE) © 2024-2026 Pixelact Studio.
