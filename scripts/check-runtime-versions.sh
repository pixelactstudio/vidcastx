#!/bin/sh
# One source for every runtime version. The files at the repository root decide:
#
#   .node-version                     Node.js      (CI, nodenv/fnm/nvm, Renovate)
#   .bun-version                      Bun          (CI, Renovate)
#   package.json#packageManager       pnpm         (corepack, CI)
#   pnpm-lock.yaml                    Turbo        (the locked root devDependency)
#
# Every Dockerfile, workflow and package.json#engines must agree with them. Fails with one line per mismatch.
set -eu

cd "$(git rev-parse --show-toplevel)"

problems=0

fail() {
  problems=$((problems + 1))
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    printf '::error file=%s::%s\n' "$1" "$2"
  else
    printf '✖ %s: %s\n' "$1" "$2" >&2
  fi
}

# First line of a file, without surrounding whitespace.
read_version_file() {
  sed -n '1{s/^[[:space:]]*//;s/[[:space:]]*$//;p;}' "$1"
}

# Prints "<file>:<line>:<version>" for every image reference such as node:24.21.0-bookworm-slim.
image_tags() {
  image="$1"
  shift
  grep -HnoE "(^|[^A-Za-z0-9_./-])${image}:[0-9][0-9A-Za-z.]*" "$@" 2>/dev/null |
    sed -E "s#^([^:]+):([0-9]+):.*${image}:([0-9][0-9A-Za-z.]*)\$#\\1:\\2:\\3#" || true
}

expect_tags() {
  label="$1" image="$2" expected="$3"
  shift 3
  image_tags "$image" "$@" | while IFS=: read -r file line version; do
    if [ "$version" != "$expected" ]; then
      printf '%s:%s\t%s %s is pinned here, but the source of truth says %s.\n' "$file" "$line" "$label" "$version" "$expected"
    fi
  done
}

tab="$(printf '\t')"

# Reads "<where><tab><message>" lines. A here-document keeps the loop, and its counter, in this shell.
report_mismatches() {
  while IFS="$tab" read -r where message; do
    [ -z "$where" ] || fail "$where" "$message"
  done <<EOF
$1
EOF
}

node_version="$(read_version_file .node-version)"
bun_version="$(read_version_file .bun-version)"
pnpm_version="$(sed -nE 's/.*"packageManager":[[:space:]]*"pnpm@([^"+]+).*/\1/p' package.json)"
turbo_version="$(sed -nE 's/^  turbo@([0-9][^:(]*):$/\1/p' pnpm-lock.yaml | head -n 1)"

case "$node_version" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) fail .node-version "must hold an exact version such as 24.21.0, found '$node_version'." ;;
esac
case "$bun_version" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) fail .bun-version "must hold an exact version such as 1.4.5, found '$bun_version'." ;;
esac
[ -n "$pnpm_version" ] || fail package.json "packageManager must name an exact pnpm version."
engines_node="$(sed -nE 's/.*"node":[[:space:]]*">=([0-9]+)".*/\1/p' package.json)"
[ "$engines_node" = "${node_version%%.*}" ] ||
  fail package.json "engines.node must be \">=${node_version%%.*}\", the major version of .node-version."
[ -n "$turbo_version" ] || fail pnpm-lock.yaml "no locked turbo version found."

for duplicate in .nvmrc .tool-versions .bunversion; do
  if [ -e "$duplicate" ]; then
    fail "$duplicate" "duplicates a runtime version; .node-version and .bun-version are the only source."
  fi
done

dockerfiles="$(git ls-files -- '*Dockerfile' '*Dockerfile.*' '*.dockerfile')"
workflows="$(git ls-files -- '.github/workflows/*.yml' '.github/workflows/*.yaml' '.github/actions/*/action.yml')"

# Word splitting of the file lists is intended: paths in this repository have no spaces.
# shellcheck disable=SC2086
mismatches="$(
  expect_tags "Node.js" node "$node_version" $dockerfiles
  expect_tags "Bun" oven/bun "$bun_version" $dockerfiles
  grep -HnE '^ARG PNPM_VERSION=' $dockerfiles | while IFS=: read -r file line text; do
    version="${text#ARG PNPM_VERSION=}"
    [ "$version" = "$pnpm_version" ] ||
      printf '%s:%s\tpnpm %s is pinned here, but package.json says %s.\n' "$file" "$line" "$version" "$pnpm_version"
  done
  grep -HnE '^ARG TURBO_VERSION=' $dockerfiles | while IFS=: read -r file line text; do
    version="${text#ARG TURBO_VERSION=}"
    [ "$version" = "$turbo_version" ] ||
      printf '%s:%s\tTurbo %s is pinned here, but pnpm-lock.yaml locks %s.\n' "$file" "$line" "$version" "$turbo_version"
  done
  grep -HnE '^[[:space:]]*(node|bun)-version:' $workflows | while IFS=: read -r file line _; do
    printf '%s:%s\tA literal runtime version; read it with node-version-file or bun-version-file instead.\n' "$file" "$line"
  done
)"
report_mismatches "$mismatches"

if [ "$problems" -gt 0 ]; then
  echo "Runtime versions disagree ($problems). Change the version file and every pin above together." >&2
  exit 1
fi
echo "Runtime versions agree: Node.js $node_version, Bun $bun_version, pnpm $pnpm_version, Turbo $turbo_version."
