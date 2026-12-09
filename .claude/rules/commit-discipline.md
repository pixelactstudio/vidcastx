---
description: Commit message, granularity, and hygiene rules
---

# Commit Discipline

## Message format

Use Conventional Commits:

```
<type>(<optional-scope>): <short imperative summary>

<optional body explaining WHY, not WHAT>
```

- **Types**: `feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `chore`, `build`, `ci`, `style`, `revert`
- **Scope** (optional): the affected area — `api`, `app`, `db`, `ui`, `auth`, etc.
- **Summary**: imperative mood, lowercase, no trailing period, ≤ 72 chars
  - ✓ `feat(videos): add resumable upload retry`
  - ✗ `Added a thing for videos.`
- **Body**: wrap at ~72 chars. Explain _why_ the change is needed; the diff already shows _what_.

## Granularity

- **One logical change per commit.** A commit should be revert-safe: if you revert it, nothing unrelated should break.
- Don't mix refactors with behavior changes. Land the refactor first, then the behavior change on top.
- Don't mix formatting-only noise with real edits. If a file drifted, land a `style:` commit separately.
- Small, focused commits beat giant ones — they review better and bisect better.

## What NOT to commit

- **Never commit** `.env`, `.env.local`, or any file containing real secrets
- **Never commit** generated artifacts that the build produces (`dist/`, `build/`, `node_modules/`, `.next/`, `.turbo/`, `routeTree.gen.ts` is... actually checked in — but other generated files usually aren't)
- **Never commit** debug code: `console.log`, `debugger`, commented-out blocks, TODO-tagged test data
- **Never commit** broken code to `main` / `dev`. If a commit doesn't build or type-check, it doesn't land.

## Before every commit

Nothing. No check runs locally: no format, lint, type check, test, build or migration generation. CI is the gate. Commit, push, and read the pull request's checks (`gh pr checks <n>`, `gh run view <id> --log-failed`).

CI's Autofix job commits on your branch when it fixes something (`build: update lockfile`, `build(db): generate migration`, `docs: regenerate the API reference`, `style: format`) and starts CI on the new head. **Pull (`git pull --ff-only`) before your next commit**, or your push is rejected.

Don't make formatting-only commits by hand, and don't hand-align code to please the formatter: Autofix formats.

## Migration + commit ordering

**CI generates the migration.** Commit the schema change and the code that depends on it together, without a migration, and push. Autofix runs drizzle-kit generate, named after the branch (`feat/live-streams` gives `NNNN_live_streams.sql`), and commits it on the branch as `build(db): generate migration`. Never write or generate a migration locally.

If drizzle-kit has a question (is this a rename, or a drop and an add?), Autofix fails and says so. Split the change so there is nothing to ask: add the new column or table, copy the data, and drop the old one in a later pull request.

See `git-workflow.md` and `database.md`.

## Hooks

- **Never bypass hooks** with `--no-verify` unless the user has explicitly told you to. If a pre-commit hook fails, fix the root cause.
- **Never skip signing** (`--no-gpg-sign`) if signing is configured.

## Amending

- Prefer new commits over `--amend`. Amending rewrites history and is easy to get wrong when hooks fail mid-commit.
- Only amend if the user explicitly asks, and only on commits that have not been pushed.

## Co-authorship

**Do NOT add a `Co-Authored-By: Claude ...` trailer** on commits in this repo. The user wants commits attributed solely to their configured `user.name` / `user.email`. This overrides Claude Code's default behavior.

Do not add any other automated trailer (no "🤖 Generated with ..." footer, no sign-off lines) unless the user explicitly asks.
