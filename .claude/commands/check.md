---
description: Report the CI result (type check, lint, knip, tests, Autofix) for the current branch's pull request. Runs nothing locally.
---

Nothing runs on this machine: type check, lint, format and tests run in GitHub Actions. Report what CI says about the current branch.

1. `git rev-parse --abbrev-ref HEAD` and `git status --short`. If there are unpushed commits (`git log --oneline @{u}..HEAD`), say so: CI has not seen them. Do not push unless the user asked.
2. Find the pull request: `gh pr view --json number,url,headRefOid`. If there is none, say so and stop.
3. `gh pr checks <n>`. If checks are still running, say which, and wait with `gh run watch <id> --exit-status` as a background command if the user wants the result.
4. For each failed job: `gh run view <run-id> --log-failed | sed 's/\x1b\[[0-9;]*m//g'`, and pick out the first few error locations (file:line).
5. If the Autofix job pushed commits (`style: format`, `build(db): generate migration`, `docs: regenerate the API reference`, `build: update lockfile`), tell the user to `git pull --ff-only` before committing again.

Summarize: which jobs failed, the first few error locations for each, and a one-line verdict: `READY` when the required `CI` check passed on the PR's head commit, `PENDING` while it runs, `BLOCKED` otherwise.

Do NOT attempt to fix errors automatically. Just report. If the user wants a fix, they'll ask.
