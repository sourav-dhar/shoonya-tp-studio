#!/usr/bin/env bash
# Is this checkout ready for a Phase 3 session? Prints OK / WARN / FAIL lines and ends with
# "handoff-check: READY" (exit 0) or "handoff-check: NOT READY (<n> failures)" (exit 1).
#   scripts/handoff-check.sh [--quick]     --quick skips the test run (Jest, Playwright list, test counts)
# Bash 3.2 compatible (macOS): no associative arrays, mapfile, readlink -f or timeout.
set -u

QUICK=0
case "${1:-}" in
  "") ;;
  --quick) QUICK=1 ;;
  *) echo "usage: scripts/handoff-check.sh [--quick]" >&2; exit 2 ;;
esac

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 2

FAILS=0
WARNS=0
ok() { echo "OK $*"; }
warn() { echo "WARN $*"; WARNS=$((WARNS + 1)); }
fail() { echo "FAIL $*"; FAILS=$((FAILS + 1)); }
# The last line must not read as an all-clear when tests were skipped or a warning was printed.
finish() {
  if [ "$FAILS" -ne 0 ]; then
    echo "handoff-check: NOT READY ($FAILS failures)"
    exit 1
  fi
  if [ "$QUICK" -eq 1 ]; then
    echo "handoff-check: READY (quick: tests not run)"
  elif [ "$WARNS" -gt 0 ]; then
    echo "handoff-check: READY ($WARNS warnings)"
  else
    echo "handoff-check: READY"
  fi
  exit 0
}

# with_timeout <seconds> <command...>: runs a command quietly, kills it after the time (exit 124). bash 3.2 has no
# `timeout`, and a fetch or `docker info` can hang.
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

# 1. inside a git checkout
if ! git rev-parse --is-inside-work-tree > /dev/null 2>&1; then
  fail "not a git checkout"
  finish
fi

# 2. clean tree (ignored files are not listed)
DIRTY="$(git status --porcelain | sed 's/^...//' | tr '\n' ' ' | sed 's/ *$//')"
if [ -z "$DIRTY" ]; then
  ok "working tree clean"
else
  fail "working tree has uncommitted changes: $DIRTY"
fi

# 3. branch
BRANCH="$(git symbolic-ref --short -q HEAD || true)"
case "$BRANCH" in
  master | phase3/* | docs/*) ok "on branch $BRANCH" ;;
  "") warn "detached HEAD" ;;
  *) warn "on branch $BRANCH (expected master, phase3/* or docs/*)" ;;
esac

# 4. behind origin/master
if GIT_TERMINAL_PROMPT=0 with_timeout 15 git fetch origin master --quiet; then
  BEHIND="$(git rev-list --count HEAD..origin/master 2> /dev/null || echo 0)"
  if [ "$BRANCH" = "master" ]; then
    if [ "$BEHIND" -eq 0 ]; then
      ok "master is up to date with origin/master"
    else
      fail "master is behind origin/master by $BEHIND commit(s): git pull --ff-only origin master"
    fi
  else
    NAME="${BRANCH:-HEAD}"
    if [ "$BEHIND" -eq 0 ]; then
      ok "$NAME contains origin/master"
    else
      warn "$NAME is $BEHIND commit(s) behind origin/master: git rebase origin/master"
    fi
  fi
else
  warn "cannot fetch origin (offline?): behind check skipped"
fi

if [ "$(git rev-parse --is-shallow-repository 2> /dev/null)" = "true" ]; then
  warn "shallow clone: merged pull requests may not be seen (git fetch --unshallow)"
fi

# 5. Node
if command -v node > /dev/null 2>&1; then
  NODE_V="$(node -p 'process.versions.node')"
  NODE_MAJOR="${NODE_V%%.*}"
  if [ "$NODE_MAJOR" -lt 22 ]; then
    fail "Node $NODE_V is older than 22"
  elif [ "$NODE_MAJOR" -gt 22 ]; then
    warn "Node $NODE_V: CI uses Node 22 (local bundle sizes are advisory)"
  else
    ok "Node $NODE_V"
  fi
else
  fail "node not found"
fi

# 6. dependencies
if [ -d node_modules ]; then
  ok "node_modules present"
else
  fail "node_modules missing: npm ci --legacy-peer-deps"
fi

# 7. tests and their counts (the counts file must equal the measurement, like CI's --exact check)
if [ "$QUICK" -eq 1 ]; then
  warn "tests and counts skipped (--quick)"
elif [ -d node_modules ]; then
  mkdir -p reports
  if npm run test:ci -- --json --outputFile=reports/jest.json > reports/handoff-jest.log 2>&1; then
    PW_FLAGS="$(node scripts/ci/pw-projects.js flags)"
    PW_CSV="$(node scripts/ci/pw-projects.js csv)"
    # shellcheck disable=SC2086
    if npx playwright test --list --reporter=json $PW_FLAGS > reports/pw-list.json 2> reports/handoff-pw.log; then
      COUNTS="$(node scripts/ci/check-test-counts.js --baseline docs/handoff/test-baseline.json --projects "$PW_CSV" --jest reports/jest.json --playwright reports/pw-list.json --exact docs/handoff/test-baseline.json 2>&1)"
      if [ $? -eq 0 ]; then
        ok "test counts equal the baseline file ($(printf '%s\n' "$COUNTS" | tail -1 | sed 's/^[^(]*(//; s/)$//'))"
      else
        fail "test counts: $(printf '%s\n' "$COUNTS" | sed '$d' | tr '\n' ';' | sed 's/;$//') ($(printf '%s\n' "$COUNTS" | tail -1))"
      fi
    else
      fail "test counts: Playwright could not list its tests (see reports/handoff-pw.log)"
    fi
  else
    fail "Jest has failing tests (see reports/handoff-jest.log)"
  fi
fi

# 8. Docker (the preview and the real-backend tests need it); `docker info` can hang, so it gets 5 seconds
if command -v docker > /dev/null 2>&1 && with_timeout 5 docker info; then
  ok "Docker is running"
else
  warn "Docker is not running: preview and real-backend tests need it (open -a Docker)"
fi

# 9. the private handoff file: only its existence is checked, it is never read
PRIVATE="${SHOONYA_PRIVATE_HANDOFF:-$ROOT/../PRIVATE-HANDOFF.md}"
if [ -e "$PRIVATE" ]; then
  ok "private handoff file found (not read)"
else
  warn "private handoff file not found (needed only for the server, secrets or accounts; set SHOONYA_PRIVATE_HANDOFF)"
fi

# 10. decision, issue and status files (docs/handoff/decisions, issues, status) are valid; then the full tables are written to
# docs/handoff/generated/ (git-ignored, never committed): read them with grep '^| P-' docs/handoff/generated/DECISIONS.md
if command -v node > /dev/null 2>&1 && [ -f scripts/handoff/index.js ]; then
  # with origin/master known, a change to a frozen table fails here, as it does in CI
  AGAINST=""
  if git rev-parse --verify --quiet refs/remotes/origin/master > /dev/null 2>&1; then AGAINST="--against origin/master"; fi
  # shellcheck disable=SC2086
  ENTRIES="$(node scripts/handoff/index.js --check $AGAINST 2>&1)"
  ENTRIES_RC=$?
  if [ "$ENTRIES_RC" -eq 0 ]; then
    if node scripts/handoff/index.js --out docs/handoff/generated > /dev/null 2>&1; then
      ok "handoff index written to docs/handoff/generated/"
    else
      fail "handoff index could not be written (npm run handoff:index shows why)"
    fi
  else
    ENTRIES_N="$(printf '%s\n' "$ENTRIES" | tail -1 | sed -n 's/.*(\([0-9][0-9]*\))$/\1/p')"
    ENTRIES_MORE=""
    if [ -n "$ENTRIES_N" ] && [ "$ENTRIES_N" -gt 1 ]; then ENTRIES_MORE=" (+$((ENTRIES_N - 1)) more)"; fi
    # an old docs/handoff/generated/ must not be read as current: --out removes it and writes INVALID.txt
    node scripts/handoff/index.js --out docs/handoff/generated > /dev/null 2>&1
    fail "handoff entries: $(printf '%s\n' "$ENTRIES" | head -1)$ENTRIES_MORE"
  fi
else
  warn "scripts/handoff/index.js missing or no node: decision, issue and status files not checked (branch older than 3.0-10a?)"
fi

# 11. the NEXT: line, computed from the task status files (docs/handoff/status) and the merge commits on origin/master
NEXT_LINE=""
if [ -f scripts/handoff/index.js ] && command -v node > /dev/null 2>&1; then
  NEXT_LINE="$(node scripts/handoff/index.js --next 2> /dev/null || true)"
fi
if [ -n "$NEXT_LINE" ]; then
  ok "$NEXT_LINE"
else
  fail "no NEXT: line (npm run handoff:check says why)"
fi

# The status files of master do not yet say that a pull request is open (its branch records that), so NEXT can call
# such a task ready: list the open ones.
PRS_FILE="$(mktemp)"
# shellcheck disable=SC2016
if command -v gh > /dev/null 2>&1 &&
  with_timeout 15 sh -c 'GH_PROMPT_DISABLED=1 exec gh pr list --repo sourav-dhar/shoonya-tp-studio --state open --json number,headRefName --jq ".[] | \"#\" + (.number | tostring) + \" \" + .headRefName" > "$0"' "$PRS_FILE"; then
  PRS="$(awk 'NR > 1 { printf ", " } { printf "%s", $0 }' "$PRS_FILE")"
  if [ -n "$PRS" ]; then
    ok "open pull requests (their tasks are taken, even where NEXT says ready): $PRS"
  else
    ok "no open pull requests"
  fi
else
  warn "cannot list the open pull requests: before starting a task NEXT calls ready, check that none is open for it (gh pr list --repo sourav-dhar/shoonya-tp-studio)"
fi
rm -f "$PRS_FILE"

# 12. the newest session note is the one added last in git (file names do not sort by time)
NOTE="$(git log --diff-filter=A --format= --name-only -- 'docs/handoff/sessions/20*.md' 2> /dev/null | head -1)"
if [ -n "$NOTE" ]; then
  ok "newest session note: $NOTE"
else
  warn "no session note yet"
fi

finish
