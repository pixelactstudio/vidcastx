#!/bin/sh
# Decides what one CI run does, and writes it to $GITHUB_OUTPUT and the job summary.
#
#   gate-passed      true on a push whose tree already passed CI on its pull request: everything else skips
#   base             the commit the changes are compared with (empty: none, so everything runs)
#   run-everything   true for pull requests to main, without a base, or when CI, Turbo, the lockfile,
#                    a runtime version or the test setup changed
#   turbo-scope      "--affected" (Turbo compares TURBO_SCM_BASE with TURBO_SCM_HEAD), or empty for all
#   shard-count      integration test shards; shards is the same as a JSON list for the matrix
#   migrations       true when the migration replay job should run
#   images           the images whose inputs changed, as a JSON list of compose services (api, app, worker,
#                    live-worker):
#                    the images job builds and smoke-tests these and refreshes their build cache. Every
#                    image on pushes (they warm the cache pull requests read) and when everything runs
#   tree             the git tree this run tests; tested-tree-artifact names the artifact that records it
#
# Inputs (environment): EVENT_NAME, TARGET_BRANCH, BASE_SHA, HEAD_SHA, GITHUB_REPOSITORY, GH_TOKEN.
# A workflow_dispatch run passes its own branch as TARGET_BRANCH and no BASE_SHA: on a branch other than dev or
# main (the run CI's autofix job starts), the target becomes the branch its open pull request targets (dev when
# there is none) and the base the merge-base with it, as on that pull request.
set -eu

event_name="${EVENT_NAME:-push}"
target_branch="${TARGET_BRANCH:-dev}"
head_sha="${HEAD_SHA:-$(git rev-parse HEAD)}"
output="${GITHUB_OUTPUT:-/dev/stdout}"
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
script_directory="$(cd "$(dirname "$0")" && pwd)"

# Integration test shards when this workspace is affected or everything runs; one otherwise.
wide_workspace=api
wide_shards=2

run_everything_paths='^(\.github/workflows/ci\.yml|\.github/actions/|scripts/ci-|scripts/check-|turbo\.json|[^/]+/[^/]+/turbo\.json|package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.node-version|\.bun-version|vite\.config\.ts|tsconfig\.json|tooling/|packages/testing/|[^/]+/[^/]+/vitest\.config\.[cm]?[jt]s)$|^(\.github/actions|tooling|packages/testing)/'
migration_paths='^packages/database/'
# Every image is built from these, besides its own workspace and the workspaces it depends on.
image_paths='^(docker-compose\.prod\.yml|\.dockerignore)$'
all_images='["api","app","worker","live-worker"]'

merge_base() {
  base="${BASE_SHA:-}"
  case "$base" in "" | 0000000000000000000000000000000000000000) return 0 ;; esac
  git cat-file -e "${base}^{commit}" 2>/dev/null || return 0
  git merge-base "$base" "$head_sha" || true
}

turbo_version() {
  sed -nE 's/^  turbo@([0-9][^:(]*):$/\1/p' pnpm-lock.yaml | head -n 1
}

affected_workspaces() {
  version="$(turbo_version)"
  [ -n "$version" ] || return 1
  npx --yes "turbo@$version" query affected --packages --base "$1" --head "$head_sha" 2>/dev/null |
    jq -r '.data.affectedPackages.items[].name'
}

reason_to_run_everything() {
  if [ "$target_branch" = main ]; then
    echo "the pull request targets main"
  elif [ -z "$1" ]; then
    echo "there is no base commit to compare with"
  elif ! files="$(git diff --name-only --no-renames "$1" "$head_sha")"; then
    echo "git could not list the changed files"
  elif printf '%s\n' "$files" | grep -Eq "$run_everything_paths"; then
    echo "CI, Turbo, the lockfile, a runtime version or the test setup changed"
  fi
}

# The compose service of each workspace that ships as an image.
image_of_workspace() {
  case "$1" in
    api) echo api ;;
    app) echo app ;;
    transcoder) echo worker ;;
    live-worker) echo live-worker ;;
  esac
}

# A JSON list of the images built from the given workspaces (one per line).
image_list() {
  images=""
  for workspace in $1; do
    image="$(image_of_workspace "$workspace")"
    [ -n "$image" ] && images="${images:+$images,}\"$image\""
  done
  printf '[%s]' "$images"
}

shard_list() {
  printf '[%s]' "$(seq -s, 1 "$1")"
}

# The branch the open pull request from branch $1 targets, or dev.
pull_request_target() {
  target="$(gh pr list --repo "${GITHUB_REPOSITORY:-}" --head "$1" --state open --json baseRefName \
    --jq '.[0].baseRefName // empty' 2>/dev/null || true)"
  printf '%s' "${target:-dev}"
}

main() {
  if [ "$event_name" = workflow_dispatch ]; then
    case "$target_branch" in
      main | dev) ;;
      *)
        target_branch="$(pull_request_target "$target_branch")"
        BASE_SHA="$(git rev-parse --verify --quiet "origin/$target_branch" || true)"
        ;;
    esac
  fi
  base="$(merge_base)"
  tree="$(git rev-parse "${head_sha}^{tree}")"
  artifact="ci-tested-tree-${target_branch}-${tree}"
  {
    echo "tree=$tree"
    echo "tested-tree-artifact=$artifact"
  } >>"$output"

  if [ "$event_name" = push ] && run="$("$script_directory/ci-find-passed-run.sh" "$artifact" CI pull_request)"; then
    {
      echo "gate-passed=true"
      echo "shard-count=1"
      echo "shards=$(shard_list 1)"
      echo "images=$all_images"
    } >>"$output"
    {
      echo "### Plan"
      echo
      echo "Pull request run [$run](https://github.com/${GITHUB_REPOSITORY}/actions/runs/$run) passed on the same tree, $(printf '%.8s' "$tree"), so this push skips checks and tests."
    } >>"$summary"
    return
  fi

  reason="$(reason_to_run_everything "$base")"
  turbo_scope=""
  shard_count="$wide_shards"
  migrations=true
  images="$all_images"
  affected="every workspace"
  if [ -z "$reason" ]; then
    turbo_scope="--affected"
    if workspaces="$(affected_workspaces "$base")"; then
      # The backticks are Markdown code spans for the summary, not command substitution.
      # shellcheck disable=SC2016
      affected="$(printf '%s\n' "$workspaces" | grep -vx '//' | sed 's/.*/`&`/' | paste -sd, - | sed 's/,/, /g')"
      [ -n "$affected" ] || affected="none"
      if ! printf '%s\n' "$workspaces" | grep -qxF "$wide_workspace"; then
        shard_count=1
      fi
      images="$(image_list "$workspaces")"
    else
      affected="unknown (Turbo could not list them), so the API's shards stay on"
    fi
    changed_files="$(git diff --name-only --no-renames "$base" "$head_sha")"
    printf '%s\n' "$changed_files" | grep -Eq "$migration_paths" || migrations=false
    if [ "$event_name" = push ] || printf '%s\n' "$changed_files" | grep -Eq "$image_paths"; then
      images="$all_images"
    fi
  fi

  {
    echo "gate-passed=false"
    echo "base=$base"
    echo "run-everything=$([ -n "$reason" ] && echo true || echo false)"
    echo "turbo-scope=$turbo_scope"
    echo "shard-count=$shard_count"
    echo "shards=$(shard_list "$shard_count")"
    echo "migrations=$migrations"
    echo "images=$images"
  } >>"$output"
  {
    echo "### Plan"
    echo
    if [ -n "$base" ]; then
      echo "- **Compared with:** $(printf '%.8s' "$base")."
    fi
    if [ -n "$reason" ]; then
      echo "- **Scope:** everything, because $reason."
    else
      echo "- **Scope:** the affected workspaces: $affected."
    fi
    echo "- **Integration test shards:** $shard_count."
    echo "- **Migration replay:** $migrations."
    # The backticks are Markdown code spans for the summary, not command substitution.
    # shellcheck disable=SC2016
    echo "- **Images to build and smoke-test:** $(printf '%s' "$images" | jq -r 'if length == 0 then "none (the system suites build every image from the cache)" else map("`" + . + "`") | join(", ") end')."
  } >>"$summary"
}

main
