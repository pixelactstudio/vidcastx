#!/bin/sh
# Adds to the job summary why a job failed, from the logs its steps captured: the lines that name a failure, then
# the tail of each log. The nightly workflow runs it as the last step of a failed job.
#
#   scripts/ci-failure-summary.sh <title> <log>...
#
# A log that is missing or empty is skipped; with none, the summary says the job failed before it ran anything.
set -eu

usage="Usage: ci-failure-summary.sh <title> <log>..."
title="${1:?$usage}"
shift
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
fence="$(printf '\140\140\140')"
escape="$(printf '\033')"
failure_lines=30
tail_lines=40

summarize_log() {
  clean="$(mktemp)"
  sed "s/${escape}\[[0-9;]*[A-Za-z]//g" "$1" >"$clean"
  failures="$(grep -E '(^|[ :])(FAIL|ERROR|Error:|AssertionError)|✖|✗|×' "$clean" | head -n "$failure_lines" || true)"
  echo "#### $(basename "$1")"
  echo
  if [ -n "$failures" ]; then
    echo "Lines that name a failure:"
    echo
    echo "$fence"
    printf '%s\n' "$failures"
    echo "$fence"
    echo
  fi
  echo "The last $tail_lines lines:"
  echo
  echo "$fence"
  tail -n "$tail_lines" "$clean"
  echo "$fence"
  echo
  rm -f "$clean"
}

{
  echo "### $title failed"
  echo
  found=0
  for log in "$@"; do
    [ -s "$log" ] || continue
    found=1
    summarize_log "$log"
  done
  if [ "$found" = 0 ]; then
    echo "No test output was captured: the job failed before it ran anything (checkout, set-up, install or build)."
    echo "Open the job's log and look for the first red step."
    echo
  fi
} >>"$summary"
