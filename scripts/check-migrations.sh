#!/bin/sh
# Committed migrations are history. Once a migration is on the base branch, its SQL file, its snapshot
# and its journal entry never change, and new entries are appended in order: drizzle applies a
# migration only when its `when` is newer than the last one applied, so an entry out of order is
# silently skipped on every existing database.
#
#   scripts/check-migrations.sh <base> [<head>]     compare two commits (head defaults to HEAD)
#   scripts/check-migrations.sh <base> --staged     compare the base with the staged files
#
# Needs git and jq.
set -eu

usage="Usage: scripts/check-migrations.sh <base> [<head> | --staged]"
base="${1:?$usage}"
head="${2:-HEAD}"
directory="packages/database/drizzle"
journal="$directory/meta/_journal.json"

cd "$(git rev-parse --show-toplevel)"

if [ "$head" = "--staged" ]; then
  set -- --cached "$base"
  journal_revision=":$journal"
else
  set -- "$base" "$head"
  journal_revision="$head:$journal"
fi

failed=0

error() {
  failed=1
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    printf '::error file=%s::%s\n' "$1" "$2"
  else
    printf '✖ %s: %s\n' "$1" "$2" >&2
  fi
}

# Files of migrations the base already has that were modified or deleted (the journal is checked below).
rewritten="$(git diff --name-only --no-renames --diff-filter=MD "$@" -- "$directory" | grep -vxF "$journal" || true)"
for file in $rewritten; do
  error "$file" "A committed migration changed. Migrations are immutable: fix forward with a new one (pnpm db:generate)."
done

base_journal="$(git show "$base:$journal" 2>/dev/null || echo '{"entries":[]}')"
if ! head_journal="$(git show "$journal_revision" 2>/dev/null)"; then
  error "$journal" "The migration journal is missing."
  exit 1
fi
if ! printf '%s' "$head_journal" | jq -e '.entries | type == "array"' >/dev/null 2>&1; then
  error "$journal" "The migration journal is not valid JSON with an entries array."
  exit 1
fi

# One problem per line: existing entries kept as they were, idx equal to the position, `when` increasing.
problems="$(
  printf '%s' "$head_journal" | jq -r --argjson base "$base_journal" '
    .entries as $entries
    | ($base.entries | length) as $kept
    | (if $entries[0:$kept] != $base.entries
        then "Entries the base branch already has were changed, removed or reordered."
        else empty end),
      ($entries | to_entries[] | select(.value.idx != .key)
        | "\(.value.tag) has idx \(.value.idx) at position \(.key)."),
      ([$entries[0:-1], $entries[1:]] | transpose[] | select(.[1].when <= .[0].when)
        | "\(.[1].tag) is not newer than \(.[0].tag), so drizzle would skip it on existing databases.")
  '
)"
if [ -n "$problems" ]; then
  while IFS= read -r problem; do
    error "$journal" "$problem Regenerate the migration with pnpm db:generate."
  done <<EOF
$problems
EOF
fi

if [ "$failed" -ne 0 ]; then
  exit 1
fi
echo "Committed migrations are unchanged and the journal is in order."
