---
description: Pre-PR audit. Pushes the branch, reads CI (Autofix, type check, lint, tests) on the pull request, checks the branch is up to date with its base, and runs an independent review.
---

Run the full pre-PR audit. Nothing runs on this machine: CI does the checks. Walk through this checklist in order, stopping ONLY for blockers:

1. **Branch state**
   - `git status` — must be clean (no uncommitted changes). If dirty, STOP and tell the user.
   - `git rev-parse --abbrev-ref HEAD` — get current branch name. Must not be `main` or `dev`.
   - `git fetch origin --quiet`
   - `git log --oneline origin/dev..HEAD` — confirm there are commits to ship.
   - `git log --oneline HEAD..origin/dev` — if the base moved a lot, suggest merging it (see `.claude/rules/git-workflow.md`).

2. **Push**
   - Push the feature branch (`git push -u origin <branch>`): never a shared branch, never forced.
   - If there is no pull request (`gh pr view`), tell the user; open one only if they asked.

3. **CI** (the quality gates)
   - `gh pr checks <n>`; wait for the run with `gh run watch <id> --exit-status` as a background command.
   - If Autofix pushed commits (`style: format`, `build(db): generate migration`, `docs: regenerate the API reference`, `build: update lockfile`), it started a new run: read that one, and `git pull --ff-only`.
   - For failures, `gh run view <id> --log-failed | sed 's/\x1b\[[0-9;]*m//g'`.

4. **Independent review**
   - Delegate to the `pr-reviewer` agent with: "Audit the current branch against its base. Report blockers and warnings."

5. **Final report** — single condensed summary:
   - Branch: name + commit count
   - Autofix: nothing to fix / commits it pushed / failed (why)
   - CI jobs: pass/fail for each (Checks, Scans, Tests, Images, System), and the required `CI` check on the head commit
   - Reviewer findings: blocker count, warning count, top 3 items
   - **Verdict**: `SHIP IT` (`CI` green on the head commit, no blockers) or `BLOCKED: <one-line reason>`

Do NOT merge. Do NOT fix failures automatically; report them.
