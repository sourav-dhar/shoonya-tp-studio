#!/usr/bin/env bash
# One-command preview of the frontend against a real backend (docs/handoff/PREVIEW.md).
#   scripts/preview.sh up [--reset] [--build] [--no-frontend] [--no-seed] [--ci-env] [--bundle <dir> | --pr <number>]
#   scripts/preview.sh down | status | accounts | seed | logs [service]
# The backend is built from a separate throwaway clone at the sha in ops/ci/core-ref and runs in the Docker Compose
# project shoonya-preview on ports bound to 127.0.0.1. Throwaway data only; nothing here talks to a server.
# PREVIEW_DRY_RUN=1 prints every state-changing command as "+ <command>" instead of running it (the CI test).
# Bash 3.2 compatible (macOS): no associative arrays, mapfile, readlink -f or timeout.
# shellcheck disable=SC2086  # $C is a command prefix on purpose: it must split into words
set -u

usage() {
  cat >&2 <<'EOF'
usage: scripts/preview.sh <command> [options]

commands:
  up                start the backend (pinned clone, Docker), migrate, seed the data and the throwaway logins, start the dev server
  down              stop the dev server and the containers (the database is kept)
  status            containers, dev server and the sha the database was migrated with
  logs [service]    last 200 log lines of a compose service, or of the dev server (logs frontend)
  accounts          print the throwaway logins (role, key, address, password; ops/preview/.state/accounts.local.json)
  seed              run only the seed again on the running stack (adds what is missing, changes nothing else)

options of up:
  --reset           delete the preview database first (docker compose down -v)
  --build           rebuild the backend image even when it already carries the pinned sha
  --no-frontend     do not start the dev server
  --no-seed         create only the bootstrap login of 3.0-2a (a superuser without an organisation), no seeded data
  --bundle <dir>    serve a production build (npm run build:preview) instead of the dev server, on 127.0.0.1 only
  --pr <number>     download and serve the bundle that CI built for that pull request of this repository (needs gh)
  --ci-env          run the backend as CI does: ENV=ci, DEBUG off (ops/ci/compose.ci.yml); seed, logs, status and down then follow it

environment:
  CORE_DIR (clone of the backend, default: next to the main checkout, backend-preview), PREVIEW_CORE_URL,
  PREVIEW_PROJECT (must start with shoonya-preview), PREVIEW_API_PORT (8010), PREVIEW_WEB_PORT (3010), PREVIEW_MAIL_PORT (8025),
  PREVIEW_HEALTH_TIMEOUT (180 s), PREVIEW_WEB_TIMEOUT (240 s), PREVIEW_DRY_RUN=1

exit codes: 0 ok; 2 usage, malformed ops/ci/core-ref or a bundle that cannot be served; 3 clone or pinned sha
  unavailable, or the pull request, its successful CI run or its bundle cannot be read or downloaded; 4 Docker not running;
  5 port taken; 6 timeout or failed compose step; 7 the backend clone has local changes; 8 the database was migrated
  by a newer backend (use up --reset); 9 the bootstrap login was refused; 10 the seed refused or failed (its message
  is shown; exit 6 of the seed means a user outside @preview.shoonya.invalid exists: use up --reset); 1 nothing to
  show (no dev server log or login yet)
EOF
}

die() { # <exit code> <message>
  echo "$2" >&2
  exit "$1"
}

COMMAND="${1:-}"
[ $# -gt 0 ] && shift
RESET=0
BUILD=0
NOFE=0
NOSEED=0
CIENV=0
BUNDLE=""
BUNDLE_ARG=""
BUNDLE_SET=0
PR=""
PR_SET=0
PR_LABEL=""
LOG_SERVICE=""
case "$COMMAND" in
  up)
    while [ $# -gt 0 ]; do
      case "$1" in
        --reset) RESET=1 ;;
        --build) BUILD=1 ;;
        --no-frontend) NOFE=1 ;;
        --no-seed) NOSEED=1 ;;
        --ci-env) CIENV=1 ;;
        --bundle)
          [ $# -ge 2 ] && [ "$BUNDLE_SET" = 0 ] || { usage; exit 2; }
          BUNDLE_ARG="$2"
          BUNDLE_SET=1
          shift
          ;;
        --pr)
          [ $# -ge 2 ] && [ "$PR_SET" = 0 ] || { usage; exit 2; }
          PR="$2"
          PR_SET=1
          shift
          ;;
        *) usage; exit 2 ;;
      esac
      shift
    done
    [ "$BUNDLE_SET" = 0 ] || [ "$NOFE" != 1 ] || { usage; exit 2; }
    [ "$PR_SET" = 0 ] || { [ "$NOFE" != 1 ] && [ "$BUNDLE_SET" = 0 ]; } || { usage; exit 2; }
    PR_RE='^[1-9][0-9]{0,6}$'
    if [ "$PR_SET" = 1 ] && ! [[ "$PR" =~ $PR_RE ]]; then
      die 2 "--pr needs a pull request number (digits, no leading zero), got: $PR"
    fi
    if [ "$BUNDLE_SET" = 1 ]; then
      # absolute from the caller's directory, before the cd to the repository root
      [ -d "$BUNDLE_ARG" ] || die 2 "no bundle directory at $BUNDLE_ARG"
      BUNDLE="$(cd "$BUNDLE_ARG" && pwd)"
    fi
    ;;
  down | status | accounts | seed)
    [ $# -eq 0 ] || { usage; exit 2; }
    ;;
  logs)
    [ $# -le 1 ] || { usage; exit 2; }
    LOG_SERVICE="${1:-}"
    SERVICE_RE='^[a-z][a-z0-9_-]*$'
    if [ -n "$LOG_SERVICE" ] && ! [[ "$LOG_SERVICE" =~ $SERVICE_RE ]]; then
      usage
      exit 2
    fi
    ;;
  -h | --help | help)
    usage
    exit 0
    ;;
  *)
    usage
    exit 2
    ;;
esac

cd "$(git rev-parse --show-toplevel)" || exit 2

DRY="${PREVIEW_DRY_RUN:-0}"
PROJECT="${PREVIEW_PROJECT:-shoonya-preview}"
API_PORT="${PREVIEW_API_PORT:-8010}"
WEB_PORT="${PREVIEW_WEB_PORT:-3010}"
MAIL_PORT="${PREVIEW_MAIL_PORT:-8025}"
HEALTH_TIMEOUT="${PREVIEW_HEALTH_TIMEOUT:-180}"
WEB_TIMEOUT="${PREVIEW_WEB_TIMEOUT:-240}"
CORE_URL="${PREVIEW_CORE_URL:-https://github.com/sourav-dhar/shoonya-tp-core.git}"
# One word: a value with a space or a shell character would word-split into compose arguments ($C is unquoted).
PROJECT_RE='^shoonya-preview[A-Za-z0-9_-]*$'
[[ "$PROJECT" =~ $PROJECT_RE ]] ||
  die 2 "PREVIEW_PROJECT must start with shoonya-preview and hold only letters, digits, - and _ (down -v on another compose project would delete its data)"
STATE="ops/preview/.state"
ACCOUNTS="$STATE/accounts.local.json"
C="docker compose -p $PROJECT -f ops/preview/compose.preview.yml"
# The environment: up runs dev unless --ci-env; seed, logs, status and down follow what the last up recorded.
SEED_FILES="ops/preview/compose.preview.yml"
if [ "$COMMAND" = up ]; then
  if [ "$CIENV" = 1 ]; then ENV_NAME=ci; else ENV_NAME=dev; fi
else
  ENV_NAME="$(cat "$STATE/env" 2> /dev/null)"
  [ "$ENV_NAME" = ci ] || ENV_NAME=dev
fi
if [ "$ENV_NAME" = ci ]; then
  if [ -f ops/ci/compose.ci.yml ]; then
    C="$C -f ops/ci/compose.ci.yml"
    SEED_FILES="$SEED_FILES ops/ci/compose.ci.yml"
  else
    # down, status and logs must still reach a stack that was started with the override (a checkout without it)
    case "$COMMAND" in
      down | status | logs) echo "warning: ops/ci/compose.ci.yml is missing; using only ops/preview/compose.preview.yml" >&2 ;;
      *) die 2 "ops/ci/compose.ci.yml is missing" ;;
    esac
  fi
fi
export PREVIEW_API_PORT="$API_PORT" PREVIEW_WEB_PORT="$WEB_PORT" PREVIEW_MAIL_PORT="$MAIL_PORT"

# check_bundle <abs dir> (exit 2 when it is not one): a bundle is served only when it is a build for this preview's API (the plain build calls
# localhost:8000, an e2e bundle calls http://api.test, a hand-built one could call any host).
check_bundle() {
  local js f label="${2:-the bundle in $1}"
  [ -f "$1/index.html" ] || die 2 "$label is not a built bundle (no index.html): build it with npm run build:preview"
  js=""
  for f in "$1"/static/js/main.*.js; do
    [ -f "$f" ] && { js="$f"; break; }
  done
  if [ -z "$js" ] || ! grep -q -F "\"http://localhost:$API_PORT\"" "$js"; then
    die 2 "$label was not built for http://localhost:$API_PORT (npm run build:preview builds for 8010; another API port needs REACT_APP_BASE_URL=http://localhost:<port>)"
  fi
}
[ -z "$BUNDLE" ] || check_bundle "$BUNDLE"
if [ -n "$BUNDLE" ] || [ "$PR_SET" = 1 ]; then
  [ -x node_modules/.bin/serve ] || die 2 "node_modules/.bin/serve is missing: run npm ci --legacy-peer-deps first"
fi

# with_timeout <seconds> <command...>: runs a command quietly, kills it after the time (exit 124). bash 3.2 has no
# `timeout`, and `docker info` hangs when Docker Desktop is half started.
with_timeout() {
  local secs="$1" pid ticks=0 limit
  shift
  limit=$((secs * 2))
  "$@" > /dev/null 2>&1 &
  pid=$!
  while kill -0 "$pid" 2> /dev/null && [ "$ticks" -lt "$limit" ]; do
    sleep 0.5
    ticks=$((ticks + 1))
  done
  if kill -0 "$pid" 2> /dev/null; then
    kill "$pid" 2> /dev/null
    wait "$pid" 2> /dev/null
    return 124
  fi
  wait "$pid"
}

# run <command...>: runs it, or in a dry run prints it as "+ <command>" and succeeds.
run() {
  if [ "$DRY" = 1 ]; then
    echo "+ $*"
    return 0
  fi
  "$@"
}

# The last 50 lines of the web container's log, to stderr, then exit 6.
fail_stack() { # <message>
  echo "$1" >&2
  run $C logs --tail 50 web >&2
  exit 6
}

# step <command...>: a compose step; a failure is exit 6 with the web log.
step() {
  run "$@" || fail_stack "a compose step failed: $*"
}

# frontend.pid holds two lines: the pid and the process start time (ps lstart) taken when the dev server was started.
frontend_pid() {
  [ -f "$STATE/frontend.pid" ] && head -1 "$STATE/frontend.pid"
}

process_started() { # <pid>: the start time of a live process (empty when it is gone)
  ps -p "$1" -o lstart= 2> /dev/null | sed 's/^ *//'
}

# True only when frontend.pid names the very process that was started (same pid, same start time, still an npm or
# node command line): a pid reused by another program after a crash or a reboot never matches, so it is never killed.
frontend_alive() {
  local pid recorded
  pid="$(frontend_pid)" || return 1
  recorded="$(sed -n 2p "$STATE/frontend.pid")"
  [ -n "$pid" ] && [ -n "$recorded" ] && kill -0 "$pid" 2> /dev/null &&
    [ "$(process_started "$pid")" = "$recorded" ] &&
    ps -p "$pid" -o command= 2> /dev/null | grep -q -E 'npm|node|react-scripts'
}

descendants() { # <pid>: the pid and all its descendants
  local child
  echo "$1"
  for child in $(pgrep -P "$1" 2> /dev/null); do
    descendants "$child"
  done
}

stop_frontend() {
  local pid all p n
  if [ "$DRY" = 1 ]; then
    [ -f "$STATE/frontend.pid" ] && echo "+ kill $(frontend_pid) and its child processes; rm -f $STATE/frontend.pid"
    return 0
  fi
  if frontend_alive; then
    pid="$(frontend_pid)"
    all="$(descendants "$pid")"
    for p in $all; do kill "$p" 2> /dev/null; done
    n=0
    while [ "$n" -lt 10 ] && kill -0 "$pid" 2> /dev/null; do
      sleep 0.5
      n=$((n + 1))
    done
    for p in $all; do kill -0 "$p" 2> /dev/null && kill -9 "$p" 2> /dev/null; done
    case "$(cat "$STATE/frontend.mode" 2> /dev/null)" in
      "bundle "*) echo "bundle server stopped" ;;
      *) echo "dev server stopped" ;;
    esac
  fi
  rm -f "$STATE/frontend.pid" "$STATE/frontend.mode"
}

# Prints the login block of the summary and of `accounts`: one line per account (role, key, address, password, note).
print_login() {
  if [ ! -f "$ACCOUNTS" ]; then
    echo "no login yet: run scripts/preview.sh up" >&2
    return 1
  fi
  echo "Logins (throwaway, this machine only; also in $ACCOUNTS):"
  node scripts/seed/accounts-file.js print "$ACCOUNTS"
}

# Seeds the running stack: the accounts file (a password per login account, kept when it exists), then the seed in the
# web container. A refusal or failure is exit 10 with the seed's own message (already shown by run-seed.sh).
seed_database() {
  local code
  run node scripts/seed/accounts-file.js ensure "$ACCOUNTS" --source seed ||
    die 10 "the accounts file $ACCOUNTS could not be prepared"
  run env PREVIEW_PROJECT="$PROJECT" scripts/seed/run-seed.sh $SEED_FILES
  code=$?
  if [ "$code" -ne 0 ]; then
    echo "the seed did not complete (exit $code); its output is in $STATE/seed.log" >&2
    if [ "$code" -eq 6 ]; then
      echo "a user outside @preview.shoonya.invalid exists, usually from an invite sent during a preview: run scripts/preview.sh up --reset" >&2
    fi
    exit 10
  fi
}

# --- commands that do not start anything ---------------------------------------------------------------------------
case "$COMMAND" in
  down)
    stop_frontend
    run $C down --remove-orphans
    exit $?
    ;;
  status)
    run $C ps
    if frontend_alive; then
      MODE="$(cat "$STATE/frontend.mode" 2> /dev/null || echo dev)"
      case "$MODE" in
        "bundle "*) echo "bundle server: running (pid $(frontend_pid), ${MODE#bundle }, http://localhost:$WEB_PORT)" ;;
        *) echo "dev server: running (pid $(frontend_pid), http://localhost:$WEB_PORT)" ;;
      esac
    else
      echo "dev server: not running"
    fi
    echo "core-sha: $(cat "$STATE/core-sha" 2> /dev/null || echo none)"
    echo "env: $(cat "$STATE/env" 2> /dev/null || echo none)"
    exit 0
    ;;
  accounts)
    print_login
    exit $?
    ;;
  seed)
    seed_database
    echo "Seeded (ids in $STATE/manifest.json); logins: scripts/preview.sh accounts"
    exit 0
    ;;
  logs)
    if [ "$LOG_SERVICE" = frontend ]; then
      [ -f "$STATE/frontend.log" ] || die 1 "no dev server log yet ($STATE/frontend.log)"
      tail -n 200 "$STATE/frontend.log"
      exit 0
    fi
    # shellcheck disable=SC2086
    run $C logs --tail 200 $LOG_SERVICE
    exit $?
    ;;
esac

# --- up --------------------------------------------------------------------------------------------------------------

# 1. The pin: exactly one full lowercase sha.
[ -f ops/ci/core-ref ] || die 2 "ops/ci/core-ref must hold one full 40-character sha"
PIN="$(cat ops/ci/core-ref)"
SHA_RE='^[0-9a-f]{40}$'
[[ "$PIN" =~ $SHA_RE ]] || die 2 "ops/ci/core-ref must hold one full 40-character sha"

# 2. Docker first: nothing is cloned or fetched while the preview could not run anyway.
if [ "$DRY" = 1 ]; then
  echo "+ docker info"
else
  with_timeout 10 docker info ||
    die 4 "Docker is not running (or did not answer within 10 s): start Docker Desktop: open -a Docker, wait for it, retry"
fi

# --pr: the bundle that CI built for a pull request of this repository: the newest successful run of its head branch.
# gh is called with --jq so that one tab-separated line comes from stdout (its hints go to stderr). The artifact is
# downloaded into a fresh .tmp (gh refuses a non-empty directory), checked, and then replaces the kept copy; a kept
# copy is reused while the newest run is the same.
REPO_SLUG="sourav-dhar/shoonya-tp-studio" # a bare gh resolves to the upstream repository, never to this fork
fetch_pr_bundle() {
  local dir="$STATE/bundle-pr$PR" info head_sha cross runs run_id run_sha err tab
  tab="$(printf '\t')"
  command -v gh > /dev/null 2>&1 || die 2 "--pr needs the GitHub CLI: brew install gh, then gh auth login"
  if [ "$DRY" = 1 ]; then
    echo "+ gh pr view $PR --repo $REPO_SLUG --json headRefName,headRefOid,isCrossRepository --jq <head branch, head sha, cross-repository>"
    echo "+ gh run list --repo $REPO_SLUG --workflow CI --commit <head sha of PR $PR> --status success --limit 1 --json databaseId,headSha --jq <run id, head sha>"
    echo "+ gh run download <run id> --repo $REPO_SLUG -n preview-bundle -D $dir.tmp"
    BUNDLE="$(pwd)/$dir"
    PR_LABEL="PR $PR: CI run <run id>"
    return 0
  fi
  umask 077
  mkdir -p "$STATE"
  err="$(mktemp)"
  info="$(gh pr view "$PR" --repo "$REPO_SLUG" --json headRefName,headRefOid,isCrossRepository \
    --jq '[.headRefName, .headRefOid, (.isCrossRepository|tostring)] | @tsv' 2> "$err")" ||
    { cat "$err" >&2; rm -f "$err"; die 3 "cannot read PR $PR in $REPO_SLUG (gh auth status?)"; }
  IFS="$tab" read -r _ head_sha cross <<< "$info"
  [ "$cross" = false ] ||
    { rm -f "$err"; die 2 "PR $PR comes from another repository: --pr serves only branches of $REPO_SLUG (download and inspect it yourself, then use --bundle)"; }
  # By commit, never by branch name: a pull request from a fork can use the same branch name, and its run is not
  # this PR's code.
  runs="$(gh run list --repo "$REPO_SLUG" --workflow CI --commit "$head_sha" --status success --limit 1 \
    --json databaseId,headSha --jq '.[] | [(.databaseId|tostring), .headSha] | @tsv' 2> "$err")" ||
    { cat "$err" >&2; rm -f "$err"; die 3 "cannot list the CI runs of PR $PR (gh auth status?)"; }
  [ -n "$runs" ] ||
    { rm -f "$err"; die 3 "no successful CI run for the head of PR $PR ($(echo "$head_sha" | cut -c1-7)) yet (gh pr checks $PR --repo $REPO_SLUG)"; }
  IFS="$tab" read -r run_id run_sha <<< "$runs"
  [[ "$run_id" =~ ^[0-9]+$ ]] || { rm -f "$err"; die 3 "cannot read the CI run of PR $PR (got: $runs)"; }
  [ "$run_sha" = "$head_sha" ] ||
    { rm -f "$err"; die 3 "the CI run $run_id is for $(echo "$run_sha" | cut -c1-7), not for the head of PR $PR ($(echo "$head_sha" | cut -c1-7))"; }
  if [ -f "$dir/index.html" ] && [ "$(cat "$dir.run" 2> /dev/null)" = "$run_id" ]; then
    # a kept bundle was checked for the API port of that day: check it again for this one
    (check_bundle "$(pwd)/$dir" "the kept bundle of CI run $run_id in $dir") || { rm -f "$err"; exit 2; }
    echo "reusing the bundle of CI run $run_id"
  else
    rm -rf "$dir.tmp"
    gh run download "$run_id" --repo "$REPO_SLUG" -n preview-bundle -D "$dir.tmp" 2> "$err" ||
      { cat "$err" >&2; rm -rf "$dir.tmp" "$err"; die 3 "the preview-bundle of CI run $run_id could not be downloaded (artifacts are kept 14 days; for a new one: gh run rerun $run_id --repo $REPO_SLUG)"; }
    # an artifact is untrusted data: no symbolic links and no special files (a link could point outside the directory)
    if find "$dir.tmp" \( -type l -o \( ! -type f ! -type d \) \) | grep -q .; then
      rm -rf "$dir.tmp" "$err"
      die 3 "the preview-bundle of CI run $run_id holds a link or special file: refusing it"
    fi
    (check_bundle "$(pwd)/$dir.tmp" "the bundle of CI run $run_id") || { rm -rf "$dir.tmp" "$err"; exit 2; }
    rm -rf "$dir"
    mv "$dir.tmp" "$dir"
    echo "$run_id" > "$dir.run"
  fi
  rm -f "$err"
  BUNDLE="$(pwd)/$dir"
  PR_LABEL="PR $PR: CI run $run_id of $(echo "$run_sha" | cut -c1-7)"
}
[ "$PR_SET" != 1 ] || fetch_pr_bundle

# 3a. The clone, at the pin.
if [ -z "${CORE_DIR:-}" ]; then
  MAIN_CHECKOUT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
  CORE_DIR="$(dirname "$MAIN_CHECKOUT")/backend-preview"
fi
case "$CORE_DIR" in
  /*) ;;
  *) CORE_DIR="$(pwd)/$CORE_DIR" ;;
esac
# The clone is a throwaway: a working checkout is never used (its changes would be built, and `git checkout` would
# disturb it). The name is spelled in two parts so that no preview file contains it (test 14).
case "$(basename "$CORE_DIR")" in
  backend"-repo") die 3 "CORE_DIR=$CORE_DIR looks like a working checkout: never use a working checkout; the preview needs its own throwaway clone" ;;
esac
FRESH=0
if [ ! -e "$CORE_DIR/.git" ]; then
  run git clone --quiet "$CORE_URL" "$CORE_DIR" ||
    die 3 "backend clone not found at $CORE_DIR and git clone failed (check the network or set CORE_DIR)"
  FRESH=1
else
  ORIGIN="$(git -C "$CORE_DIR" remote get-url origin 2> /dev/null)"
  if [ "$ORIGIN" != "$CORE_URL" ]; then
    die 3 "the backend clone at $CORE_DIR has origin $ORIGIN, not $CORE_URL: remove the clone or set CORE_DIR"
  fi
  DIRTY="$(git -C "$CORE_DIR" status --porcelain --untracked-files=all 2> /dev/null)"
  if [ -n "$DIRTY" ]; then
    echo "the backend clone has local changes; it is a throwaway clone: discard them" >&2
    echo "$DIRTY" >&2
    exit 7
  fi
  if ! run git -C "$CORE_DIR" fetch --quiet origin; then
    if git -C "$CORE_DIR" cat-file -e "$PIN^{commit}" 2> /dev/null; then
      echo "warning: could not fetch the backend clone; using the commits it already has" >&2
    else
      die 3 "cannot fetch the backend clone at $CORE_DIR and the pinned sha is not in it (check the network)"
    fi
  fi
fi
run git -C "$CORE_DIR" checkout --quiet --detach "$PIN" ||
  die 3 "cannot check out $PIN in $CORE_DIR: is it a commit of the backend repository?"
if [ "$DRY" != 1 ] && [ "$(git -C "$CORE_DIR" rev-parse HEAD 2> /dev/null)" != "$PIN" ]; then
  die 3 "the backend clone at $CORE_DIR is not at $PIN after the checkout"
fi
# A pin that the fork's master does not contain (a branch that was rewritten or deleted) still builds, but the next
# person may not be able to fetch it.
if git -C "$CORE_DIR" rev-parse --verify -q origin/master > /dev/null 2>&1 &&
  ! git -C "$CORE_DIR" merge-base --is-ancestor "$PIN" origin/master 2> /dev/null; then
  echo "warning: the pin $(echo "$PIN" | cut -c1-7) is not on the backend fork's master" >&2
fi
export CORE_DIR CORE_SHA="$PIN"

# 3. Preconditions: ports, the database from a newer backend (Docker was checked first).
if [ "$DRY" = 1 ]; then
  echo "+ $C ps -q"
  OURS=""
else
  OURS="$($C ps -q 2> /dev/null)"
fi
check_port() { # <port> <ours: 1 when a listener there is this preview>
  if [ "$DRY" = 1 ]; then
    echo "+ lsof -nP -iTCP:$1 -sTCP:LISTEN"
    return 0
  fi
  if [ -n "$(lsof -nP -iTCP:"$1" -sTCP:LISTEN 2> /dev/null)" ] && [ "$2" != 1 ]; then
    die 5 "port $1 is taken (lsof -iTCP:$1 -sTCP:LISTEN)"
  fi
}
OWN_STACK=0
[ -n "$OURS" ] && OWN_STACK=1
check_port "$API_PORT" "$OWN_STACK"
check_port "$MAIL_PORT" "$OWN_STACK"
if [ "$NOFE" != 1 ]; then
  OWN_WEB=0
  frontend_alive && OWN_WEB=1
  check_port "$WEB_PORT" "$OWN_WEB"
fi
# (A clone that a dry run would create does not exist yet, so only then the guard cannot be evaluated.)
if [ "$RESET" != 1 ] && { [ "$DRY" != 1 ] || [ "$FRESH" != 1 ]; } && [ -f "$STATE/core-sha" ]; then
  OLD="$(cat "$STATE/core-sha")"
  if [ "$OLD" != "$PIN" ] && ! git -C "$CORE_DIR" merge-base --is-ancestor "$OLD" "$PIN" 2> /dev/null; then
    die 8 "the preview database was migrated by $(echo "$OLD" | cut -c1-7), which is not an ancestor of the pin $(echo "$PIN" | cut -c1-7): run scripts/preview.sh up --reset"
  fi
fi

# 4. The backend.
if [ "$RESET" = 1 ]; then
  step $C down -v --remove-orphans
  if [ "$DRY" = 1 ]; then
    echo "+ rm -f $STATE/core-sha $ACCOUNTS $STATE/manifest.json $STATE/seed.log"
  else
    rm -f "$STATE/core-sha" "$ACCOUNTS" "$STATE/manifest.json" "$STATE/seed.log"
  fi
fi
IMAGE_LABEL_FMT='{{ index .Config.Labels "org.shoonya.core-sha" }}'
if [ "$DRY" = 1 ]; then
  echo "+ docker image inspect -f '$IMAGE_LABEL_FMT' shoonya-core:preview"
  LABEL=""
else
  LABEL="$(docker image inspect -f "$IMAGE_LABEL_FMT" shoonya-core:preview 2> /dev/null || true)"
fi
if [ "$LABEL" != "$PIN" ] || [ "$BUILD" = 1 ]; then
  echo "building the backend image (first time: about 7 minutes; see K-56 if it stalls)"
  step env CORE_SHA="$PIN" $C build web
fi
step $C up -d --wait --wait-timeout "$HEALTH_TIMEOUT" db redis mailpit
step $C run --rm --no-deps web python manage.py migrate --noinput
step $C up -d --wait --wait-timeout "$HEALTH_TIMEOUT" web celery

API_URL="http://localhost:$API_PORT/users/account/me/fetch/"
if [ "$DRY" = 1 ]; then
  echo "+ curl -s -o /dev/null -w '%{http_code}' --max-time 3 $API_URL   (until 401)"
else
  START=$SECONDS
  while :; do
    CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$API_URL" 2> /dev/null)"
    [ "$CODE" = 401 ] && break
    if [ $((SECONDS - START)) -ge "$HEALTH_TIMEOUT" ]; then
      fail_stack "backend did not answer 401 on $API_URL within $HEALTH_TIMEOUT s"
    fi
    sleep 2
  done
fi
if [ "$DRY" = 1 ]; then
  echo "+ write $STATE/core-sha and $STATE/env"
else
  umask 077
  mkdir -p "$STATE"
  echo "$PIN" > "$STATE/core-sha"
  echo "$ENV_NAME" > "$STATE/env"
fi

# 5. The seed (or, with --no-seed, the bootstrap login). Passwords are generated once per database into the state file,
#    travel on stdin and never appear on a command line.
umask 077
if [ "$DRY" != 1 ]; then mkdir -p "$STATE"; fi
if [ "$NOSEED" = 1 ]; then
  PASSWORD="pv-dry-run"
  run node scripts/seed/accounts-file.js ensure "$ACCOUNTS" --source bootstrap ||
    die 9 "the accounts file $ACCOUNTS could not be prepared"
  BOOTSTRAP_PY="import runpy; runpy.run_path('/ops/bootstrap.py', run_name='__main__')"
  if [ "$DRY" = 1 ]; then
    echo "+ $C exec -T -e PREVIEW_BOOTSTRAP_PASSWORD web python manage.py shell -c $BOOTSTRAP_PY"
  else
    PASSWORD="$(node scripts/seed/accounts-file.js password "$ACCOUNTS" bootstrap)"
    [ -n "$PASSWORD" ] || die 9 "the bootstrap password in $ACCOUNTS cannot be read"
    BOOT_OUT="$(PREVIEW_BOOTSTRAP_PASSWORD="$PASSWORD" $C exec -T -e PREVIEW_BOOTSTRAP_PASSWORD web python manage.py shell -c "$BOOTSTRAP_PY" < /dev/null 2>&1)" ||
      die 9 "the bootstrap login was refused: $BOOT_OUT"
  fi
else
  seed_database
fi

# 6. The frontend: the dev server, or with --bundle a static server of a build. A running frontend of the other kind
#    (or of another directory) is stopped first.
if [ "$NOFE" != 1 ]; then
  if [ -n "$BUNDLE" ]; then
    FRONT_MODE="bundle $BUNDLE"
    FRONT_LABEL="bundle server"
  else
    FRONT_MODE=dev
    FRONT_LABEL="dev server"
  fi
  CUR="$(cat "$STATE/frontend.mode" 2> /dev/null || echo dev)"
  ALIVE=0
  frontend_alive && ALIVE=1
  if [ "$ALIVE" = 1 ] && [ "$CUR" != "$FRONT_MODE" ]; then
    stop_frontend
    ALIVE=0
  fi
  if [ "$ALIVE" = 1 ]; then
    if [ -n "$BUNDLE" ]; then
      echo "frontend already running (pid $(frontend_pid))"
    else
      echo "dev server already running (pid $(frontend_pid))"
    fi
  elif [ -n "$BUNDLE" ]; then
    if [ "$DRY" = 1 ]; then
      echo "+ NO_UPDATE_CHECK=1 nohup node_modules/.bin/serve -s $BUNDLE -l tcp://127.0.0.1:$WEB_PORT -n --no-port-switching > $STATE/frontend.log 2>&1 &"
    else
      # 127.0.0.1 only (serve -l <port> would listen on every interface); no clipboard; a taken port fails.
      NO_UPDATE_CHECK=1 nohup node_modules/.bin/serve -s "$BUNDLE" -l "tcp://127.0.0.1:$WEB_PORT" -n --no-port-switching > "$STATE/frontend.log" 2>&1 &
      echo $! > "$STATE/frontend.pid"
      process_started "$!" >> "$STATE/frontend.pid"
      echo "$FRONT_MODE" > "$STATE/frontend.mode"
    fi
  else
    [ -d node_modules ] || die 2 "node_modules is missing: run npm ci --legacy-peer-deps first"
    if [ "$DRY" = 1 ]; then
      echo "+ nohup env REACT_APP_BASE_URL=http://localhost:$API_PORT REACT_APP_APIGW_BASE_URL=http://localhost:$API_PORT PORT=$WEB_PORT HOST=127.0.0.1 BROWSER=none npm start > $STATE/frontend.log 2>&1 &"
    else
      # Both API variables are set explicitly: a value from the caller's shell or .env.local must not send any request
      # (or the throwaway token) to another host; src/config/config.js reads both.
      nohup env REACT_APP_BASE_URL="http://localhost:$API_PORT" REACT_APP_APIGW_BASE_URL="http://localhost:$API_PORT" PORT="$WEB_PORT" HOST=127.0.0.1 BROWSER=none npm start > "$STATE/frontend.log" 2>&1 &
      echo $! > "$STATE/frontend.pid"
      process_started "$!" >> "$STATE/frontend.pid"
      echo "$FRONT_MODE" > "$STATE/frontend.mode"
    fi
  fi
  if [ "$DRY" = 1 ]; then
    echo "+ curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://localhost:$WEB_PORT/   (until 200)"
  else
    if [ -n "$BUNDLE" ]; then
      echo "waiting for the bundle server"
    else
      echo "waiting for the dev server to compile (1-2 minutes the first time)"
    fi
    START=$SECONDS
    while :; do
      CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://localhost:$WEB_PORT/" 2> /dev/null)"
      [ "$CODE" = 200 ] && break
      if [ $((SECONDS - START)) -ge "$WEB_TIMEOUT" ]; then
        echo "the $FRONT_LABEL did not answer 200 on http://localhost:$WEB_PORT/ within $WEB_TIMEOUT s; last lines of $STATE/frontend.log:" >&2
        tail -n 50 "$STATE/frontend.log" >&2
        exit 6
      fi
      sleep 3
    done
  fi
fi

# 7. Summary.
echo "Preview ready (backend $(echo "$PIN" | cut -c1-7), ENV $ENV_NAME, compose project $PROJECT)"
if [ "$NOFE" = 1 ]; then
  echo "  App:  not started (--no-frontend)"
elif [ -n "$PR_LABEL" ]; then
  echo "  App:  http://localhost:$WEB_PORT ($PR_LABEL)"
elif [ -n "$BUNDLE" ]; then
  echo "  App:  http://localhost:$WEB_PORT (bundle $BUNDLE)"
else
  echo "  App:  http://localhost:$WEB_PORT"
fi
echo "  API:  http://localhost:$API_PORT"
echo "  Mail: http://localhost:$MAIL_PORT"
if [ "$DRY" = 1 ]; then
  echo "Logins: (dry run: not generated)"
else
  print_login
fi
if [ "$NOSEED" = 1 ]; then
  echo "Seeded: nothing (not seeded: --no-seed); only the bootstrap login exists"
else
  echo "Seeded: $(node scripts/seed/accounts-file.js summary "$STATE/manifest.json") (ids in $STATE/manifest.json)"
fi
echo "Stop: scripts/preview.sh down   Delete the data: scripts/preview.sh up --reset"
exit 0
