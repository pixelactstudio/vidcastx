---
description: Drizzle ORM, migrations, and database safety
paths:
  - "packages/database/**"
  - "apps/api/**"
---

# Database Conventions

## Schema & IDs

- All schemas live in `packages/database/src/schema/` — one file per domain area
- Entity IDs use nanoid with a type prefix: `vid_xxx`, `org_xxx`, `usr_xxx`, etc.
- Soft delete (trash) pattern is used for videos — check for existing trash columns before adding `deletedAt`
- pgvector extension is available for embedding columns
- Always define cascade behavior explicitly on foreign keys

## Migrations

- **CI generates every migration. Never write or generate one locally.** Change the schema, commit it with the code that uses it, and push. CI's Autofix job runs drizzle-kit generate with the branch name in snake case (`feat/video-captions` gives `NNNN_video_captions.sql`) and commits the files under `packages/database/drizzle/` as `build(db): generate migration`. Pull before your next commit.
- Name the branch for the change: the migration takes its name.
- When drizzle-kit has a question (a rename, or a drop and an add), Autofix fails and says so. Split the change so there is nothing to ask: add the new column or table and copy the data in one pull request, drop the old one in a later one.
- Every migration must work with the previous release (expand/contract): add nullable or defaulted columns, rename and retype in steps across releases, drop only what the previous release no longer uses. The old API serves while migrations run, and a rollback runs the old release on the new schema. See the contributing guide.
- Committed migrations are never edited: CI checks they are unchanged and in order, runs Squawk on new ones and replays them all on an empty database.
- **NEVER** use `pnpm db:push`. It skips migration history and causes schema drift between environments.
- Locally, `pnpm db:migrate` only applies committed migrations to the database the app runs on (after `post-merge` says the schema changed). It is using the app, not generating anything.

## Destructive Query Safety

- **NEVER** run `db.delete(table)` or `db.update(table).set(...)` without a `where` clause. Mass deletion/update of an entire table is almost never intentional and will wipe production data.
- The same rule applies to any `deleteMany` / `updateMany` equivalents — always bound them with `where`, `eq`, `and`, `inArray`, etc.
- If you truly need to truncate a table (tests, seed reset), say so explicitly in code AND in the PR description. Do not hide it inside a feature commit.
- Wrap any multi-step DB write in a transaction:

  ```ts
  await db.transaction(async (tx) => {
    await tx.insert(...)...;
    await tx.update(...)...;
  });
  ```

- Before running destructive queries in a script, dry-run a `select` with the same `where` clause first to confirm the row count.

## Query Shape

- Prefer explicit column selection via `db.select({ id: table.id, name: table.name })` over `select()` when you only need a few fields. Avoid fetching entire rows blindly.
- When loading relations, use Drizzle's `with` (relational queries) to batch. Watch out for N+1 patterns — never loop a list and issue one query per item.
- Index columns that appear in `where` / `order by` clauses of hot paths.
