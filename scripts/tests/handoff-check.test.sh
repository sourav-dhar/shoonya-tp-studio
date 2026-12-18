#!/usr/bin/env bash
# Tests of scripts/handoff-check.sh in throwaway repositories (bash 3.2 compatible).
#   npm run test:handoff
set -u

SRC_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export SHOONYA_PRIVATE_HANDOFF=/nonexistent
export GIT_CONFIG_NOSYSTEM=1

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

G() { git -c user.name=handoff-test -c user.email=handoff-test@example.invalid -c commit.gpgsign=false "$@"; }

TOTAL=6
PASSED=0
OUT=""
CODE=0
N=0

# New fixture: a bare origin and a clone on master holding the script, a status file and a session template.
fixture() {
  N=$((N + 1))
  D="$WORK/case$N"
  mkdir -p "$D"
  git init -q --bare "$D/origin.git"
  git -C "$D/origin.git" symbolic-ref HEAD refs/heads/master
  git init -q "$D/repo"
  R="$D/repo"
  (
    cd "$R" || exit 1
    git symbolic-ref HEAD refs/heads/master
    mkdir -p scripts docs/handoff/sessions
    cp "$SRC_ROOT/scripts/handoff-check.sh" scripts/handoff-check.sh
    printf 'NEXT: do task x\n' > docs/handoff/PHASE3-STATUS.md
    printf 'template\n' > docs/handoff/sessions/TEMPLATE.md
    printf 'node_modules\n' > .gitignore
    git add -A
    G commit -q -m "initial"
    git remote add origin "$D/origin.git"
    git push -q -u origin master 2> /dev/null
    mkdir -p node_modules
  )
}

check() {
  OUT="$(cd "$R" && bash scripts/handoff-check.sh --quick 2>&1)"
  CODE=$?
}

expect_line() { # <line>
  printf '%s\n' "$OUT" | grep -qxF -- "$1" || { MISSING="$1"; return 1; }
}

finish() { # <case name> <ok:0|1>
  if [ "$2" -eq 0 ]; then
    echo "PASS $1"
    PASSED=$((PASSED + 1))
  else
    echo "FAIL $1: expected ${MISSING:-exit code}"
    printf '%s\n' "$OUT" | sed 's/^/    | /'
  fi
}

MISSING=""

# 1
fixture; check
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
expect_line "OK on branch master" || ok=1
expect_line "OK NEXT: do task x" || ok=1
[ "$(printf '%s\n' "$OUT" | tail -1)" = "handoff-check: READY" ] || { ok=1; MISSING="last line handoff-check: READY"; }
finish "clean master is READY" $ok

# 2
fixture; touch "$R/dirty.txt"; check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
expect_line "FAIL working tree has uncommitted changes: dirty.txt" || ok=1
[ "$(printf '%s\n' "$OUT" | tail -1)" = "handoff-check: NOT READY (1 failures)" ] || { ok=1; MISSING="last line handoff-check: NOT READY (1 failures)"; }
finish "a dirty tree is NOT READY" $ok

# 3
fixture; (cd "$R" && git checkout -q -b phase3/x); check
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
expect_line "OK on branch phase3/x" || ok=1
finish "a phase3 branch is accepted" $ok

# 4
fixture
git clone -q -b master "$D/origin.git" "$D/other" 2> /dev/null
(cd "$D/other" && printf 'more\n' > more.txt && git add more.txt && G commit -q -m "ahead" && git push -q origin HEAD:master 2> /dev/null)
check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
expect_line "FAIL master is behind origin/master by 1 commit(s): git pull --ff-only origin master" || ok=1
finish "master behind origin fails" $ok

# 5
fixture
(
  cd "$R" || exit 1
  printf 'z\n' > docs/handoff/sessions/2026-12-18-zeta.md
  git add docs/handoff/sessions/2026-12-18-zeta.md && G commit -q -m "zeta"
  printf 'a\n' > docs/handoff/sessions/2026-12-18-alpha.md
  git add docs/handoff/sessions/2026-12-18-alpha.md && G commit -q -m "alpha"
  git push -q origin master 2> /dev/null
)
check
ok=0
expect_line "OK newest session note: docs/handoff/sessions/2026-12-18-alpha.md" || ok=1
finish "the newest session note is the one added last" $ok

# 6
fixture; rm -rf "$R/node_modules"; check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
expect_line "FAIL node_modules missing: npm ci --legacy-peer-deps" || ok=1
finish "missing node_modules fails" $ok

if [ "$PASSED" -eq "$TOTAL" ]; then
  echo "PASS $PASSED/$TOTAL"
  exit 0
fi
echo "FAIL $PASSED/$TOTAL"
exit 1
