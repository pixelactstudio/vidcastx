#!/bin/sh
# ShellCheck every tracked shell script, plus the Vite+ git hooks (POSIX sh, no shebang), with the pinned
# ShellCheck image. Needs Docker.
#
#   scripts/shellcheck.sh            every script
#   scripts/shellcheck.sh <file>...  only these (non-shell files are skipped)
set -eu

# renovate: datasource=docker depName=koalaman/shellcheck
image="koalaman/shellcheck:v0.11.0"
root="$(git rev-parse --show-toplevel)"
cd "$root"

is_hook() {
  case "$1" in
    .vite-hooks/_/*) return 1 ;;
    .vite-hooks/*) return 0 ;;
    *) return 1 ;;
  esac
}

list_files() {
  if [ "$#" -gt 0 ]; then
    for file in "$@"; do
      case "$file" in *.sh) ;; *) is_hook "$file" || continue ;; esac
      [ -f "$file" ] && printf '%s\n' "$file"
    done
  else
    git ls-files -- '*.sh' '.vite-hooks/*' ':!:.vite-hooks/_/*' ':!:.claude/**' ':!:.agents/**'
  fi
}

files="$(list_files "$@")"
scripts="$(printf '%s\n' "$files" | grep -v '^\.vite-hooks/' || true)"
hooks="$(printf '%s\n' "$files" | grep '^\.vite-hooks/' || true)"

shellcheck() {
  docker run --rm -v "$root:/repo:ro" -w /repo "$image" --format=gcc "$@"
}

status=0
# Word splitting of the file lists is intended: tracked paths have no spaces.
# shellcheck disable=SC2086
{
  [ -z "$scripts" ] || shellcheck $scripts || status=1
  [ -z "$hooks" ] || shellcheck --shell=sh $hooks || status=1
}
exit "$status"
