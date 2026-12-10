#!/bin/sh
# Prints the id of a successful run of <workflow> that uploaded an artifact named <artifact-name>, from one of
# the accepted events, and exits 0. Exits 1 when there is none. CI's plan job uses it to skip a push whose
# tree already passed on its pull request.
#
#   scripts/ci-find-passed-run.sh <artifact-name> <workflow-name> <event>...
#
# Needs gh (authenticated through GH_TOKEN) and GITHUB_REPOSITORY.
set -eu

usage="Usage: ci-find-passed-run.sh <artifact-name> <workflow-name> <event>..."
artifact="${1:?$usage}"
workflow="${2:?$usage}"
shift 2
[ "$#" -gt 0 ] || {
  echo "$usage" >&2
  exit 2
}
repository="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must name the owner/repository to search}"

is_accepted_event() {
  for accepted in "$@"; do
    [ "$event" = "$accepted" ] && return 0
  done
  return 1
}

if ! runs="$(gh api "repos/$repository/actions/artifacts?name=$artifact&per_page=50" \
  --jq '.artifacts[] | select(.expired | not) | .workflow_run.id')"; then
  echo "::warning::Could not list the artifacts named $artifact, so no earlier run is trusted." >&2
  exit 1
fi

for run in $runs; do
  summary="$(gh api "repos/$repository/actions/runs/$run" --jq '[.event, (.conclusion // "pending"), .name] | join("\t")')" ||
    continue
  event="$(printf '%s' "$summary" | cut -f1)"
  conclusion="$(printf '%s' "$summary" | cut -f2)"
  name="$(printf '%s' "$summary" | cut -f3-)"
  if [ "$name" = "$workflow" ] && [ "$conclusion" = success ] && is_accepted_event "$@"; then
    echo "$run"
    exit 0
  fi
done
exit 1
