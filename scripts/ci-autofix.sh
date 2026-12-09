#!/bin/sh
# CI's autofix job: brings the checked-out head up to date with what CI expects, one commit per fix.
#
#   build: update lockfile          when a package.json changed and pnpm-lock.yaml did not follow
#   build(db): generate migration   when the Drizzle schema changed without a migration (drizzle-kit generate)
#   docs: regenerate the API reference
#                                   when the routes changed and apps/docs/content/openapi.json or the generated
#                                   pages under apps/docs/content/docs/api-reference/ did not follow
#   style: format                   when `vp fmt` changes anything
#
# Nothing runs on a developer's machine: these fixes happen here and the job pushes them (see ci.yml). This
# script only makes the commits and decides whether they may be pushed; it fails, printing the diff and saving
# it as a patch, when they may not:
#   - a fix touches .github/ (GITHUB_TOKEN cannot push workflow changes),
#   - the head commit is already the bot's (loop guard: a second round of fixes means something is wrong),
#   - the job cannot push to the branch (a fork, or dev or main).
#
# Inputs (environment): BRANCH (the pull request's head branch), CAN_PUSH (true or false), PATCH_FILE (where
# to save the patch), DATABASE_URL (any URL: drizzle-kit generate reads no database).
# Outputs ($GITHUB_OUTPUT): pushable=true when it made commits that the job should push.
set -eu

branch="${BRANCH:?BRANCH must name the branch being fixed}"
can_push="${CAN_PUSH:-false}"
patch_file="${PATCH_FILE:-autofix.patch}"
output="${GITHUB_OUTPUT:-/dev/stdout}"
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
bot_name="github-actions[bot]"
bot_email="41898282+github-actions[bot]@users.noreply.github.com"

git config user.name "$bot_name"
git config user.email "$bot_email"
start="$(git rev-parse HEAD)"
head_author="$(git log -1 --format=%an)"
fixes=""

commit() {
  git commit --quiet --message "$1"
  fixes="${fixes}- \`$1\`
"
  echo "Committed: $1"
}

# The migration name: the branch without its type prefix, in snake case (feat/live-streams gives live_streams).
migration_name() {
  name="$(printf '%s' "${branch##*/}" | tr '[:upper:]' '[:lower:]' | sed -e 's/[^a-z0-9]/_/g' -e 's/__*/_/g' -e 's/^_//' -e 's/_$//')"
  printf '%s' "${name:-migration}"
}

install_dependencies() {
  echo "::group::pnpm install --frozen-lockfile"
  log="$(mktemp)"
  if pnpm install --frozen-lockfile >"$log" 2>&1; then
    cat "$log"
    echo "::endgroup::"
    return
  fi
  cat "$log"
  echo "::endgroup::"
  if ! grep -Eq 'ERR_PNPM_(OUTDATED_LOCKFILE|LOCKFILE_CONFIG_MISMATCH)' "$log"; then
    echo "::error::pnpm install failed for a reason other than an out-of-date lockfile; see the log above."
    exit 1
  fi
  echo "The lockfile is out of date: updating it."
  pnpm install --lockfile-only --no-frozen-lockfile
  git add pnpm-lock.yaml
  commit "build: update lockfile"
  pnpm install --frozen-lockfile
}

generate_migration() {
  name="$(migration_name)"
  echo "::group::drizzle-kit generate --name=$name"
  # No terminal: when drizzle-kit has a question (a rename or a drop and an add?), it fails or waits.
  if ! timeout 300 pnpm --filter studio run db:generate --name="$name" </dev/null; then
    echo "::endgroup::"
    echo "::error::drizzle-kit generate failed or asked a question. It asks when a schema change could be a rename" \
      "or a drop and an add of a column or table, and CI cannot answer. Split the change so there is nothing to ask" \
      "(add the new column or table, copy the data, drop the old one in a later pull request), or ask the owner to" \
      "generate this migration."
    exit 1
  fi
  echo "::endgroup::"
  if [ -n "$(git status --porcelain -- packages/database/drizzle)" ]; then
    git add packages/database/drizzle
    commit "build(db): generate migration"
  else
    echo "The migrations match the schema."
  fi
}

# The OpenAPI export builds the API in-process and opens no connection, but importing it reads the API's env.ts:
# give it the placeholders the API's unit tests use (apps/api/test/setup/env.ts), so the document never depends on
# the runner's environment.
regenerate_api_reference() {
  echo "::group::pnpm --filter api openapi:export && pnpm --filter docs api-reference"
  env \
    NODE_ENV=test \
    DATABASE_URL=postgresql://test:test@127.0.0.1:5432/vidcastx_test \
    REDIS_HOST=127.0.0.1 \
    REDIS_PORT=6379 \
    S3_ENDPOINT=http://127.0.0.1:9000 \
    S3_REGION=us-east-1 \
    S3_ACCESS_KEY_ID=test \
    S3_SECRET_ACCESS_KEY=test-secret \
    S3_BUCKET_NAME=vidcastx-test \
    JWT_SECRET=test-jwt-secret-for-testing-only-32chars! \
    TRANSCODER_SECRET=test-transcoder-secret \
    BETTER_AUTH_SECRET=test-better-auth-secret-at-least-32-characters \
    BETTER_AUTH_URL=http://localhost:4001 \
    TRUSTED_ORIGINS=http://localhost:4000 \
    API_PUBLIC_URL=http://localhost:4001 \
    PLAYBACK_SIGNING_SECRET=test-playback-signing-secret-at-least-32-chars \
    timeout 300 pnpm --filter api openapi:export </dev/null
  pnpm --filter docs api-reference
  echo "::endgroup::"
  reference="apps/docs/content/openapi.json apps/docs/content/docs/api-reference"
  # Word splitting of $reference is intended: two fixed paths without spaces.
  # shellcheck disable=SC2086
  if [ -n "$(git status --porcelain -- $reference)" ]; then
    # shellcheck disable=SC2086
    git add -- $reference
    commit "docs: regenerate the API reference"
  else
    echo "The API reference matches the routes."
  fi
}

format() {
  echo "::group::vp fmt . --write"
  pnpm format:fix
  echo "::endgroup::"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git add --update
    commit "style: format"
  else
    echo "Everything is formatted."
  fi
}

# Prints the fixes as a diff, saves them as a patch and fails with the reason.
refuse() {
  git format-patch --stdout "$start..HEAD" >"$patch_file"
  echo "::error::$1"
  echo "The fixes CI made, as a diff (also uploaded as the autofix-patch artifact; apply it with git am):"
  git --no-pager diff "$start" HEAD
  {
    echo "### Autofix"
    echo
    echo "$1"
    echo
    printf '%s' "$fixes"
  } >>"$summary"
  exit 1
}

main() {
  install_dependencies
  generate_migration
  regenerate_api_reference
  format

  if [ "$(git rev-parse HEAD)" = "$start" ]; then
    echo "Nothing to fix."
    echo "pushable=false" >>"$output"
    return
  fi

  if [ "$head_author" = "$bot_name" ]; then
    refuse "The head commit is already an autofix commit and CI would change files again. Fix the cause by hand."
  fi
  if git diff --name-only "$start" HEAD | grep -q '^\.github/'; then
    refuse "A fix changes files under .github/, which GITHUB_TOKEN cannot push. Apply the patch and push it yourself."
  fi
  if [ "$can_push" != true ]; then
    refuse "CI cannot push to $branch (a fork, or a protected branch). Apply the patch and push it yourself."
  fi

  echo "pushable=true" >>"$output"
  {
    echo "### Autofix"
    echo
    echo "Pushed to \`$branch\` and started CI on the new head:"
    echo
    printf '%s' "$fixes"
  } >>"$summary"
}

main
