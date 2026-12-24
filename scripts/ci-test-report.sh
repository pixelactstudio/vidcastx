#!/bin/sh
# Merges the Vitest blob reports the unit and integration jobs uploaded, one workspace at a time:
# coverage is computed over every shard together and held to the workspace's floor (its vitest.config),
# and a JSON report is written. Then the coverage per workspace and the slowest test files go to the
# job summary. Exits 1 when a workspace's tests failed or its coverage fell under the floor.
#
#   scripts/ci-test-report.sh
#
# Run from the repository root after the blob reports are restored to <workspace>/.vitest-reports/.
# Needs the installed workspace (vitest) and jq.
set -eu

summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
listed_files=15
root="$(pwd)"
status=0
workspaces="$(find apps packages workers tooling -mindepth 2 -maxdepth 2 -type d -name .vitest-reports 2>/dev/null |
  sed 's#/\.vitest-reports$##' | sort)"

if [ -z "$workspaces" ]; then
  {
    echo "### Tests"
    echo
    echo "No test ran: no affected workspace has tests."
  } >>"$summary"
  exit 0
fi

for workspace in $workspaces; do
  echo "::group::Merge the reports of $workspace"
  if ! (cd "$workspace" && pnpm exec vitest run --merge-reports=.vitest-reports --coverage \
    --reporter=default --reporter=json --outputFile.json=.cache/vitest/report.json); then
    echo "::error::$workspace: a test failed or the coverage fell under the workspace's floor (see the log above)."
    status=1
  fi
  echo "::endgroup::"
done

percent() {
  jq -r ".total.$2.pct" "$1/coverage/coverage-summary.json" 2>/dev/null || echo "?"
}

{
  echo "### Tests"
  echo
  echo "| Workspace | Tests | Failed | Statements | Branches | Functions | Lines |"
  echo "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"
  for workspace in $workspaces; do
    report="$workspace/.cache/vitest/report.json"
    if [ -f "$report" ]; then
      tests="$(jq -r .numTotalTests "$report")"
      failed="$(jq -r .numFailedTests "$report")"
    else
      tests="?"
      failed="?"
    fi
    # The backticks are Markdown code spans, not command substitution.
    # shellcheck disable=SC2016
    printf '| `%s` | %s | %s | %s%% | %s%% | %s%% | %s%% |\n' "$workspace" "$tests" "$failed" \
      "$(percent "$workspace" statements)" "$(percent "$workspace" branches)" \
      "$(percent "$workspace" functions)" "$(percent "$workspace" lines)"
  done
  echo
  echo "### Slowest test files"
  echo
  echo "| File | Time | Result |"
  echo "| --- | ---: | --- |"
  for workspace in $workspaces; do
    report="$workspace/.cache/vitest/report.json"
    [ -f "$report" ] && jq -c --arg root "$root/" '.testResults[] | {
      file: (.name | ltrimstr($root)),
      ms: ([.endTime - .startTime, 0] | max),
      status
    }' "$report"
  done | jq -rs --argjson count "$listed_files" '
    sort_by(-.ms)[:$count][] | "| `\(.file)` | \(.ms / 1000 * 10 | round / 10) s | \(.status) |"'
} >>"$summary"

exit "$status"
