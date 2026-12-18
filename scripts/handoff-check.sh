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
ok() { echo "OK $*"; }
warn() { echo "WARN $*"; }
fail() { echo "FAIL $*"; FAILS=$((FAILS + 1)); }
finish() {
  if [ "$FAILS" -eq 0 ]; then
    echo "handoff-check: READY"
    exit 0
  fi
  echo "handoff-check: NOT READY ($FAILS failures)"
  exit 1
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
if git fetch origin master --quiet > /dev/null 2>&1; then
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

# 7. tests and their counts
if [ "$QUICK" -eq 0 ] && [ -d node_modules ]; then
  mkdir -p reports
  if npm run test:ci -- --json --outputFile=reports/jest.json > reports/handoff-jest.log 2>&1; then
    PW_FLAGS="$(node scripts/ci/pw-projects.js flags)"
    PW_CSV="$(node scripts/ci/pw-projects.js csv)"
    # shellcheck disable=SC2086
    if npx playwright test --list --reporter=json $PW_FLAGS > reports/pw-list.json 2> reports/handoff-pw.log; then
      COUNTS="$(node scripts/ci/check-test-counts.js --baseline docs/handoff/test-baseline.json --projects "$PW_CSV" --jest reports/jest.json --playwright reports/pw-list.json 2>&1)"
      if [ $? -eq 0 ]; then
        ok "test counts: $(printf '%s\n' "$COUNTS" | tail -1)"
      else
        fail "test counts: $(printf '%s\n' "$COUNTS" | tail -1)"
      fi
    else
      fail "test counts: Playwright could not list its tests (see reports/handoff-pw.log)"
    fi
  else
    fail "Jest has failing tests (see reports/handoff-jest.log)"
  fi
fi

# 8. Docker (the preview and the real-backend tests need it); `docker info` can hang, so it gets 5 seconds
if command -v docker > /dev/null 2>&1; then
  docker info > /dev/null 2>&1 &
  DPID=$!
  WAITED=0
  while kill -0 "$DPID" 2> /dev/null && [ "$WAITED" -lt 10 ]; do
    sleep 0.5
    WAITED=$((WAITED + 1))
  done
  if kill -0 "$DPID" 2> /dev/null; then
    kill "$DPID" 2> /dev/null
    wait "$DPID" 2> /dev/null
    DOCKER_OK=1
  else
    wait "$DPID"
    DOCKER_OK=$?
  fi
else
  DOCKER_OK=1
fi
if [ "$DOCKER_OK" -eq 0 ]; then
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

# 10. the NEXT: pointer
NEXT_LINE="$(grep -m1 '^NEXT:' docs/handoff/PHASE3-STATUS.md 2> /dev/null || true)"
if [ -n "$NEXT_LINE" ]; then
  ok "$NEXT_LINE"
else
  fail "no NEXT: line in docs/handoff/PHASE3-STATUS.md"
fi

# 11. the newest session note is the one added last in git (file names do not sort by time)
NOTE="$(git log --diff-filter=A --format= --name-only -- 'docs/handoff/sessions/20*.md' 2> /dev/null | head -1)"
if [ -n "$NOTE" ]; then
  ok "newest session note: $NOTE"
else
  warn "no session note yet"
fi

finish
