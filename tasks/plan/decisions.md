# Decisions

The owner accepted every recommendation on 2026-12-08 and asked that the remaining open questions be settled by the agents doing the work, with the reasoning written in the pull request.

| #   | Question                                    | Decision                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | How should video segments reach a CDN?      | **A. Two delivery modes.** `presigned` (default, today's behavior) and `cdn` with `PLAYBACK_CDN_URL`: stable segment URLs, the API acts as the CDN's origin with immutable cache headers. Signed videos carry the token in the URL; the origin checks it, and edge templates (Cloudflare Worker, nginx, Bunny) check it at the CDN. |
| Q2  | What should `@vidcastx/player` be built on? | **A. Video.js v10.** At build time, check its current release, license and HLS support. If it turns out unusable, fall back to Media Chrome (B), then to our own controls on hls.js (C), and say why in the pull request.                                                                                                           |
| Q3  | Where should the MCP server live?           | **A. Inside the API at `/mcp`** (Streamable HTTP, same API keys as `/v1`). A separate stdio package can come later if asked for.                                                                                                                                                                                                    |
| Q4  | Toolchain                                   | **A. Vite+ for everything**, like `~/code/pixelactstudio`: `vp lint` (Oxlint), `vp fmt` (Oxfmt), `vp test` (Vitest) in every workspace including the API, Vite+ git hooks. The API tests move from `bun test` to Vitest; the API still runs on Bun.                                                                                 |
| Q5  | Test seams                                  | **Confirmed as proposed** in `test-suite-and-ci.md` (section Q5). Add a seam only when a new batch creates a new public interface, and name it in the pull request.                                                                                                                                                                 |
| Q6  | How to package low-latency HLS              | **Prototype A and B, measure, pick** (A: FFmpeg publishes each rendition into MediaMTX, which packages LL-HLS; B: LL-HLS in passthrough mode only). The L9 pull request records the measurements and the choice.                                                                                                                    |

## Approved dependencies

Development: `vite-plus`, `vitest` (API), `testcontainers` and its Postgres, Redis and MinIO modules, `@playwright/test`, `knip`, `squawk-cli`.

Runtime: `@modelcontextprotocol/sdk` (B14), the player library chosen under Q2 (B8), and `@testing-library/*` for app component tests.

In CI only, as Docker images or pinned actions (no package): gitleaks, Semgrep, actionlint, shellcheck, OWASP ZAP, k6, MediaMTX (`bluenviron/mediamtx`, pinned).

## Other settled points

- Live streaming uses MediaMTX (MIT) for ingest and recording, never an AGPL server.
- GitHub-hosted runners only (the repository is public, so they are free). No paid runners.
- Signed (private) videos in CDN mode: cached only behind the edge token check; without a configured edge check they stay presigned.
