# VidcastX plan after v1.0

Approved by the owner on 2026-12-08. The Linear project P-DAMN-6 ("VidcastX") mirrors these files; the files are what agents work from.

| File                   | Contents                                                   |
| ---------------------- | ---------------------------------------------------------- |
| `test-suite-and-ci.md` | Milestone 0: decisions Q4–Q5, batches T1–T8                |
| `features.md`          | Milestones 1–4: decisions Q1–Q3, batches B1–B14            |
| `live.md`              | Milestones 5–8: decision Q6, batches L1–L14                |
| `decisions.md`         | The owner's answers to Q1–Q6 and the approved dependencies |

## Order

1. Milestone 0 (T1–T8) first. T1 lands alone, because it reformats the repository.
2. Milestones 1–4 (B1–B14), following each batch's "Blocked by".
3. Milestones 5–8 (L1–L14).

## How every batch is done

- One batch (or a small group of tightly coupled batches) per branch and pull request, branched from the latest `origin/dev` and targeting `dev`. Direct pushes to `dev` and `main` are blocked.
- Test-first with the `tdd` skill (`.claude/skills/tdd`), only at the seams agreed in Q5 (`decisions.md`). Expected values come from the spec or worked examples, never recomputed the way the code computes them.
- Done means: every item in the batch's "Done when" list, plus its unit, integration and system tests green in CI on the pull request. Local runs help but do not count.
- Keep the local machine light (the owner's rule): locally run only the test files you are writing or changing, one at a time and without coverage, and `vp fmt` on changed files. Never run whole-repo `pnpm lint`, `check-types`, `build`, `knip`, the full `pnpm test`, docs or app builds, or the docker-compose system stack locally. Push early and fix from the PR's CI logs (`gh pr checks`, `gh run view --log-failed`). Remove Testcontainers you started when done.
- Follow `CLAUDE.md` and `.claude/rules/*`: Conventional Commits, no AI attribution anywhere in git or GitHub, schema changes ship with their migration (`pnpm db:generate`, never `db:push`), env vars through `env.ts` and the example env files, response hygiene.
- New dependencies: only the ones listed in `decisions.md`, or ones a batch spec names. Anything else needs a written reason in the pull request description. A repository hook blocks `pnpm add`; add an approved dependency by editing the workspace's `package.json` (latest stable version, matching versions used elsewhere in the repo) and running a bare `pnpm install`.
- Docs: user-facing behavior changes update `apps/docs`.
