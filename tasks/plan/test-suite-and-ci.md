# Vidcastx test suite and CI: decisions Q4–Q5, batches T1–T8

Approved 2026-12-08. Every part of Vidcastx is tested at three levels, and all of it runs in GitHub Actions on every pull request. The CI is modelled on `pixelactstudio/pixelactstudio` (local clone: `~/code/pixelactstudio`). These batches come before the feature batches (B) and the live batches (L), which are built test-first on top of them.

Like the other plan document, each section is ready to become one issue once the workspace has room under Linear's free-plan issue limit.

## How every batch is built (T, B and L)

- **Test-first with the** `tdd` **skill.** One failing test, the least code that passes it, repeat. Vertical slices, never all tests first.
- **Only at agreed seams.** No test is written at a seam the owner has not confirmed (Q5).
- **Behavior, not internals.** Tests go through public interfaces. Expected values come from the spec or a worked example, never recomputed the way the code computes them.
- **Done means green in CI.** A batch is finished only when its unit, integration and system tests pass in CI on its pull request, not only locally.

## The three levels

| Level       | What it covers                                      | Real dependencies                                                                                                                 | Files                        |
| ----------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Unit        | Pure logic: no network, disk, database or clock     | None                                                                                                                              | `*.test.ts` next to the code |
| Integration | One service or package through its public interface | Postgres with pgvector, Redis, MinIO, FFmpeg and MediaMTX in containers (Testcontainers); a fake AI server and a webhook receiver | `*.integration.test.ts`      |
| System      | The whole product built from the production images  | Everything, through `docker-compose.prod.yml`                                                                                     | `apps/system`                |

## Order

| #   | Title                                               | Blocked by |
| --- | --------------------------------------------------- | ---------- |
| Q4  | Toolchain: adopt Vite+ like pixelactstudio?         | –          |
| Q5  | Confirm the test seams                              | –          |
| T1  | Vite+ toolchain: lint, format, git hooks            | Q4         |
| T2  | Test layout and the shared testing package          | Q4, T1     |
| T3  | Unit and integration tests at the agreed seams      | T2, Q5     |
| T4  | System test suite: API, browser and self-host       | T2         |
| T5  | CI: plan, checks and tests on every pull request    | T1, T2     |
| T6  | CI: images and system tests on every pull request   | T4, T5     |
| T7  | Nightly: full suites, security scans and load tests | T6         |
| T8  | Release images to GitHub Container Registry         | T6         |

---

> > > ## Q4 · Toolchain: adopt Vite+ like pixelactstudio?

**Labels:** wayfinder:grilling. **Assignee:** owner. **Unblocks:** T1, T2.

Today Vidcastx lints with ESLint 9, formats with Prettier 3, runs hooks with Husky and lint-staged, and tests the API with `bun test` and everything else with Vitest. pixelactstudio uses Vite+ (`vp`) for all of it.

**Options**

- **A. Vite+ for everything (recommended).** `vp lint` (Oxlint, with type-aware rules), `vp fmt` (Oxfmt), `vp test` (Vitest) in every workspace including the API, and Vite+ git hooks. The same tooling as pixelactstudio. Vitest projects give the unit and integration split, tags, sharding, coverage and JSON reports CI needs. The API tests move off `bun test`; the port is mechanical (39 `bun:test` imports, 7 `spyOn`, no `Bun.*` calls in the API source), and the system tests still run the API on Bun.
- **B. Vitest everywhere, keep ESLint, Prettier and Husky.**
- **C. Keep every tool as it is**; only restructure the tests and CI. The API stays on `bun test`.

**New development dependencies to approve**

- `vite-plus` (A only), `vitest` in the API (A and B)
- `testcontainers` with its Postgres, Redis and MinIO modules
- `@playwright/test`
- `knip`, `squawk-cli`

These run as Docker images in CI and need no package: gitleaks, Semgrep, actionlint, shellcheck, OWASP ZAP, k6.

> > >

> > > ## Q5 · Confirm the test seams

**Labels:** wayfinder:grilling. **Assignee:** owner. **Unblocks:** T3, and every later batch's tests.

The `tdd` skill writes tests only at seams the owner has agreed. Proposed seams:

**Unit**

- API: playlist rewriting (`playback/playlist.ts`), dispatch planning (`planDispatch`), webhook address checks (`webhooks/url-guard.ts`), webhook signatures (`webhooks/signature.ts`), playback tokens (`playback/token.ts`), AI chunking, WebVTT and stage planning (`ai/chunking.ts`, `ai/vtt.ts`, `ai/stages.ts`), presenters and failure reasons, role parsing.
- Transcoder: FFmpeg argument builders, the quality ladder (`ffmpeg/variants.ts`), probe parsing, progress math, storyboard tiling.
- App: feature utilities (request builders, formatters, start-time parsing), Zod validators, stores.
- Player: metadata to tracks and chapters, URL building, the view beacon, live states.
- Live: the stream status rules and the FFmpeg live arguments.

**Integration**

- API: every `/v1`, `/internal` and `/mcp` route through the app's request handler, plus the crons (dispatcher, reaper, trash purge) and workers (webhooks, AI, ingest) through their public functions, with real Postgres, Redis and MinIO.
- Packages: storage against MinIO, queues against Redis, the M2M client, auth emails through a fake SMTP server, migrations replayed on an empty database.
- Transcoder: the job handler with real FFmpeg on generated clips, MinIO and a fake API.
- Live worker: real FFmpeg and a MediaMTX container.
- App: feature components through their rendered output (Testing Library), with the network faked at the API client.
- Player: in a real browser, playing generated HLS.

**System**

- The public REST API, webhooks and playback URLs, used the way a developer uses them.
- The web app in a browser (Playwright).
- Live: FFmpeg pushes a stream into the stack, a viewer plays it, the recording becomes a video.
- Self-host: a fresh start on empty volumes, and an upgrade from the previous release.

**Question for the owner:** confirm these seams, or name the ones to add or drop.

> > >

---

> > > ## T1 · Vite+ toolchain: lint, format, git hooks

**Labels:** Improvement, ready-for-agent after Q4. **Blocked by:** Q4.

Written for option A of Q4; adjust to the decision.

**What to build**

- `vp lint` (Oxlint) replaces ESLint 9. Port the current posture: strict TypeScript with type-aware rules, no explicit `any`, no non-null assertions, unused imports, unicorn, regexp, React, React Hooks and jsx-a11y. List any rule Oxlint cannot express and agree what replaces it.
- `vp fmt` (Oxfmt) replaces Prettier, keeping a print width of 120, double quotes, trailing commas, sorted imports and Tailwind class sorting where supported.
- Vite+ git hooks replace Husky and lint-staged:
  - pre-commit runs the staged checks and refuses a schema change without a migration
  - pre-push runs the type check and lint
  - the existing post-merge, post-checkout and pre-rebase behavior is kept
- knip (unused files, exports and dependencies) and sherif (workspace consistency) become root tasks, cached by Turbo.
- `.claude/rules/tooling.md`, `CLAUDE.md` and the contributing docs describe the new commands.

**Done when**

- [ ] The reformat lands as its own commit, separate from the config change.
- [ ] `vp lint`, `vp fmt --check`, knip and sherif pass on the whole repository.
- [ ] The hooks run on commit and push.

**Agent notes**

- Reference setup: the root `vite.config.ts`, `tooling/vite-config/`, `.vite-hooks/` and the root `package.json` scripts of `~/code/pixelactstudio`.
- Current config: `tooling/eslint-config/`, `tooling/prettier/`, `.husky/`, `.lintstagedrc`.
- `packages/ui/src/components/**` is vendored shadcn code: use path overrides, never edit those files.

> > >

> > > ## T2 · Test layout and the shared testing package

**Labels:** Improvement, ready-for-agent after Q4. **Blocked by:** Q4, T1.

**What to build**

- Vitest projects in every workspace: `unit` and `integration`. Turbo tasks `test:unit`, `test:integration` and `test:system`, with `pnpm test` running unit and integration.
- A new `packages/testing`:
  - Testcontainers for Postgres with pgvector, Redis and MinIO, reused across one run
  - a migrated template database, cloned per test file, so tests stay isolated and fast
  - the helpers now in `apps/api/test/helpers` (fake AI, fake storage, fixtures, auth)
  - media fixtures generated with FFmpeg (`lavfi` test sources), never committed binaries
- Port the 38 API test files from `bun test` to Vitest and sort them into unit and integration.
- V8 coverage in every workspace. Each workspace gets a coverage floor that may only go up.
- `pnpm test:unit` needs nothing but Node. `pnpm test:integration` needs only Docker: no `.env` and no running compose stack.

**Done when**

- [ ] Every existing test passes in the new layout (the same count or more).
- [ ] Integration tests start and reuse their own containers.
- [ ] The contributing docs explain how to run each level.

**Agent notes**

- Reference: `packages/testing/src` in `~/code/pixelactstudio` (`database.ts`, `reusable-template-database.ts`, `container-reuse.ts`, `object-storage.ts`, `global-setup.ts`).
- Current setup: `apps/api/bunfig.toml`, `apps/api/test/setup/preload.ts`, `apps/api/test/helpers/`.

> > >

> > > ## T3 · Unit and integration tests at the agreed seams

**Labels:** Feature, ready-for-agent after Q5. **Blocked by:** T2, Q5.

The packages have no tests today, and the transcoder tests never run FFmpeg.

**What to build**

- **Packages:** storage against MinIO (multipart, presigning, the public endpoint, folder delete); queues against Redis (job options, shutdown); the M2M client; auth emails through a fake SMTP server; migrations replayed on an empty database.
- **Transcoder:** the job handler with real FFmpeg on generated clips. Cases: normal, no audio, rotated, very short, odd sizes, high frame rate. It uploads to MinIO and reports to a fake API, and covers the heartbeat and superseded paths.
- **API:** any route, cron or worker not yet covered at its seam.
- **App:** feature components with Testing Library (upload dialog, video details form, API keys, webhooks, members, search) and route loaders.
- **Docs:** every page builds and every internal link resolves.

**Done when**

- [ ] Every seam agreed in Q5 has tests.
- [ ] Coverage floors are set from the results.

> > >

> > > ## T4 · System test suite: API, browser and self-host

**Labels:** Feature, ready-for-agent. **Blocked by:** T2.

**What to build**

- A new `apps/system` workspace (absorbing `apps/api/system`) that drives the stack built from the production images with `docker-compose.prod.yml`.
- **API suite:** today's end-to-end flow (sign up, upload, transcode, play, webhook, search, delete), split into focused files. Every later batch adds its own flow.
- **Browser suite (Playwright, Chromium):**
  - sign up, sign in, create an organization
  - upload with progress
  - watch-page playback, and the embed inside a page on another origin
  - chapter and transcript seeking
  - members and invitations, with the email caught by Mailpit
  - the API keys and webhooks pages
- **Self-host suite:** a start on empty volumes, and an upgrade from the previous release's images to the current build with data kept (migrations run, videos still play).
- Playwright traces, screenshots and service logs are saved on failure.

**Done when**

- [ ] `pnpm test:system` runs every suite locally with one command.
- [ ] The suites run in CI (T6).

**Agent notes**

- Current system test: `apps/api/system/system.test.ts` and `apps/api/system/docker-compose.system.yml`; CI setup in `.github/workflows/system-test.yml`.
- Reference: `apps/e2e` in `~/code/pixelactstudio` (`playwright.config.ts`, `run-e2e.ts`).

> > >

> > > ## T5 · CI: plan, checks and tests on every pull request

**Labels:** Improvement, ready-for-agent after Q4. **Blocked by:** T1, T2.

Rebuild `.github/workflows/ci.yml` in the style of pixelactstudio.

**What to build**

- **Plan job:**
  - skips draft pull requests
  - picks the affected workspaces with Turbo (`TURBO_SCM_BASE`)
  - runs everything for pull requests to `main`, and whenever CI, the lockfile or test configuration change
  - skips a push run when the same tree already passed on its pull request
- **Checks job:**
  - format, lint, knip, sherif
  - type check (affected), type-aware lint of the changed files
  - actionlint and shellcheck
  - gitleaks secret scan
  - Semgrep (TypeScript and OWASP Top 10, new findings only)
  - migrations: committed migrations unchanged and in order; Squawk safety lint on new ones; schema drift (generating from the schema produces no new migration)
  - the docs site builds
- **Tests job:** unit and integration tests, sharded, with Docker for Testcontainers and FFmpeg installed. JSON reports, a coverage summary and the slowest test files go to the job summary.
- **Migration replay job:** every migration applied to a fresh database.
- One source for runtime versions. Today they drift: `.node-version` says 24 but `.nvmrc` says 22.21.1, and CI uses Bun 1.3.13 (`.bun-version`) while the API image uses 1.4.5 (`apps/api/Dockerfile`). CI fails when they disagree.
- One aggregate `CI` check for branch protection.
- Every action pinned to a commit SHA with its version in a comment; Renovate keeps them current.
- GitHub-hosted runners (free for public repositories); an optional Turbo remote cache through repository secrets.

**Done when**

- [ ] A pull request that touches only the app runs only the app's affected tasks; a pull request to `main` runs everything.
- [ ] In a test pull request, a broken migration, a committed secret, a lint error and a failing test each fail CI (recorded in the PR).

**Agent notes**

- Reference: `.github/workflows/ci.yml`, `.github/actions/setup/action.yml`, `scripts/ci-plan.sh`, `scripts/ci-find-passed-run.sh`, `scripts/check-migrations.mjs`, `scripts/ci-slowest-tests.mjs`, `scripts/shellcheck.sh` and `.github/actionlint.yaml` in `~/code/pixelactstudio`.
- Leave out pixelactstudio's paid runners, deploy job and test impact map (not needed at this size).
- Keep `pr-checks.yml` (Conventional PR titles, dependency review) and `codeql.yml`.

> > >

> > > ## T6 · CI: images and system tests on every pull request

**Labels:** Improvement, ready-for-agent. **Blocked by:** T4, T5.

Today the system test runs only on pull requests to `main` and is not required.

**What to build**

- Build the API, app and transcoder images (and the live worker once it exists) with Buildx and the GitHub Actions cache. Skip an image when nothing it is built from changed.
- Smoke-test each image: the API starts on an empty database and turns healthy; the app server-renders the sign-in page; the transcoder's health endpoint answers.
- Run every system suite (API, browser, self-host) against the built images on every pull request, sharded where it helps. Upload Playwright traces and service logs on failure.
- The system tests are part of the required `CI` check.

**Done when**

- [ ] System tests run on, and gate, every pull request.
- [ ] A typical pull request's CI finishes in under 20 minutes; the PR reports the measured time.

**Agent notes**

- Reference: the `images` job and `.github/scripts/smoke-api-image.sh` in `~/code/pixelactstudio`.

> > >

> > > ## T7 · Nightly: full suites, security scans and load tests

**Labels:** Improvement, ready-for-agent. **Blocked by:** T6.

**What to build**

A nightly workflow on `dev`, skipped when `dev` has not moved since the last green nightly:

- every suite, without the affected filter
- DAST: OWASP ZAP baseline and API scans against the running stack, using the exported OpenAPI document
- load: k6 scenarios for playback (master playlist, renditions, segments) and the upload API, with thresholds; reports kept as artifacts
- a full Semgrep scan (CodeQL stays weekly)

**Done when**

- [ ] One nightly run is green.
- [ ] A failing nightly fails visibly, with the reason in the job summary.

**Agent notes**

- Reference: `.github/workflows/nightly.yml`, `apps/e2e/run-dast.ts` and `apps/e2e/run-load.ts` in `~/code/pixelactstudio`.

> > >

> > > ## T8 · Release images to GitHub Container Registry

**Labels:** Feature, ready-for-agent. **Blocked by:** T6.

Self-hosters build the images themselves today, and the app image bakes the instance's URLs in at build time (`VITE_APP_URL`, `VITE_API_URL` and `VITE_DOCS_URL` build args in `docker-compose.prod.yml`), so one published image cannot serve every install.

**What to build**

- The app image reads its public URLs at runtime, so one image fits every install.
- On each release (release-please tag), build amd64 and arm64 images for the API, app, transcoder and live worker, and push them to GHCR with SBOM and provenance attestations.
- `docker-compose.prod.yml` pulls the tagged images by default (`VIDCASTX_TAG`); building locally stays possible.
- The self-hosting docs show install and upgrade with the published images.

**Done when**

- [ ] A test release publishes the images.
- [ ] A fresh machine runs the stack from them.
- [ ] The upgrade system test (T4) starts from the previous release's published images.

**Agent notes**

- Release config: `release-please-config.json`, `.github/workflows/release.yml`. Dockerfiles: `apps/api/Dockerfile`, `apps/app/Dockerfile`, `workers/transcoder/Dockerfile`.

> > >
