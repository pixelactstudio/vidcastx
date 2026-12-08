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

One root `vite.config.ts` carries the shared tooling: `lint` (Oxlint), `fmt` (Oxfmt) and `staged` (the pre-commit tasks). Workspaces keep their own `vite.config.ts` for dev and build only, and have **no** `lint` or `format` scripts: both run once over the whole repository from the root.

| Command           | Runs                              |
| ----------------- | --------------------------------- |
| `pnpm lint`       | `vp lint . --deny-warnings`       |
| `pnpm lint:fix`   | `vp lint . --fix --deny-warnings` |
| `pnpm format`     | `vp fmt . --check`                |
| `pnpm format:fix` | `vp fmt . --write`                |
| `pnpm knip`       | `knip` (config: `knip.jsonc`)     |
| `pnpm lint:ws`    | sherif, pinned                    |

Turbo caches the root tasks `//#lint`, `//#knip` and `//#lint:ws` (`pnpm exec turbo run //#lint //#knip //#lint:ws`); CI runs knip and sherif that way.

### Lint (`vp lint`, Oxlint)

Type-aware (`options.typeAware: true`), zero warnings (`--deny-warnings`). The rule set is the ESLint 9 posture it replaced, rule by rule: `@eslint/js` recommended, typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`, unicorn recommended, plus React, React Hooks and jsx-a11y recommended for `packages/ui`, and `react/only-export-components` (was react-refresh) for `apps/app` and `apps/docs`. Oxlint's own default categories are off, so only listed rules run.

Project rules on top: no `any`, no non-null assertions, inline `type` imports, `interface` over `type` for objects, `eqeqeq`, `no-console` (warn/error allowed), `no-empty` (no empty catch), unused vars/imports (autofixed, `_` prefix ignored), `process.env` only in `env.ts` (`no-restricted-properties`), and backend packages banned from `apps/app` (`no-restricted-imports`, type imports allowed).

Path overrides: `apps/api/src/modules/**` turns off `require-await` (Elysia handlers); `workers/transcoder/src/**` allows `console`; `packages/ui/src/components/**` (vendored shadcn) relaxes unsafe-\*, a11y, `no-deprecated`, `explicit-length-check` and `unicorn/no-document-cookie`. If a rule fires in vendored code, add it to that override; never edit the component. An override that names a `react/*` or `jsx-a11y/*` rule must list the plugin in its own `plugins`, or Oxlint ignores the rule.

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

Not formatted: `packages/ui/src/components/**` (vendored), `pnpm-lock.yaml`, generated files (`routeTree.gen.ts`, `apps/docs/content/openapi.json`, `.source/`), `turbo/generators/templates/**` (Handlebars) and the vendored skills under `.agents/` and `.claude/skills/`.

## Tests (Vitest)

Every workspace with tests has a `vitest.config` built by `defineWorkspaceTestConfig` from `@vidcastx/testing/vitest-config`, with two projects:

- `unit`: `*.test.ts`, pure logic, Node only (`pnpm test:unit`).
- `integration`: `*.integration.test.ts`, real Postgres (pgvector), Redis and MinIO started by Testcontainers in the project's global setup, with a fresh database, Redis database and bucket per file (`@vidcastx/testing/file-setup`). Needs Docker only (`pnpm test:integration`).

`pnpm test` runs both without coverage. CI passes `--coverage`, merges the shards' blob reports (`scripts/ci-test-report.sh`) and fails under the workspace's `coverageFloor`; floors only go up. No test reads `.env`: the API's defaults live in `apps/api/test/setup/env.ts`. The API tests run on Node; the API itself stays on Bun. `packages/testing/src/**` may touch `process.env` (lint override): it is the bootstrap that publishes where the containers listen.

## knip

`knip.jsonc` at the root: unused files, exports, types and dependencies in every workspace. Exports the module itself also uses are allowed (`ignoreExportsUsedInFile`). Every ignore or extra entry carries a comment saying why; add one only for a real false positive (generated code, an entry knip cannot see, a binary installed by the OS). Before deleting something knip reports, grep for it (`pre-change-verification.md`).

## EditorConfig

`.editorconfig` at root. Covers editors without an Oxfmt integration opening Dockerfiles, YAML, Makefiles. LF, UTF-8, 2-space indent, trim trailing whitespace, final newline. VS Code uses the Oxc extension (`oxc.oxc-vscode`) for format-on-save.

## Git hooks (Vite+)

`prepare` runs `vp config --no-agent`, which installs the dispatcher in `.vite-hooks/_` and points `core.hooksPath` at it. The hook scripts live in `.vite-hooks/` and run under `sh -e`, so they must be POSIX sh (no `<<<`, no arrays).

The hooks are deliberately light: the owner keeps heavy tooling off the local machine, so type check, lint, knip, builds and the full test suite run **only in CI** on the pull request.

- `pre-commit` — refuses staged schema changes without a staged migration, then `vp staged`: `vp fmt --write` on the staged files (`staged` in `vite.config.ts`). No lint: type-aware Oxlint loads the whole TypeScript program.
- `pre-push` — refuses pushes to `main`/`dev`/`master`/`develop` and force-pushes. Nothing else.
- `post-merge` — prints a reminder to run `pnpm install` if lockfile/package.json changed (it does not install); warns if the DB schema changed (prompts `pnpm db:migrate`).
- `post-checkout` — same as post-merge for branch switches.
- `pre-rebase` — blocks rebase on `main`/`dev`/`master`/`develop`.

`VP_GIT_HOOKS=0` skips the hooks for one command; don't use it to get past a failing check.

## What NOT to do

- Don't turn `exactOptionalPropertyTypes` or `noPropertyAccessFromIndexSignature` on — see reasons above.
- Don't edit `packages/ui/src/components/**` — vendored shadcn.
- Don't add `enum` or `namespace` — `erasableSyntaxOnly` will reject.
- Don't add per-workspace `lint` or `format` scripts or lint configs — the root `vite.config.ts` covers every workspace.
- Don't bypass hooks with `--no-verify` — if a hook fails, fix the root cause.
- Don't install a package anywhere without explicit user approval — see `dependencies.md`.
