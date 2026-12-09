---
description: Ship a Drizzle schema change. CI generates the migration; this commits the schema change, pushes it and reports the migration CI generated. Wraps the migration-runner agent.
argument-hint: <short-description>
---

The user wants a database migration for their schema change: `$ARGUMENTS`.

Migrations are never written or generated on this machine. CI's Autofix job runs drizzle-kit generate, named after the branch, and commits the result as `build(db): generate migration`.

Delegate to the `migration-runner` agent with this exact instruction:

> Ship the schema change under `packages/database/src/schema/` ($ARGUMENTS). Check the branch is a feature branch whose name describes the change (the migration takes its name), commit the schema change with the code that uses it, push, and wait for CI's Autofix job. Then pull its `build(db): generate migration` commit, sanity-check the generated SQL for destructive operations, and report the new file path and a summary of what it does. If Autofix failed because drizzle-kit asked a question, report that and propose how to split the change.

If there is no schema change to ship, say so and stop.
