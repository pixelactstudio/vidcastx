# Tooling (TypeScript / Vite+: lint, format, git hooks / knip)

This file documents the current shape of the monorepo's dev-tooling. Read it before touching the root `vite.config.ts`, `knip.jsonc`, `tooling/typescript-config/`, `.vite-hooks/`, `.editorconfig` or a per-package `tsconfig.json`.

## TypeScript

Base config: `tooling/typescript-config/base.json`. Inherited by `library.json`, `react-library.json`, `app-bundler.json`, `api-bun.json`.

**Strict flags on (do NOT relax without discussion):**

- `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, `useUnknownInCatchVariables`, `allowUnreachableCode: false`, `allowUnusedLabels: false`
- `verbatimModuleSyntax: true` — pairs with the `typescript/consistent-type-imports` lint rule. Inline `type` markers required.
- `erasableSyntaxOnly: true` — forbids `enum`, `namespace`, TS parameter-properties. Forward-compatible with Node native TS strip (`--experimental-strip-types`). **Do not add `enum`s or `namespace`s** — use `as const` objects or union types.
- `target: ES2023` + `lib: ES2023` — `findLast`, `toSorted`, `toReversed` are available natively. Use them.
- `incremental: true` + `tsBuildInfoFile: ".cache/tsbuildinfo"` — `.cache/` is gitignored.

**Flags explicitly OFF (reason):**

- `exactOptionalPropertyTypes: false` — incompatible with shadcn upstream component typings. Do not flip on.
- `noPropertyAccessFromIndexSignature: false` — would force bracket access in vendored shadcn `calendar.tsx` (react-day-picker) that we can't edit per `shadcn.md`. Monorepo imports `packages/ui` source directly, so the consumer's tsconfig applies. Do not flip on.

## Vite+ (`vite-plus`, the `vp` CLI)

One root `vite.config.ts` carries the shared tooling: `lint` (Oxlint) and `fmt` (Oxfmt). There is no `staged` block: nothing runs on commit. Workspaces keep their own `vite.config.ts` for dev and build only, and have **no** `lint` or `format` scripts: both run once over the whole repository from the root.

**None of these run locally.** They are the scripts CI calls; people and agents push and read the result.

| Script (CI only)  | Runs                              |
| ----------------- | --------------------------------- |
| `pnpm lint`       | `vp lint . --deny-warnings`       |
| `pnpm lint:fix`   | `vp lint . --fix --deny-warnings` |
| `pnpm format`     | `vp fmt . --check`                |
| `pnpm format:fix` | `vp fmt . --write`                |
| `pnpm knip`       | `knip` (config: `knip.jsonc`)     |
| `pnpm lint:ws`    | sherif, pinned                    |

Turbo caches the root tasks `//#lint`, `//#knip` and `//#lint:ws` (`pnpm exec turbo run //#lint //#knip //#lint:ws`); CI runs them that way. Formatting is not a check: CI's Autofix job runs `pnpm format:fix` and commits the result as `style: format`.

### Lint (`vp lint`, Oxlint)

Type-aware (`options.typeAware: true`), zero warnings (`--deny-warnings`). The rule set is the ESLint 9 posture it replaced, rule by rule: `@eslint/js` recommended, typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`, unicorn recommended, plus React, React Hooks and jsx-a11y recommended for `packages/ui`, and `react/only-export-components` (was react-refresh) for `apps/app` and `apps/docs`. Oxlint's own default categories are off, so only listed rules run.

Project rules on top: no `any`, no non-null assertions, inline `type` imports, `interface` over `type` for objects, `eqeqeq`, `no-console` (warn/error allowed), `no-empty` (no empty catch), unused vars/imports (autofixed, `_` prefix ignored), `process.env` only in `env.ts` (`no-restricted-properties`), and backend packages banned from `apps/app` (`no-restricted-imports`, type imports allowed).

Path overrides: `apps/api/src/modules/**` turns off `require-await` (Elysia handlers); `workers/transcoder/src/**` allows `console`; `packages/ui/src/components/**` (vendored shadcn) relaxes unsafe-\*, a11y, `no-deprecated`, `explicit-length-check` and `unicorn/no-document-cookie`. If a rule fires in vendored code, add it to that override; never edit the component. An override that names a `react/*` or `jsx-a11y/*` rule must list the plugin in its own `plugins`, or Oxlint ignores the rule.

Rules that conflict with the formatter's output are off: `unicorn/number-literal-case` (Oxfmt lowercases hex digits, as Prettier does, so `0xB0` can never survive Autofix). `eslint-config-prettier` disables it for the same reason.

Inline suppressions use Oxlint names with a reason: `// oxlint-disable-next-line typescript/no-explicit-any -- why`.

**ESLint rules Oxlint cannot express (dropped or replaced):**

- `eslint-plugin-regexp` (recommended set) — dropped: Oxlint has no port. Core `no-control-regex`, `no-invalid-regexp`, `no-regex-spaces`, `no-misleading-character-class`, `no-useless-escape`, `prefer-regex-literals` and `unicorn/prefer-regexp-test` still run.
- `turbo/no-undeclared-env-vars` — dropped: env vars are read only in each `env.ts` (enforced above), and Turbo's `globalEnv` is reviewed with them.
- `no-restricted-syntax` (process.env selectors) — replaced by `no-restricted-properties` on `process.env`.
- `unused-imports/*` — replaced by Oxlint's `no-unused-vars`, which removes unused imports on `--fix`.
- `no-octal` — dropped: ES modules are strict mode, where octal literals are a syntax error.
- `react/jsx-uses-react`, `react/jsx-uses-vars` — dropped: they only fed ESLint's unused-vars, which Oxlint's rule understands natively.
- `react/no-deprecated` — dropped: React 19 removed those APIs and `@types/react` no longer declares them, so `tsc` fails on them.
- `react-hooks/config`, `react-hooks/gating` — dropped: they validate React Compiler options, which the repo does not use.
- unicorn `expiring-todo-comments`, `isolated-functions`, `no-for-loop`, `no-unnecessary-polyfills`, `prefer-simple-condition-first`, `prefer-switch`, `template-indent` — dropped: no Oxlint port; `typescript/prefer-for-of` covers the common `no-for-loop` case.

### Format (`vp fmt`, Oxfmt)

Prettier-compatible output: `printWidth: 120`, double quotes, semicolons, `trailingComma: "all"`, `endOfLine: "lf"`. `sortImports` keeps the old group order (package type imports, React, packages; `@vidcastx/*`; `#app/*`; relative), with `node:*` first and `bun`/`bun:*` sorted with packages. `sortTailwindcss` sorts classes in `className`, `cn()` and `cva()`.

Not formatted: `packages/ui/src/components/**` (vendored), `pnpm-lock.yaml`, generated files (`routeTree.gen.ts`, `apps/docs/content/openapi.json`, `.source/`, release-please's `CHANGELOG.md` and `.release-please-manifest.json`), `turbo/generators/templates/**` (Handlebars) and the vendored skills under `.agents/` and `.claude/skills/`.

## Tests (Vitest)

Every workspace with tests has a `vitest.config` built by `defineWorkspaceTestConfig` from `@vidcastx/testing/vitest-config`, with two projects:

- `unit`: `*.test.ts`, pure logic, Node only (`test:unit`).
- `integration`: `*.integration.test.ts`, real Postgres (pgvector), Redis and MinIO started by Testcontainers in the project's global setup, with a fresh database, Redis database and bucket per file (`@vidcastx/testing/file-setup`) (`test:integration`).

Tests run in CI only, never locally, not even one file: write the test, push, read the Tests jobs. CI passes `--coverage`, merges the shards' blob reports (`scripts/ci-test-report.sh`) and fails under the workspace's `coverageFloor`; floors only go up. No test reads `.env`: the API's defaults live in `apps/api/test/setup/env.ts`. The API tests run on Node; the API itself stays on Bun. `packages/testing/src/**` may touch `process.env` (lint override): it is the bootstrap that publishes where the containers listen.

## knip

`knip.jsonc` at the root: unused files, exports, types and dependencies in every workspace. Exports the module itself also uses are allowed (`ignoreExportsUsedInFile`). Every ignore or extra entry carries a comment saying why; add one only for a real false positive (generated code, an entry knip cannot see, a binary installed by the OS). Before deleting something knip reports, grep for it (`pre-change-verification.md`).

## EditorConfig

`.editorconfig` at root. Covers editors without an Oxfmt integration opening Dockerfiles, YAML, Makefiles. LF, UTF-8, 2-space indent, trim trailing whitespace, final newline. VS Code uses the Oxc extension (`oxc.oxc-vscode`) for format-on-save.

## Git hooks (Vite+)

`prepare` runs `vp config --no-agent`, which installs the dispatcher in `.vite-hooks/_` and points `core.hooksPath` at it. The hook scripts live in `.vite-hooks/` and run under `sh -e`, so they must be POSIX sh (no `<<<`, no arrays).

The hooks run git commands and print messages, nothing else: no formatter, linter, type check, test or migration tool. The owner keeps all tooling off the local machine; CI does it on the pull request. There is no `pre-commit` hook.

- `pre-push` — refuses pushes to `main`/`dev`/`master`/`develop` and force-pushes. Nothing else.
- `post-merge` — prints a reminder to run `pnpm install` if lockfile/package.json changed (it does not install), and `pnpm db:migrate` if the DB schema changed, so the app the owner runs locally keeps working.
- `post-checkout` — same as post-merge for branch switches.
- `pre-rebase` — blocks rebase on `main`/`dev`/`master`/`develop`.

## CI Autofix

The Autofix job in `.github/workflows/ci.yml` (`scripts/ci-autofix.sh`) runs on every non-draft pull request, in parallel with the other jobs. It installs with the frozen lockfile and, one commit each, updates an out-of-date lockfile (`build: update lockfile`), generates a missing migration (`build(db): generate migration`, named after the branch), regenerates the API reference when a route changed (`docs: regenerate the API reference`: `apps/docs/content/openapi.json`, which nobody edits by hand; the docs site builds one page per operation from it) and formats (`style: format`). Then it pushes to the branch as `github-actions[bot]` and starts CI on the new head with a `workflow_dispatch` run, which cancels the stale run. A dispatched run's check runs don't show on the pull request, so its last job (`report`, the only other job with a write permission: `statuses: write`) posts the result as the `CI` commit status, which satisfies the required check. The bot's push also creates `pull_request` runs that wait for approval (`action_required`); ignore them. After pushing, pull before you commit again.

It fails instead of pushing, with the diff in the log and an `autofix-patch` artifact, on a fork, on a pull request from `dev` or `main`, when a fix touches `.github/` (GITHUB_TOKEN cannot push workflow files), and when the head is already its own commit. It also fails when drizzle-kit asks a question (a rename, or a drop and an add): split the change so there is nothing to ask.

## What NOT to do

- Don't turn `exactOptionalPropertyTypes` or `noPropertyAccessFromIndexSignature` on — see reasons above.
- Don't edit `packages/ui/src/components/**` — vendored shadcn.
- Don't add `enum` or `namespace` — `erasableSyntaxOnly` will reject.
- Don't add per-workspace `lint` or `format` scripts or lint configs — the root `vite.config.ts` covers every workspace.
- Don't bypass hooks with `--no-verify` — if a hook fails, fix the root cause.
- Don't add a hook or a script that runs tooling locally (format, lint, type check, tests, migration generation, installs). It belongs in CI.
- Don't install a package anywhere without explicit user approval — see `dependencies.md`.
