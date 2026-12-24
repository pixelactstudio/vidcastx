#!/usr/bin/env bash
# PostToolUse hook for Edit / Write / NotebookEdit.
# When a file under packages/database/src/schema/ is modified, prints a reminder
# that CI generates the migration, so nobody writes or generates one locally.
#
# Rule reference: .claude/rules/database.md, .claude/rules/git-workflow.md
# Exit 0 always — this is a non-blocking nudge, not an enforcement gate.

set -euo pipefail

payload="$(cat)"
file_path="$(printf '%s' "$payload" | grep -oE '"file_path":\s*"[^"]*"' | head -1 | sed -E 's/.*"file_path":\s*"(.*)"/\1/')"

if [[ -z "$file_path" ]]; then
  exit 0
fi

if [[ "$file_path" == *"packages/database/src/schema/"* ]]; then
  cat <<EOF
[hook: schema-migration-reminder]

You just modified a Drizzle schema file:
  $file_path

Do not write or generate a migration, and run nothing locally. Commit the
schema change and push: CI's Autofix job runs drizzle-kit generate, commits
"build(db): generate migration" on the branch and starts CI again.

If drizzle-kit has a question (a rename or a drop and an add), Autofix fails
and says so: split the change so there is nothing to ask.
EOF
fi

exit 0
