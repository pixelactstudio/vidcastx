---
description: Branch hygiene, merging, and keeping your branch current
---

# Git Workflow

## Start every task from a fresh base

Before starting any new feature or bugfix:

1. `git fetch origin`
2. `git checkout dev` (or whatever the integration branch is)
3. `git pull --ff-only origin dev`
4. `git checkout -b feat/<short-name>` (or `fix/...`)

This ensures your branch is always up to date with the latest `dev` before you begin work. Starting from stale code is how merge conflicts balloon.

## Keeping a long-running branch current

While working on a feature that takes more than a day:

1. `git fetch origin`
2. `git merge origin/dev` into your branch (prefer merge over rebase on shared branches; rebase only on purely local branches)
3. Resolve any conflicts (see below)
4. Push. If upstream added a migration and your branch has one too, they collide in `packages/database/drizzle/`: resolve as below, and CI's Autofix job generates yours again on top of upstream's

## Resolving merge conflicts

- **Always ask the user** before making non-trivial resolution decisions. If the conflict involves two different pieces of real logic colliding, surface both sides and ask which intent to keep.
- Trivial conflicts (import ordering, formatting, unrelated neighboring edits) can be resolved without asking, but note them in the commit message.
- After resolving, push and let CI run the format, type check, lint and the full suite. Run nothing locally. Pull Autofix's commits before continuing work on the branch.
- Conflicts in `pnpm-lock.yaml`: take dev's lockfile and push; Autofix updates it for your `package.json` changes. Conflicts in `packages/database/drizzle/`: take dev's files, drop your branch's generated migration and push; Autofix generates it again.
- **Never** use `git checkout --theirs` / `--ours` globally to "make it go away." That discards work.

## Migrations around git operations

CI generates migrations; nobody writes or generates one locally.

- **Before committing or pushing a schema change**: nothing to do. Commit the schema change without a migration; Autofix commits `build(db): generate migration` on the branch.
- **After Autofix pushed**: `git pull --ff-only` before your next commit.
- **After pulling / merging, to keep the local app working**: if `post-merge` says the schema changed, `pnpm db:migrate` applies the committed migrations to your local database. That is using the app, not generating anything.

## Pushing

- Push to your own branch, not directly to `main` or `dev`.
- **Never force-push to `main` or `dev`.** On your own feature branch, force-push is acceptable but use `--force-with-lease`, never `--force`.
- Open a PR via `gh pr create` targeting the integration branch. Fill in a real description (see `commit-discipline.md`).

## Destructive git commands — always confirm

Do not run any of the following without explicit user confirmation:

- `git reset --hard`
- `git push --force` / `--force-with-lease`
- `git clean -fd`
- `git branch -D`
- `git checkout -- <file>` that would discard uncommitted work
- Deleting remote branches

If you encounter unfamiliar uncommitted changes, unknown branches, or odd local state, **investigate first**. It may be the user's in-progress work.
