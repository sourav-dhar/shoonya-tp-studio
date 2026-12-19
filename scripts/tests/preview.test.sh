#!/usr/bin/env bash
# Tests of scripts/preview.sh with stubbed docker, lsof, curl, npm, nohup and git (clone and fetch), in throwaway
# repositories. No Docker, no network, no real dev server (bash 3.2 compatible).
#   npm run test:preview
# The last line is "PASS <passed>/<total>"; the exit code is 1 when any case failed (failed cases are named above it).
# shellcheck disable=SC2030,SC2031,SC2086  # env changes live in subshells on purpose; $FILES splits on purpose
set -u

SRC_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export GIT_CONFIG_NOSYSTEM=1
# Hermetic: nothing from the caller's shell may steer the script under test.
unset PREVIEW_PROJECT PREVIEW_API_PORT PREVIEW_WEB_PORT PREVIEW_MAIL_PORT PREVIEW_DRY_RUN PREVIEW_CORE_URL PREVIEW_HEALTH_TIMEOUT PREVIEW_WEB_TIMEOUT CORE_DIR CORE_SHA
REAL_GIT="$(command -v git)"
export REAL_GIT

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

G() { "$REAL_GIT" -c user.name=preview-test -c user.email=preview-test@preview.shoonya.invalid -c commit.gpgsign=false "$@"; }

TOTAL=43
PASSED=0
N=0
OUT=""
ERR=""
CODE=0
MISSING=""
C="docker compose -p shoonya-preview -f ops/preview/compose.preview.yml"

# --- stubs: first on PATH, every call is appended to $STUB_LOG ------------------------------------------------------
BIN="$WORK/bin"
mkdir -p "$BIN"
cat > "$BIN/docker" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STUB_LOG"
case "$1" in
  info) exit "${STUB_DOCKER_INFO:-0}" ;;
  image)
    if [ -n "${STUB_IMAGE_SHA:-}" ]; then echo "$STUB_IMAGE_SHA"; exit 0; fi
    exit 1 ;;
  compose)
    case " $* " in
      *"/seed/seed_preview.py"*)
        [ -n "${STUB_SEED_STDERR:-}" ] && echo "$STUB_SEED_STDERR" >&2
        if [ "${STUB_SEED_EXIT:-0}" -eq 0 ]; then
          echo "SEED OK (1 created, 0 already there)"
          echo "SEED_MANIFEST ${STUB_SEED_MANIFEST:-{\"seedVersion\": 1\}}"
        fi
        exit "${STUB_SEED_EXIT:-0}" ;;
      *" ps -q "*) [ -n "${STUB_COMPOSE_PS:-}" ] && printf '%s\n' "$STUB_COMPOSE_PS"; exit 0 ;;
    esac
    exit "${STUB_COMPOSE_EXIT:-0}" ;;
esac
exit 0
STUB
cat > "$BIN/lsof" <<'STUB'
#!/usr/bin/env bash
echo "lsof $*" >> "$STUB_LOG"
for a in "$@"; do
  case "$a" in -iTCP:*) p="${a#-iTCP:}" ;; esac
done
for t in ${STUB_PORTS_TAKEN:-}; do
  [ "$t" = "${p:-}" ] && echo "node 4242 someone 21u IPv6 0x1 0t0 TCP *:$p (LISTEN)"
done
exit 0
STUB
cat > "$BIN/curl" <<'STUB'
#!/usr/bin/env bash
echo "curl $*" >> "$STUB_LOG"
url=""
for a in "$@"; do case "$a" in http*) url="$a" ;; esac; done
if [ -n "${STUB_HTTP:-}" ]; then printf '%s' "$STUB_HTTP"; exit 0; fi
case "$url" in
  *:8010/*) printf '401' ;;
  *) printf '200' ;;
esac
exit 0
STUB
for s in npm nohup; do
  cat > "$BIN/$s" <<STUB
#!/usr/bin/env bash
echo "$s \$*" >> "\$STUB_LOG"
echo "launch-env NO_UPDATE_CHECK=\${NO_UPDATE_CHECK:-}" >> "\$STUB_LOG"
exit 0
STUB
done
cat > "$BIN/git" <<'STUB'
#!/usr/bin/env bash
echo "git $*" >> "$STUB_LOG"
for a in "$@"; do
  case "$a" in clone|fetch) exit "${STUB_GIT_NET:-0}" ;; ls-remote|pull|push|submodule) echo "git $a is not allowed in the preview test" >&2; exit 1 ;; esac
done
exec "$REAL_GIT" "$@"
STUB
cat > "$BIN/gh" <<'STUB'
#!/usr/bin/env bash
echo "gh $*" >> "$STUB_LOG"
case "$1 $2" in
  "pr view")
    if [ "${STUB_GH_PR_EXIT:-0}" -ne 0 ]; then echo "GraphQL: Could not resolve to a PullRequest" >&2; exit "$STUB_GH_PR_EXIT"; fi
    printf '%s\n' "${STUB_GH_PR:-}"; exit 0 ;;
  "run list")
    # like gh: --commit <sha> keeps only the runs of that commit (the second column of the stub's line)
    commit=""; prev=""
    for a in "$@"; do [ "$prev" = "--commit" ] && commit="$a"; prev="$a"; done
    if [ -n "$commit" ] && [ -n "${STUB_GH_RUNS:-}" ]; then
      sha="$(printf '%s' "$STUB_GH_RUNS" | cut -f2)"
      [ "$sha" = "$commit" ] || exit 0
    fi
    printf '%s' "${STUB_GH_RUNS:-}"; [ -n "${STUB_GH_RUNS:-}" ] && echo; exit 0 ;;
  "run download")
    if [ "${STUB_GH_DOWNLOAD_EXIT:-0}" -ne 0 ]; then echo "gh: download failed" >&2; exit "$STUB_GH_DOWNLOAD_EXIT"; fi
    dir=""; prev=""
    for a in "$@"; do [ "$prev" = "-D" ] && dir="$a"; prev="$a"; done
    [ -n "$dir" ] || { echo "no -D" >&2; exit 1; }
    if [ -d "$dir" ] && [ -n "$(ls -A "$dir")" ]; then echo "error extracting \"index.html\": file exists" >&2; exit 1; fi
    mkdir -p "$dir/static/js"
    echo '<html></html>' > "$dir/index.html"
    echo "const r={BASE_URL:\"http://localhost:${STUB_BUNDLE_PORT:-8010}\"};" > "$dir/static/js/main.0123abcd.js"
    [ -n "${STUB_BUNDLE_SYMLINK:-}" ] && ln -s /etc/hosts "$dir/static/js/link.js"
    exit 0 ;;
esac
echo "gh $* is not allowed in the preview test" >&2
exit 1
STUB
chmod +x "$BIN"/*

# --- fixture: a repository with the script and ops files, and a fake backend clone ------------------------------------
# $R repository, $CORE backend clone (commits A and B on master, C on a side branch), $STATE its .state directory.
fixture() {
  N=$((N + 1))
  D="$WORK/case$N"
  R="$D/repo"
  CORE="$D/core"
  STATE="$R/ops/preview/.state"
  mkdir -p "$D" "$R/scripts/seed" "$R/ops/preview" "$R/ops/ci" "$R/node_modules"
  "$REAL_GIT" init -q "$R"
  (
    cd "$R" || exit 1
    "$REAL_GIT" symbolic-ref HEAD refs/heads/master
    [ -f "$SRC_ROOT/scripts/preview.sh" ] && cp "$SRC_ROOT/scripts/preview.sh" scripts/preview.sh
    for f in "$SRC_ROOT"/ops/preview/*; do [ -f "$f" ] && cp "$f" ops/preview/; done
    for f in "$SRC_ROOT"/scripts/seed/*; do
      case "$f" in *.test.*) ;; *) [ -f "$f" ] && cp "$f" scripts/seed/ ;; esac
    done
    [ -f "$SRC_ROOT/ops/ci/compose.ci.yml" ] && cp "$SRC_ROOT/ops/ci/compose.ci.yml" ops/ci/
    printf 'node_modules\nops/preview/.state/\n' > .gitignore
    : > "$D/calls.log"
    printf 'placeholder\n' > ops/ci/core-ref
    G add -A
    G commit -q -m "fixture"
  )
  "$REAL_GIT" init -q "$CORE"
  (
    cd "$CORE" || exit 1
    "$REAL_GIT" symbolic-ref HEAD refs/heads/master
    mkdir backend
    echo a > backend/app.txt
    G add -A && G commit -q -m A
    SHA_A="$("$REAL_GIT" rev-parse HEAD)"
    echo b >> backend/app.txt
    G add -A && G commit -q -m B
    "$REAL_GIT" checkout -q -b side "$SHA_A"
    echo c > backend/side.txt
    G add -A && G commit -q -m C
    "$REAL_GIT" checkout -q master
    "$REAL_GIT" remote add origin https://github.com/sourav-dhar/shoonya-tp-core.git
  )
  SHA_A="$("$REAL_GIT" -C "$CORE" rev-parse master~1)"
  SHA_B="$("$REAL_GIT" -C "$CORE" rev-parse master)"
  SHA_C="$("$REAL_GIT" -C "$CORE" rev-parse side)"
  printf '%s\n' "$SHA_B" > "$R/ops/ci/core-ref"
}

# pv [NAME=value ...] <preview.sh arguments>: runs the script in the fixture; sets OUT, ERR, CODE.
pv() {
  (
    cd "$R" || exit 99
    export PATH="$BIN:$PATH" CORE_DIR="$CORE" STUB_LOG="$D/calls.log"
    while [ $# -gt 0 ]; do
      case "$1" in
        [A-Z_]*=*) export "${1?}"; shift ;;
        *) break ;;
      esac
    done
    bash scripts/preview.sh "$@" > "$D/out" 2> "$D/err"
  )
  CODE=$?
  OUT="$(cat "$D/out")"
  ERR="$(cat "$D/err")"
}

# A process whose command line contains "node" (a shell script that loops), standing in for a dev server or for an
# unrelated program. (A symlink named node to sleep is refused by the multi-call coreutils of newer Linux images.)
make_fake_node() {
  mkdir -p "$D/fake"
  printf '#!/bin/sh\nwhile :; do sleep 1; done\n' > "$D/fake/node"
  chmod +x "$D/fake/node"
}
# make_bundle <dir> [port]: a built bundle whose API base is http://localhost:<port> (default 8010), as build:preview makes.
make_bundle() {
  mkdir -p "$1/static/js"
  echo '<html></html>' > "$1/index.html"
  echo "const r={BASE_URL:\"http://localhost:${2:-8010}\"};" > "$1/static/js/main.0123abcd.js"
}
# make_serve: a node_modules/.bin/serve in the fixture (the stubbed launch never runs it).
make_serve() {
  mkdir -p "$R/node_modules/.bin"
  printf '#!/bin/sh\nexit 0\n' > "$R/node_modules/.bin/serve"
  chmod +x "$R/node_modules/.bin/serve"
}
calls() { cat "$D/calls.log"; }
# The dev server stub runs in the background of the script under test: give it up to 3 s to log its call.
wait_call() { local n=0; while [ "$n" -lt 30 ] && ! grep -qF -- "$1" "$D/calls.log"; do sleep 0.1; n=$((n + 1)); done; }

finish() { # <name> <ok: 0 passes>
  if [ "$2" -eq 0 ]; then
    PASSED=$((PASSED + 1))
    echo "ok   $1"
  else
    echo "FAIL $1: ${MISSING:-?}"
    [ -n "${DEBUG_PREVIEW_TEST:-}" ] && { printf '%s\n--- stderr\n%s\n--- calls\n%s\n' "$OUT" "$ERR" "$(calls)"; }
  fi
  MISSING=""
}

expect_code() { [ "$CODE" -eq "$1" ] || { MISSING="exit $1 (got $CODE; stderr: $ERR)"; return 1; }; }
expect_err() { printf '%s\n' "$ERR" | grep -qF -- "$1" || { MISSING="stderr contains: $1 (got: $ERR)"; return 1; }; }
expect_out() { printf '%s\n' "$OUT" | grep -qF -- "$1" || { MISSING="stdout contains: $1"; return 1; }; }
# in_order <text> <fixed pattern>...: each pattern appears on a later line than the previous one.
in_order() {
  local text="$1" prev=0 pat n
  shift
  for pat in "$@"; do
    n="$(printf '%s\n' "$text" | grep -n -F -- "$pat" | awk -F: -v p="$prev" '$1 > p { print $1; exit }')"
    [ -n "$n" ] || { MISSING="'$pat' after line $prev"; return 1; }
    prev="$n"
  done
}
# GNU stat first: on Linux `stat -f` is the file-system status command and succeeds with other output.
file_mode() { stat -c %a "$1" 2> /dev/null || stat -f %Lp "$1"; }

# 1
fixture; pv PREVIEW_DRY_RUN=1 up --reset
ok=0
expect_code 0 || ok=1
[ "$ok" -eq 0 ] && { in_order "$OUT" \
  "+ git -C $CORE fetch --quiet origin" \
  "+ git -C $CORE checkout --quiet --detach $SHA_B" \
  "+ $C down -v --remove-orphans" \
  "$C build web" \
  "+ $C up -d --wait --wait-timeout 180 db redis mailpit" \
  "+ $C run --rm --no-deps web python manage.py migrate --noinput" \
  "+ $C up -d --wait --wait-timeout 180 web celery" \
  "+ node scripts/seed/accounts-file.js ensure ops/preview/.state/accounts.local.json --source seed" \
  "+ env PREVIEW_PROJECT=shoonya-preview scripts/seed/run-seed.sh ops/preview/compose.preview.yml" \
  "REACT_APP_BASE_URL=http://localhost:8010 REACT_APP_APIGW_BASE_URL=http://localhost:8010 PORT=3010 HOST=127.0.0.1 BROWSER=none npm start" || ok=1; }
printf '%s\n' "$OUT" | grep -qF "/ops/bootstrap.py" && { ok=1; MISSING="no line runs the bootstrap when the seed runs"; }
finish "up --reset prints the full sequence" $ok

# 2
fixture; pv PREVIEW_DRY_RUN=1 down
ok=0
expect_code 0 || ok=1
expect_out "+ $C down --remove-orphans" || ok=1
printf '%s\n' "$OUT" | grep -E '(^| )-v( |$)' > /dev/null && { ok=1; MISSING="no -v on any line"; }
finish "down keeps the data" $ok

# 3
fixture; NONE="$D/none"
(cd "$R" && PATH="$BIN:$PATH" STUB_LOG="$D/calls.log" CORE_DIR="$NONE" PREVIEW_DRY_RUN=1 bash scripts/preview.sh up --no-frontend > "$D/out" 2> "$D/err")
CODE=$?; OUT="$(cat "$D/out")"; ERR="$(cat "$D/err")"
ok=0
expect_code 0 || ok=1
[ "$ok" -eq 0 ] && { in_order "$OUT" \
  "+ git clone --quiet https://github.com/sourav-dhar/shoonya-tp-core.git $NONE" \
  "+ git -C $NONE checkout --quiet --detach $SHA_B" || ok=1; }
if [ "$ok" -eq 0 ]; then
  (cd "$R" && PATH="$BIN:$PATH" STUB_LOG="$D/calls.log" STUB_GIT_NET=1 CORE_DIR="$NONE" bash scripts/preview.sh up --no-frontend > "$D/out" 2> "$D/err")
  CODE=$?; OUT="$(cat "$D/out")"; ERR="$(cat "$D/err")"
  expect_code 3 || ok=1
  expect_err "backend clone not found at $NONE and git clone failed (check the network or set CORE_DIR)" || ok=1
fi
finish "a missing clone is created" $ok

# 4
fixture; printf '%s\n' "$SHA_A" > "$R/ops/ci/core-ref"; pv PREVIEW_DRY_RUN=1 up --no-frontend
ok=0
expect_code 0 || ok=1
expect_out "+ git -C $CORE checkout --quiet --detach $SHA_A" || ok=1
first_compose="$(printf '%s\n' "$OUT" | grep -n -F 'docker compose' | head -1 | cut -d: -f1)"
checkout_line="$(printf '%s\n' "$OUT" | grep -n -F "checkout --quiet --detach $SHA_A" | head -1 | cut -d: -f1)"
{ [ -n "$checkout_line" ] && [ -n "$first_compose" ] && [ "$checkout_line" -lt "$first_compose" ]; } || { ok=1; MISSING="checkout (line ${checkout_line:-none}) before the first docker compose line (${first_compose:-none})"; }
expect_out "+ env CORE_SHA=$SHA_A $C build web" || ok=1
finish "up builds the pinned backend" $ok

# 5
fixture; echo stray > "$CORE/backend/stray.txt"; pv up --no-frontend
ok=0
expect_code 7 || ok=1
expect_err "backend/stray.txt" || ok=1
expect_err "the backend clone has local changes; it is a throwaway clone: discard them" || ok=1
finish "a dirty backend clone is refused" $ok

# 6
fixture; printf 'abc\n' > "$R/ops/ci/core-ref"; pv up --no-frontend
ok=0
expect_code 2 || ok=1
expect_err "ops/ci/core-ref must hold one full 40-character sha" || ok=1
pv fly
expect_code 2 || ok=1
printf '%s\n' "$ERR" | head -1 | grep -q '^usage: scripts/preview.sh' || { ok=1; MISSING="stderr starts 'usage: scripts/preview.sh' (got: $ERR)"; }
finish "a malformed core-ref is refused (and an unknown command prints usage)" $ok

# 7
fixture; pv STUB_DOCKER_INFO=1 up --no-frontend
ok=0
expect_code 4 || ok=1
expect_err "start Docker Desktop: open -a Docker" || ok=1
calls | grep -q 'compose' && { ok=1; MISSING="no compose call (calls: $(calls | tr '\n' '|'))"; }
calls | grep -qE '^git .*(fetch|clone|checkout)' && { ok=1; MISSING="Docker is checked before the clone is fetched or checked out"; }
finish "Docker not running is explained" $ok

# 8
fixture; pv STUB_PORTS_TAKEN=8025 up --no-frontend
ok=0
expect_code 5 || ok=1
expect_err "port 8025 is taken (lsof -iTCP:8025 -sTCP:LISTEN)" || ok=1
calls | grep -E 'compose .* up ' > /dev/null && { ok=1; MISSING="no compose up call"; }
finish "a taken port is named" $ok

# 9
fixture; pv "STUB_PORTS_TAKEN=8010 8025" STUB_COMPOSE_PS=abc123 up
ok=0
expect_code 0 || ok=1
expect_out "Preview ready" || ok=1
wait_call 'nohup env '
calls | grep -qF 'nohup env REACT_APP_BASE_URL=http://localhost:8010 REACT_APP_APIGW_BASE_URL=http://localhost:8010 PORT=3010 HOST=127.0.0.1 BROWSER=none npm start' || { ok=1; MISSING="calls.log holds the real nohup launch line with both API variables (calls: $(calls | grep nohup))"; }
finish "our own running stack is not a clash" $ok

# 10
fixture; pv STUB_HTTP=000 PREVIEW_HEALTH_TIMEOUT=1 up --no-frontend
ok=0
expect_code 6 || ok=1
expect_err "backend did not answer 401 on http://localhost:8010/users/account/me/fetch/ within 1 s" || ok=1
calls | grep -qF 'logs --tail 50 web' || { ok=1; MISSING="calls.log contains 'logs --tail 50 web'"; }
finish "a health timeout shows the web log" $ok

# 11
fixture; ok=0
pv STUB_IMAGE_SHA="$SHA_A" up --no-frontend
expect_code 0 || ok=1
calls | grep -qE 'compose .* build web' || { ok=1; MISSING="a build call when the label is $SHA_A and the pin $SHA_B"; }
: > "$D/calls.log"
pv STUB_IMAGE_SHA="$SHA_B" up --no-frontend
expect_code 0 || ok=1
calls | grep -qE 'compose .* build web' && { ok=1; MISSING="no build call when the label equals the pin"; }
: > "$D/calls.log"
pv STUB_IMAGE_SHA="$SHA_B" up --no-frontend --build
expect_code 0 || ok=1
calls | grep -qE 'compose .* build web' || { ok=1; MISSING="a build call with --build"; }
finish "the image is rebuilt when the pin changes" $ok

# 12
fixture; ok=0
mkdir -p "$STATE"
printf '%s\n' "$SHA_C" > "$STATE/core-sha"
pv up --no-frontend
expect_code 8 || ok=1
expect_err "the preview database was migrated by $(printf '%s' "$SHA_C" | cut -c1-7), which is not an ancestor of the pin $(printf '%s' "$SHA_B" | cut -c1-7): run scripts/preview.sh up --reset" || ok=1
pv up --reset --no-frontend
expect_code 0 || ok=1
printf '%s\n' "$SHA_A" > "$STATE/core-sha"
pv up --no-frontend
expect_code 0 || ok=1
finish "a database from a newer backend needs --reset" $ok

# 13
fixture; ok=0
pv up --no-frontend --no-seed
expect_code 0 || ok=1
ACC="$STATE/accounts.local.json"
[ -f "$ACC" ] || { ok=1; MISSING="$ACC exists"; }
if [ -f "$ACC" ]; then
  [ "$(file_mode "$ACC")" = "600" ] || { ok=1; MISSING="mode 600 (got $(file_mode "$ACC"))"; }
  grep -q 'bootstrap@preview.shoonya.invalid' "$ACC" || { ok=1; MISSING="the bootstrap address in $ACC"; }
  PW="$(sed -n 's/.*"password": "\(pv-[A-Za-z0-9]*\)".*/\1/p' "$ACC")"
  printf '%s\n' "$PW" | grep -qE '^pv-[A-Za-z0-9]{24}$' || { ok=1; MISSING="a password pv-<24 characters> (got '$PW')"; }
  before="$(printf '%s\n' "$OUT" | sed -n '1,/^Preview ready/p')"
  printf '%s\n' "$before" | grep -qF "$PW" && { ok=1; MISSING="the password is not printed before the summary"; }
  printf '%s\n' "$OUT" | sed -n '/^Preview ready/,$p' | grep -qF "$PW" || { ok=1; MISSING="the password is in the summary"; }
  pv up --no-frontend --no-seed
  PW2="$(sed -n 's/.*"password": "\(pv-[A-Za-z0-9]*\)".*/\1/p' "$ACC")"
  [ "$PW" = "$PW2" ] || { ok=1; MISSING="the second run keeps the password"; }
  calls | grep -qF "$PW" && { ok=1; MISSING="the password is never in a command line (calls.log)"; }
  printf '%s\n%s\n' "$OUT" "$ERR" | grep '^+ ' | grep -qF "$PW" && { ok=1; MISSING="the password is never on a '+ ' line"; }
  pv PREVIEW_DRY_RUN=1 up --no-frontend --no-seed
  printf '%s\n%s\n' "$OUT" "$ERR" | grep -qF "$PW" && { ok=1; MISSING="a dry run does not print the password"; }
fi
finish "the throwaway login is private and stable" $ok

# 14
ok=0
FILES="$SRC_ROOT/scripts/preview.sh $SRC_ROOT/ops/preview/compose.preview.yml $SRC_ROOT/ops/preview/preview.env $SRC_ROOT/ops/preview/healthcheck.py $SRC_ROOT/ops/preview/bootstrap.py"
for f in accounts.json accounts-file.js seed_preview.py seed_rows.py work_rows.py seed_work.py backend_calls.py verify_seed.py run-seed.sh; do FILES="$FILES $SRC_ROOT/scripts/seed/$f"; done
for f in $FILES; do [ -f "$f" ] || { ok=1; MISSING="$f exists"; }; done
if [ "$ok" -eq 0 ]; then
  if grep -n -E 'backend-repo|\.env\.prod|linode' $FILES > "$WORK/names.txt" 2>&1 && [ -s "$WORK/names.txt" ]; then
    ok=1; MISSING="no file names backend-repo, .env.prod or linode: $(head -3 "$WORK/names.txt" | tr '\n' ' ')"
  fi
  # every ports: entry binds 127.0.0.1 (inline list or one entry per line)
  awk '/^[[:space:]]*ports:/ {
         if ($0 ~ /\[/) {
           line = $0
           quoted = gsub(/"/, "\"", line) / 2
           bound = gsub(/"127\.0\.0\.1:/, "&", line)
           if (quoted == 0 || quoted != bound) { print "unbound port: " $0; bad = 1 }
         } else { inports = 1 }
         next }
       inports && /^[[:space:]]*-/ { if ($0 !~ /127\.0\.0\.1:/) { print "unbound port: " $0; bad = 1 } next }
       { inports = 0 }
       END { exit bad }' "$SRC_ROOT/ops/preview/compose.preview.yml" > "$WORK/ports.txt" 2>&1 || { ok=1; MISSING="every ports entry starts with 127.0.0.1: $(cat "$WORK/ports.txt")"; }
  # every address with an @ ends in .invalid
  if grep -o -h -E '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.-]+' $FILES | grep -v -E '\.invalid$' > "$WORK/addr.txt" && [ -s "$WORK/addr.txt" ]; then
    ok=1; MISSING="every address ends in .invalid: $(head -3 "$WORK/addr.txt" | tr '\n' ' ')"
  fi
  grep -q '^SHOONYA_PREVIEW=1$' "$SRC_ROOT/ops/preview/preview.env" || { ok=1; MISSING="preview.env sets SHOONYA_PREVIEW=1"; }
  grep -q 'PROD_SECURITY' "$SRC_ROOT/ops/preview/preview.env" && { ok=1; MISSING="preview.env has no PROD_SECURITY"; }
fi
finish "the preview names nothing real" $ok

# 15
fixture; ok=0
mkdir -p "$STATE" "$D/fake"
make_fake_node
"$D/fake/node" &
FAKE=$!
printf '%s\n' "$FAKE" > "$STATE/frontend.pid"
pv down
expect_code 0 || ok=1
kill -0 "$FAKE" 2> /dev/null || { ok=1; MISSING="an unrelated process named like node, with a stale pid file, is not killed"; }
[ ! -f "$STATE/frontend.pid" ] || { ok=1; MISSING="the stale pid file is removed"; }
printf '%s\n%s\n' "$FAKE" "Thu Jan  1 00:00:00 1970" > "$STATE/frontend.pid"
pv down
kill -0 "$FAKE" 2> /dev/null || { ok=1; MISSING="a pid file with the wrong start time does not match (the process was killed)"; }
kill "$FAKE" 2> /dev/null; wait "$FAKE" 2> /dev/null
finish "a stale pid file never kills an unrelated process" $ok

# 16
fixture; ok=0
mkdir -p "$STATE" "$D/fake"
make_fake_node
"$D/fake/node" &
FAKE=$!
printf '%s\n%s\n' "$FAKE" "$(ps -p "$FAKE" -o lstart= | sed 's/^ *//')" > "$STATE/frontend.pid"
pv status
expect_out "dev server: running (pid $FAKE" || ok=1
pv down
expect_code 0 || ok=1
sleep 1
kill -0 "$FAKE" 2> /dev/null && { ok=1; MISSING="the dev server recorded with its start time is stopped by down"; kill -9 "$FAKE" 2> /dev/null; }
wait "$FAKE" 2> /dev/null
finish "down stops the dev server it started" $ok

# 17
fixture; ok=0
pv PREVIEW_PROJECT=other-stack up --reset --no-frontend
expect_code 2 || ok=1
expect_err "PREVIEW_PROJECT must start with shoonya-preview" || ok=1
calls | grep -q 'compose' && { ok=1; MISSING="no compose call for a foreign project name"; }
pv PREVIEW_PROJECT=other-stack down
expect_code 2 || ok=1
pv PREVIEW_DRY_RUN=1 PREVIEW_PROJECT=shoonya-preview-2 up --no-frontend
expect_code 0 || ok=1
expect_out "docker compose -p shoonya-preview-2 -f ops/preview/compose.preview.yml" || ok=1
finish "a project name outside shoonya-preview* is refused" $ok

# 18
ok=0
if command -v python3 > /dev/null 2>&1; then
  python3 -I "$SRC_ROOT/scripts/tests/preview-bootstrap.test.py" > "$WORK/boot.txt" 2>&1 || { ok=1; MISSING="bootstrap.py guard tests: $(tail -5 "$WORK/boot.txt" | tr '\n' '|')"; }
else
  ok=1; MISSING="python3 is needed for the bootstrap guard tests"
fi
finish "the bootstrap guards refuse before any write (fake Django)" $ok

# 19
fixture; ok=0
"$REAL_GIT" -C "$CORE" remote set-url origin https://example.invalid/other.git
pv up --no-frontend
expect_code 3 || ok=1
expect_err "has origin https://example.invalid/other.git, not https://github.com/sourav-dhar/shoonya-tp-core.git" || ok=1
"$REAL_GIT" -C "$CORE" remote set-url origin https://github.com/sourav-dhar/shoonya-tp-core.git
OLDCORE="$CORE"
mkdir -p "$D/elsewhere"
CORE="$D/elsewhere/backend-repo"
mv "$OLDCORE" "$CORE"
pv up --no-frontend
expect_code 3 || ok=1
expect_err "never use a working checkout" || ok=1
finish "a clone with another origin or a working checkout is refused" $ok

# 20
fixture; ok=0
pv logs 'web;touch-pwned'
expect_code 2 || ok=1
calls | grep -q 'compose' && { ok=1; MISSING="no compose call for a bad service name"; }
pv PREVIEW_DRY_RUN=1 logs web
expect_code 0 || ok=1
expect_out "+ $C logs --tail 200 web" || ok=1
finish "logs accepts only a service name" $ok

# 21
fixture; ok=0
pv PREVIEW_DRY_RUN=1 up --no-frontend
expect_code 0 || ok=1
[ "$ok" -eq 0 ] && { in_order "$OUT" \
  "+ $C up -d --wait --wait-timeout 180 web celery" \
  "+ node scripts/seed/accounts-file.js ensure ops/preview/.state/accounts.local.json --source seed" \
  "+ env PREVIEW_PROJECT=shoonya-preview scripts/seed/run-seed.sh ops/preview/compose.preview.yml" \
  "Preview ready" \
  "Seeded: 2 organisations, 15 users (ids in ops/preview/.state/manifest.json)" || ok=1; }
finish "up seeds after the backend is healthy" $ok

# 22
fixture; ok=0
pv PREVIEW_DRY_RUN=1 up --no-seed --no-frontend
expect_code 0 || ok=1
expect_out "+ node scripts/seed/accounts-file.js ensure ops/preview/.state/accounts.local.json --source bootstrap" || ok=1
expect_out "exec -T -e PREVIEW_BOOTSTRAP_PASSWORD web python manage.py shell -c" || ok=1
printf '%s\n' "$OUT" | grep -qF "run-seed.sh" && { ok=1; MISSING="no line runs the seed with --no-seed"; }
expect_out "(not seeded: --no-seed)" || ok=1
finish "--no-seed keeps the bootstrap login" $ok

# 23
fixture; ok=0
pv STUB_SEED_EXIT=6 STUB_SEED_STDERR="refusing: 1 user(s) outside @preview.shoonya.invalid exist" up --no-frontend
expect_code 10 || ok=1
expect_err "refusing: 1 user(s) outside @preview.shoonya.invalid exist" || ok=1
expect_err "scripts/preview.sh up --reset" || ok=1
pv STUB_SEED_EXIT=1 STUB_SEED_STDERR="seed failed: ValueError: x" up --no-frontend
expect_code 10 || ok=1
expect_err "seed failed: ValueError: x" || ok=1
printf '%s\n' "$ERR" | grep -qF "up --reset" && { ok=1; MISSING="no --reset hint for a seed that failed for another reason"; }
finish "a refused seed explains itself" $ok

# 24
fixture; ok=0
pv up --no-frontend
expect_code 0 || ok=1
ACC="$STATE/accounts.local.json"
if [ -f "$ACC" ]; then
  [ "$(file_mode "$ACC")" = "600" ] || { ok=1; MISSING="mode 600 (got $(file_mode "$ACC"))"; }
  PWS="$(python3 -I -c 'import json, sys
for key, entry in sorted(json.load(open(sys.argv[1]))["accounts"].items()):
    print(key, entry.get("password", "-"))' "$ACC")"
  [ "$(printf '%s\n' "$PWS" | grep -c ' pv-[A-Za-z0-9]\{24\}$')" = 13 ] || { ok=1; MISSING="13 accounts with a pv- password (got: $(printf '%s' "$PWS" | grep -c ' pv-'))"; }
  printf '%s\n' "$PWS" | grep -qE '^(invited|requested) pv-' && { ok=1; MISSING="invited and requested have no password"; }
  [ "$(printf '%s\n' "$PWS" | grep -c ' -$')" = 2 ] || { ok=1; MISSING="exactly two accounts without a password"; }
  before="$(printf '%s\n' "$OUT" | sed -n '1,/^Preview ready/p')"
  after="$(printf '%s\n' "$OUT" | sed -n '/^Preview ready/,$p')"
  printf '%s\n' "$PWS" | while read -r key pw; do
    [ "$pw" = "-" ] && continue
    printf '%s\n' "$before" | grep -qF "$pw" && echo "LEAK-BEFORE $key"
    printf '%s\n' "$after" | grep -qF "$pw" || echo "MISSING-AFTER $key"
    calls | grep -qF "$pw" && echo "LEAK-CALLS $key"
    printf '%s\n%s\n' "$OUT" "$ERR" | grep '^+ ' | grep -qF "$pw" && echo "LEAK-PLUS $key"
  done > "$D/leaks.txt"
  [ -s "$D/leaks.txt" ] && { ok=1; MISSING="passwords stay out of calls.log and the output before the summary, and are all in the summary: $(head -3 "$D/leaks.txt" | tr '\n' ' ')"; }
  printf '%s\n' "$after" | grep -qF "(no login)" || { ok=1; MISSING="the summary marks the accounts without a login"; }
  pv up --no-frontend
  PWS2="$(python3 -I -c 'import json, sys
for key, entry in sorted(json.load(open(sys.argv[1]))["accounts"].items()):
    print(key, entry.get("password", "-"))' "$ACC")"
  [ "$PWS" = "$PWS2" ] || { ok=1; MISSING="the second run keeps every password"; }
  [ "$(cat "$STATE/manifest.json" 2> /dev/null)" = '{"seedVersion": 1}' ] || { ok=1; MISSING="manifest.json holds the SEED_MANIFEST json"; }
  [ "$(file_mode "$STATE/seed.log")" = "600" ] || { ok=1; MISSING="seed.log has mode 600"; }
else
  ok=1; MISSING="$ACC exists"
fi
finish "seeded logins are private and stable" $ok

# 25
fixture; ok=0
pv PREVIEW_DRY_RUN=1 seed
expect_code 0 || ok=1
expect_out "+ node scripts/seed/accounts-file.js ensure ops/preview/.state/accounts.local.json --source seed" || ok=1
expect_out "+ env PREVIEW_PROJECT=shoonya-preview scripts/seed/run-seed.sh ops/preview/compose.preview.yml" || ok=1
printf '%s\n' "$OUT" | grep -qE 'build|up -d|migrate|npm start' && { ok=1; MISSING="the seed command runs only the seed"; }
pv seed extra
expect_code 2 || ok=1
finish "seed reruns only the seed" $ok

# 26
ok=0
if command -v python3 > /dev/null 2>&1; then
  for t in seed-guards seed-rows seed-work-rows seed-calls; do
    python3 -I "$SRC_ROOT/scripts/tests/$t.test.py" > "$WORK/$t.txt" 2>&1 || { ok=1; MISSING="$t tests: $(tail -5 "$WORK/$t.txt" | tr '\n' '|')"; }
  done
else
  ok=1; MISSING="python3 is needed for the seed tests"
fi
finish "the seed's no-Docker tests pass" $ok

# 27
fixture; ok=0
pv STUB_SEED_MANIFEST='{"seedVersion": 1, "org": {"a": 1}, "users": {"x": 1, "y": 2}, "workspaces": {"w": 1, "v": 2, "u": 3}, "datasets": {"d": 1, "e": 2}, "projects": {"p": 1, "q": 2, "r": 3, "s": 4}, "counts": {"dataItems": {"d": 40, "e": 1200}, "tasks": {"p": 60, "q": 101, "r": 0, "s": 7}}}' up --no-frontend
expect_code 0 || ok=1
expect_out "Seeded: 1 organisations, 2 users, 3 workspaces, 2 datasets, 1,240 rows, 4 projects, 168 tasks (ids in ops/preview/.state/manifest.json)" || ok=1
printf '%s\n' "$OUT" | grep -qF "15 users, 5 workspaces" && { ok=1; MISSING="the summary is derived from the manifest, not hard-coded"; }
finish "the seeded summary comes from the manifest" $ok

# 28
fixture; ok=0
pv PREVIEW_DRY_RUN=1 up --reset --ci-env
expect_code 0 || ok=1
[ "$(printf '%s\n' "$OUT" | grep -c -F 'docker compose')" -ge 6 ] || { ok=1; MISSING="at least 6 docker compose lines"; }
printf '%s\n' "$OUT" | grep -F 'docker compose' | grep -v -F -- '-f ops/preview/compose.preview.yml -f ops/ci/compose.ci.yml' > "$D/plain.txt"
[ -s "$D/plain.txt" ] && { ok=1; MISSING="every compose line has both files: $(head -2 "$D/plain.txt" | tr '\n' ' ')"; }
expect_out "+ env PREVIEW_PROJECT=shoonya-preview scripts/seed/run-seed.sh ops/preview/compose.preview.yml ops/ci/compose.ci.yml" || ok=1
expect_out "Preview ready (backend $(printf '%s' "$SHA_B" | cut -c1-7), ENV ci, compose project shoonya-preview)" || ok=1
rm "$R/ops/ci/compose.ci.yml"
pv PREVIEW_DRY_RUN=1 up --ci-env
expect_code 2 || ok=1
expect_err "ops/ci/compose.ci.yml is missing" || ok=1
calls | grep -q 'compose' && { ok=1; MISSING="no compose call when the CI override is missing"; }
finish "--ci-env uses the CI environment" $ok

# 29
fixture; ok=0
pv up --ci-env --no-frontend
expect_code 0 || ok=1
[ "$(cat "$STATE/env" 2> /dev/null)" = ci ] || { ok=1; MISSING="$STATE/env holds ci (got: $(cat "$STATE/env" 2> /dev/null))"; }
calls | grep -qF -- '-f ops/preview/compose.preview.yml -f ops/ci/compose.ci.yml exec -T web' || { ok=1; MISSING="the seed's exec call carries both compose files (calls: $(calls | grep exec))"; }
pv PREVIEW_DRY_RUN=1 seed
expect_out "+ env PREVIEW_PROJECT=shoonya-preview scripts/seed/run-seed.sh ops/preview/compose.preview.yml ops/ci/compose.ci.yml" || ok=1
pv PREVIEW_DRY_RUN=1 logs web
expect_out "+ docker compose -p shoonya-preview -f ops/preview/compose.preview.yml -f ops/ci/compose.ci.yml logs --tail 200 web" || ok=1
pv status
expect_out "env: ci" || ok=1
pv PREVIEW_DRY_RUN=1 down
expect_out "+ docker compose -p shoonya-preview -f ops/preview/compose.preview.yml -f ops/ci/compose.ci.yml down --remove-orphans" || ok=1
: > "$D/calls.log"
pv up --no-frontend
expect_code 0 || ok=1
[ "$(cat "$STATE/env" 2> /dev/null)" = dev ] || { ok=1; MISSING="a plain up returns to dev (got: $(cat "$STATE/env" 2> /dev/null))"; }
[ "$(calls | grep -c 'compose.ci.yml')" = 0 ] || { ok=1; MISSING="a plain up passes no CI override"; }
finish "the environment is remembered for the other commands" $ok

# 30
fixture; ok=0
CI_YML="$SRC_ROOT/ops/ci/compose.ci.yml"
if [ -f "$CI_YML" ]; then
  [ "$(grep -c '^    pull_policy: never$' "$CI_YML")" = 2 ] || { ok=1; MISSING="pull_policy: never twice"; }
  [ "$(grep -c '^      ENV: ci$' "$CI_YML")" = 2 ] || { ok=1; MISSING="ENV: ci twice"; }
  [ "$(grep -c '^      ALLOWED_HOSTS: "localhost,127.0.0.1,web,testserver"$' "$CI_YML")" = 2 ] || { ok=1; MISSING="ALLOWED_HOSTS twice"; }
  [ "$(grep -E '^  [a-z]+:$' "$CI_YML" | tr -d ' \n')" = "web:celery:" ] || { ok=1; MISSING="services are exactly web and celery"; }
  grep -n -E 'ports:|image:|build:|volumes:|env_file:|command:|@|https?://|backend-repo|\.env\.prod|linode' "$CI_YML" > "$D/bad.txt" && { ok=1; MISSING="only the environment is overridden: $(head -2 "$D/bad.txt" | tr '\n' ' ')"; }
else
  ok=1; MISSING="$CI_YML exists"
fi
finish "the CI override changes only the environment" $ok

# 31
fixture; ok=0
make_bundle "$R/b"; make_serve
pv PREVIEW_DRY_RUN=1 up --bundle "$R/b"
expect_code 0 || ok=1
expect_out "+ NO_UPDATE_CHECK=1 nohup node_modules/.bin/serve -s $R/b -l tcp://127.0.0.1:3010 -n --no-port-switching > ops/preview/.state/frontend.log 2>&1 &" || ok=1
expect_out "App:  http://localhost:3010 (bundle $R/b)" || ok=1
printf '%s\n' "$OUT" | grep -qF 'npm start' && { ok=1; MISSING="no line starts the dev server in bundle mode"; }
(cd "$R/scripts" && PATH="$BIN:$PATH" STUB_LOG="$D/calls.log" CORE_DIR="$CORE" PREVIEW_DRY_RUN=1 bash preview.sh up --bundle ../b > "$D/out" 2> "$D/err")
CODE=$?; OUT="$(cat "$D/out")"; ERR="$(cat "$D/err")"
expect_code 0 || ok=1
expect_out "serve -s $R/b -l tcp://127.0.0.1:3010" || ok=1
[ "$(grep -c 'tcp://127.0.0.1:' "$SRC_ROOT/scripts/preview.sh")" -ge 1 ] || { ok=1; MISSING="preview.sh binds the bundle server to tcp://127.0.0.1"; }
# shellcheck disable=SC2016  # the pattern is a literal "$WEB_PORT" on purpose
grep -E 'serve .*-l "?\$WEB_PORT' "$SRC_ROOT/scripts/preview.sh" > /dev/null && { ok=1; MISSING="no serve -l <port> form (it listens on every interface)"; }
finish "--bundle serves a build on 127.0.0.1" $ok

# 32
fixture; ok=0
make_serve
make_bundle "$D/b8000" 8000
pv PREVIEW_DRY_RUN=1 up --bundle "$D/b8000"
expect_code 2 || ok=1
expect_err "was not built for http://localhost:8010" || ok=1
make_bundle "$R/b"
pv PREVIEW_DRY_RUN=1 PREVIEW_API_PORT=8011 up --bundle "$R/b"
expect_code 2 || ok=1
expect_err "was not built for http://localhost:8011" || ok=1
mkdir -p "$D/empty"
pv PREVIEW_DRY_RUN=1 up --bundle "$D/empty"
expect_code 2 || ok=1
expect_err "is not a built bundle (no index.html)" || ok=1
pv PREVIEW_DRY_RUN=1 up --bundle "$D/absent"
expect_code 2 || ok=1
expect_err "no bundle directory at" || ok=1
for args in "up --bundle" "up --bundle $R/b --pr 3" "up --bundle $R/b --no-frontend"; do
  pv PREVIEW_DRY_RUN=1 $args
  expect_code 2 || ok=1
  printf '%s\n' "$ERR" | head -1 | grep -q '^usage: scripts/preview.sh' || { ok=1; MISSING="'$args' prints usage (got: $ERR)"; }
done
calls | grep -q 'docker' && { ok=1; MISSING="no docker call before a refusal (calls: $(calls | tr '\n' '|'))"; }
make_bundle "$D/b8011" 8011
pv PREVIEW_DRY_RUN=1 PREVIEW_API_PORT=8011 up --bundle "$D/b8011"
expect_code 0 || ok=1
finish "--bundle refuses a bundle it cannot serve" $ok

# 33
fixture; ok=0
make_serve; make_bundle "$R/b"; make_fake_node
mkdir -p "$STATE"
"$D/fake/node" &
FAKE=$!
printf '%s\n%s\n' "$FAKE" "$(ps -p "$FAKE" -o lstart= | sed 's/^ *//')" > "$STATE/frontend.pid"
echo dev > "$STATE/frontend.mode"
pv up --bundle "$R/b" --no-seed
expect_code 0 || ok=1
sleep 1
kill -0 "$FAKE" 2> /dev/null && { ok=1; MISSING="the dev server is stopped when a bundle is asked for"; kill -9 "$FAKE" 2> /dev/null; }
wait "$FAKE" 2> /dev/null
wait_call 'nohup node_modules/.bin/serve'
calls | grep -qF "nohup node_modules/.bin/serve -s $R/b -l tcp://127.0.0.1:3010" || { ok=1; MISSING="the bundle server is launched (calls: $(calls | grep nohup))"; }
[ "$(cat "$STATE/frontend.mode" 2> /dev/null)" = "bundle $R/b" ] || { ok=1; MISSING="frontend.mode holds 'bundle $R/b' (got: $(cat "$STATE/frontend.mode" 2> /dev/null))"; }
"$D/fake/node" &
FAKE=$!
printf '%s\n%s\n' "$FAKE" "$(ps -p "$FAKE" -o lstart= | sed 's/^ *//')" > "$STATE/frontend.pid"
echo "bundle $R/b" > "$STATE/frontend.mode"
: > "$D/calls.log"
pv up --bundle "$R/b" --no-seed
expect_code 0 || ok=1
expect_out "frontend already running" || ok=1
calls | grep -q 'nohup' && { ok=1; MISSING="a bundle server of the same directory is kept (no nohup call)"; }
kill -0 "$FAKE" 2> /dev/null || { ok=1; MISSING="the bundle server of the same directory is not stopped"; }
pv up --no-seed
expect_code 0 || ok=1
sleep 1
kill -0 "$FAKE" 2> /dev/null && { ok=1; MISSING="the bundle server is stopped when the dev server is asked for"; kill -9 "$FAKE" 2> /dev/null; }
wait "$FAKE" 2> /dev/null
wait_call 'nohup env '
calls | grep -qF 'npm start' || { ok=1; MISSING="the dev server is launched again (calls: $(calls | grep nohup))"; }
[ "$(cat "$STATE/frontend.mode" 2> /dev/null)" = dev ] || { ok=1; MISSING="frontend.mode holds dev (got: $(cat "$STATE/frontend.mode" 2> /dev/null))"; }
pv down
[ ! -f "$STATE/frontend.mode" ] || { ok=1; MISSING="down removes frontend.mode"; }
finish "switching between the dev server and a bundle restarts the frontend" $ok

# The repository path as the script sees it (git reports the physical path: /private/var on macOS).
real_root() { (cd "$R" && pwd -P); }
GH_REPO="sourav-dhar/shoonya-tp-studio"

# 34
fixture; ok=0
make_serve; RP="$(real_root)"
pv PREVIEW_DRY_RUN=1 up --pr 12
expect_code 0 || ok=1
[ "$ok" -eq 0 ] && { in_order "$OUT" \
  "+ docker info" \
  "+ gh pr view 12 --repo $GH_REPO --json headRefName,headRefOid,isCrossRepository" \
  "+ gh run list --repo $GH_REPO --workflow CI --commit <head sha of PR 12> --status success --limit 1 --json databaseId,headSha" \
  "+ gh run download <run id> --repo $GH_REPO -n preview-bundle -D ops/preview/.state/bundle-pr12.tmp" \
  "+ git -C $CORE fetch --quiet origin" \
  "+ NO_UPDATE_CHECK=1 nohup node_modules/.bin/serve -s $RP/ops/preview/.state/bundle-pr12 -l tcp://127.0.0.1:3010" || ok=1; }
printf '%s\n' "$OUT" | grep -qF 'npm start' && { ok=1; MISSING="no line starts the dev server in --pr mode"; }
calls | grep -q '^gh ' && { ok=1; MISSING="a dry run calls no gh (calls: $(calls | tr '\n' '|'))"; }
finish "--pr downloads the CI bundle" $ok

# 35
fixture; ok=0
make_serve; RP="$(real_root)"
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"; RUN_OK="$(printf '4242\t%s' "$SHA_B")"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr 12 --no-seed
expect_code 0 || ok=1
calls | grep -qF "gh run download 4242 --repo $GH_REPO -n preview-bundle -D ops/preview/.state/bundle-pr12.tmp" || { ok=1; MISSING="the download call (calls: $(calls | grep '^gh' | tr '\n' '|'))"; }
[ -f "$STATE/bundle-pr12/index.html" ] || { ok=1; MISSING="the bundle is in $STATE/bundle-pr12"; }
[ ! -e "$STATE/bundle-pr12.tmp" ] || { ok=1; MISSING="the .tmp directory is gone"; }
[ "$(cat "$STATE/bundle-pr12.run" 2> /dev/null)" = 4242 ] || { ok=1; MISSING="bundle-pr12.run holds 4242"; }
wait_call 'nohup node_modules/.bin/serve'
calls | grep -qF "serve -s $RP/ops/preview/.state/bundle-pr12 -l tcp://127.0.0.1:3010" || { ok=1; MISSING="the serve line names the bundle (calls: $(calls | grep nohup))"; }
expect_out "App:  http://localhost:3010 (PR 12: CI run 4242 of $(printf '%s' "$SHA_B" | cut -c1-7))" || ok=1
calls | grep '^gh run list' | grep -qF -- "--commit $SHA_B" || { ok=1; MISSING="gh run list selects by --commit <head sha> (calls: $(calls | grep 'gh run list' | head -1))"; }
calls | grep '^gh run list' | grep -qF -- '--branch' && { ok=1; MISSING="gh run list does not rely on the branch name (a fork's branch can share it)"; }
calls | grep -qF 'launch-env NO_UPDATE_CHECK=1' || { ok=1; MISSING="the bundle server is launched with NO_UPDATE_CHECK=1 (calls: $(calls | grep launch-env))"; }
: > "$D/calls.log"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr 12 --no-seed
expect_code 0 || ok=1
expect_out "reusing the bundle of CI run 4242" || ok=1
calls | grep -q 'gh run download' && { ok=1; MISSING="the same run is not downloaded twice"; }
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$(printf '4243\t%s' "$SHA_B")" up --pr 12 --no-seed
expect_code 0 || ok=1
[ "$(cat "$STATE/bundle-pr12.run" 2> /dev/null)" = 4243 ] || { ok=1; MISSING="a newer run replaces the bundle (run file: $(cat "$STATE/bundle-pr12.run" 2> /dev/null); stderr: $ERR)"; }
finish "--pr serves the newest successful run and reuses it" $ok

# 36
fixture; ok=0
make_serve
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"; RUN_OK="$(printf '4242\t%s' "$SHA_B")"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr 12 --no-seed
calls | grep '^gh run list' | grep -qF -- '--status success' || { ok=1; MISSING="gh run list asks for --status success (calls: $(calls | grep 'gh run list' | head -1))"; }
: > "$D/calls.log"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS= up --pr 12
expect_code 3 || ok=1
expect_err "no successful CI run for the head of PR 12 ($(printf '%s' "$SHA_B" | cut -c1-7)) yet" || ok=1
calls | grep -q -E 'compose.* up |nohup' && { ok=1; MISSING="nothing is started without a successful run"; }
finish "--pr uses only a successful run" $ok

# 37
fixture; ok=0
make_serve
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$(printf '4242\t%s' "$SHA_A")" up --pr 12 --no-seed
expect_code 3 || ok=1
expect_err "no successful CI run for the head of PR 12 ($(printf '%s' "$SHA_B" | cut -c1-7)) yet" || ok=1
[ ! -e "$STATE/bundle-pr12" ] || { ok=1; MISSING="a run of another commit is not downloaded"; }
calls | grep -q -E 'gh run download|nohup' && { ok=1; MISSING="nothing is downloaded or started for a run of another commit"; }
finish "--pr serves only a run of the PR head commit" $ok

# 38
fixture; ok=0
make_serve
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"; RUN_OK="$(printf '4242\t%s' "$SHA_B")"
for bad in 12abc 0 '1;touch x' ../1 ''; do
  pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr "$bad"
  expect_code 2 || ok=1
done
pv up --pr
expect_code 2 || ok=1
calls | grep -q -E '^(gh|docker) ' && { ok=1; MISSING="no gh or docker call before the number is validated (calls: $(calls | tr '\n' '|'))"; }
[ -e "$R/x" ] || [ -e "$R/ops/preview/.state/x" ] && { ok=1; MISSING="'1;touch x' ran nothing"; }
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$(printf '4242;x\t%s' "$SHA_B")" up --pr 12
expect_code 3 || ok=1
calls | grep -q 'gh run download' && { ok=1; MISSING="a run id that is not digits is never passed to gh run download"; }
pv STUB_GH_PR="$(printf 'feature-x\t%s\ttrue' "$SHA_B")" STUB_GH_RUNS="$RUN_OK" up --pr 12
expect_code 2 || ok=1
expect_err "comes from another repository" || ok=1
pv STUB_GH_PR_EXIT=1 up --pr 12
expect_code 3 || ok=1
expect_err "cannot read PR 12" || ok=1
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" STUB_GH_DOWNLOAD_EXIT=1 up --pr 12
expect_code 3 || ok=1
expect_err "could not be downloaded" || ok=1
expect_err "kept 14 days" || ok=1
[ ! -e "$STATE/bundle-pr12.tmp" ] || { ok=1; MISSING="a failed download leaves no .tmp"; }
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" STUB_BUNDLE_PORT=8000 up --pr 12
expect_code 2 || ok=1
expect_err "was not built for http://localhost:8010" || ok=1
[ ! -e "$STATE/bundle-pr12.tmp" ] && [ ! -e "$STATE/bundle-pr12" ] || { ok=1; MISSING="a refused bundle is neither kept nor served"; }
: > "$D/calls.log"
pv STUB_DOCKER_INFO=1 up --pr 12
expect_code 4 || ok=1
calls | grep -q '^gh ' && { ok=1; MISSING="Docker is checked before gh is called"; }
finish "--pr refuses a bad number, another repository's PR, and explains a failed lookup or download" $ok

# 39
fixture; ok=0
make_serve
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"; RUN_OK="$(printf '4242\t%s' "$SHA_B")"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr 12 --no-seed
expect_code 0 || ok=1
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" PREVIEW_API_PORT=8011 PREVIEW_HEALTH_TIMEOUT=1 up --pr 12 --no-seed
expect_code 2 || ok=1
expect_err "the kept bundle of CI run 4242 in" || ok=1
expect_err "was not built for http://localhost:8011" || ok=1
finish "--pr checks a kept bundle against the API port too" $ok

# 40
fixture; ok=0
make_serve
pv PREVIEW_DRY_RUN=1 up
expect_code 0 || ok=1
expect_out "PORT=3010 HOST=127.0.0.1 BROWSER=none npm start" || ok=1
pv up --no-seed
expect_code 0 || ok=1
wait_call 'nohup env '
calls | grep 'npm start' | grep -qF 'HOST=127.0.0.1' || { ok=1; MISSING="the real dev server launch line binds HOST=127.0.0.1 (calls: $(calls | grep nohup))"; }
finish "the dev server binds 127.0.0.1" $ok

# 41
fixture; ok=0
make_serve
PR_OK="$(printf 'feature-x\t%s\tfalse' "$SHA_B")"; RUN_OK="$(printf '4242\t%s' "$SHA_B")"
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" STUB_BUNDLE_SYMLINK=1 up --pr 12 --no-seed
expect_code 3 || ok=1
expect_err "link or special file" || ok=1
[ ! -e "$STATE/bundle-pr12.tmp" ] && [ ! -e "$STATE/bundle-pr12" ] || { ok=1; MISSING="a bundle with a link is neither kept nor served"; }
calls | grep -q 'nohup' && { ok=1; MISSING="nothing is served for a bundle with a link"; }
fixture
make_serve
pv STUB_GH_PR="$PR_OK" STUB_GH_RUNS="$RUN_OK" up --pr 12 --no-seed
expect_code 0 || ok=1
[ "$(file_mode "$STATE")" = "700" ] || { ok=1; MISSING="$STATE is private (mode 700; got $(file_mode "$STATE"))"; }
finish "--pr refuses a downloaded bundle with a link and keeps its state private" $ok

# 42
fixture; ok=0
mkdir -p "$STATE"; echo ci > "$STATE/env"; rm "$R/ops/ci/compose.ci.yml"
for c in down status "logs web"; do
  pv PREVIEW_DRY_RUN=1 $c
  expect_code 0 || ok=1
  expect_err "ops/ci/compose.ci.yml is missing" || ok=1
done
pv PREVIEW_DRY_RUN=1 down
expect_out "+ docker compose -p shoonya-preview -f ops/preview/compose.preview.yml down --remove-orphans" || ok=1
pv PREVIEW_DRY_RUN=1 seed
expect_code 2 || ok=1
finish "down, status and logs still work when the CI override is gone" $ok

# 43
fixture; ok=0
# shellcheck disable=SC2016  # a literal $( in a name on purpose
for name in "shoonya-preview -f /tmp/evil.yml" "shoonya-preview;x" 'shoonya-preview$(x)'; do
  pv PREVIEW_DRY_RUN=1 PREVIEW_PROJECT="$name" up --no-frontend
  expect_code 2 || ok=1
  expect_err "PREVIEW_PROJECT must start with shoonya-preview" || ok=1
done
pv PREVIEW_DRY_RUN=1 PREVIEW_PROJECT=shoonya-preview_2-b up --no-frontend
expect_code 0 || ok=1
finish "a project name is one word" $ok

echo "PASS $PASSED/$TOTAL"
[ "$PASSED" -eq "$TOTAL" ] || exit 1
exit 0
