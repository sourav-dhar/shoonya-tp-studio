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

TOTAL=18
PASSED=0
OUT=""
CODE=0
N=0

# New fixture: a bare origin and a clone on master holding the script, one task status file and a session template.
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
    mkdir -p scripts/ci
    for f in lib.js pw-projects.js check-test-counts.js test-counts.js; do cp "$SRC_ROOT/scripts/ci/$f" scripts/ci/$f; done
    mkdir -p scripts/handoff
    for f in entries.js status.js index.js; do cp "$SRC_ROOT/scripts/handoff/$f" scripts/handoff/$f; done
    printf '## Owner decisions\n\n| ID | Question | Default | Asked at | Status |\n|---|---|---|---|---|\n| D1 | q | d | 3a | pending |\n\n## Design decisions\n\n| Date | Decision | Why | Consequences |\n|---|---|---|---|\n| 2026-12-18 | a | b | c |\n\n## Planner decisions\n\n| ID | Date | Decision | Why | Consequences |\n|---|---|---|---|---|\n| P-1 | 2026-12-18 | a | b | c |\n' > docs/handoff/DECISIONS.md
    printf '## Issues\n\n| ID | Issue | Where | Handled by | Status |\n|---|---|---|---|---|\n| K-1 | i | w | 3a | open |\n' > docs/handoff/KNOWN-ISSUES.md
    printf '{"config":{"pwProjects":"desktop,mobile"}}\n' > package.json
    printf '{"jest":530,"playwright":{"desktop":1,"mobile":1},"skipped":{"jest":0}}\n' > docs/handoff/test-baseline.json
    printf '# Phase 3 status\n\nGenerated: npm run handoff:index.\n' > docs/handoff/PHASE3-STATUS.md
    mkdir -p docs/handoff/status
    printf '<!-- generated-header -->\nHeader.\n<!-- /generated-header -->\n' > docs/handoff/status/README.md
    printf -- '---\ntask: x\ntitle: t\nstage: 3a\norder: 10\ndepends: []\nstate: todo\n---\n' > docs/handoff/status/x.md
    printf '## Owner decisions\n\n| ID | Default | Asked at | State |\n|---|---|---|---|\n| D1 | d | 3a | pending |\n' > docs/handoff/OWNER-SUMMARY.md
    printf 'template\n' > docs/handoff/sessions/TEMPLATE.md
    printf 'node_modules\nreports\ndocs/handoff/generated/\n' > .gitignore
    git add -A
    G commit -q -m "initial"
    git remote add origin "$D/origin.git"
    git push -q -u origin master 2> /dev/null
    mkdir -p node_modules
  )
}

# gh is stubbed for every run: the script lists the open pull requests, and a test must not reach the network.
GHSTUB="$WORK/gh-stub"
mkdir -p "$GHSTUB"
cat > "$GHSTUB/gh" <<'STUB'
#!/usr/bin/env bash
[ -z "${STUB_GH_FAIL:-}" ] || { echo "gh: not logged in" >&2; exit 4; }
case " $* " in
  *" pr list --repo sourav-dhar/shoonya-tp-studio --state open "*) printf '#46 phase3/3.0-4b2-role-mocks\n#12 voice/spike\n' ;;
  *) echo "gh stub: unexpected arguments: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$GHSTUB/gh"

check() {
  OUT="$(cd "$R" && PATH="$GHSTUB:$PATH" bash scripts/handoff-check.sh --quick 2>&1)"
  CODE=$?
}

# A full run (no --quick) with stubs for `npm run test:ci` (writes a Jest JSON with $STUB_JEST tests) and
# `npx playwright test --list` (one test in each of desktop and mobile).
STUBS="$WORK/stubs"
mkdir -p "$STUBS"
cat > "$STUBS/npm" <<'STUB'
#!/usr/bin/env bash
for a in "$@"; do
  case "$a" in
    --outputFile=*) out="${a#--outputFile=}" ;;
  esac
done
printf '{"numTotalTests":%s,"numPendingTests":0,"numTodoTests":0}\n' "$STUB_JEST" > "$out"
STUB
cat > "$STUBS/npx" <<'STUB'
#!/usr/bin/env bash
printf '{"suites":[{"specs":[{"tests":[{"projectName":"desktop"},{"projectName":"mobile"}]}]}]}\n'
STUB
chmod +x "$STUBS/npm" "$STUBS/npx"

check_full() { # <measured Jest tests>
  OUT="$(cd "$R" && PATH="$STUBS:$GHSTUB:$PATH" STUB_JEST="$1" bash scripts/handoff-check.sh 2>&1)"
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
expect_line "OK NEXT: ready: x | in review: - | in progress: - | blocked: -" || ok=1
[ "$(printf '%s\n' "$OUT" | tail -1)" = "handoff-check: READY (quick: tests not run)" ] || { ok=1; MISSING="last line handoff-check: READY (quick: tests not run)"; }
expect_line "WARN tests and counts skipped (--quick)" || ok=1
finish "clean master is READY (quick)" $ok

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

# 7
fixture; check_full 530
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^OK test counts equal the baseline file (jest 530' || { ok=1; MISSING="OK test counts equal the baseline file (jest 530 ...)"; }
printf '%s\n' "$OUT" | grep -qE '^OK test counts: ' && { ok=1; MISSING="no doubled 'test counts:' prefix"; }
printf '%s\n' "$OUT" | tail -1 | grep -qE '^handoff-check: READY \([1-9][0-9]* warnings\)$' || { ok=1; MISSING="last line handoff-check: READY (<n> warnings)"; }
finish "a full run with warnings ends READY (n warnings)" $ok

# 8
fixture; check_full 540
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^FAIL test counts: .*committed 530, measured 540' || { ok=1; MISSING="FAIL test counts: ... committed 530, measured 540"; }
finish "a counts file that differs from the measurement fails" $ok

# 9
fixture; check_full 520
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^FAIL test counts: ' || { ok=1; MISSING="FAIL test counts: (a fall in the total)"; }
finish "a falling Jest total fails" $ok

# 10
fixture; check
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
expect_line "OK handoff index written to docs/handoff/generated/" || ok=1
[ -f "$R/docs/handoff/generated/DECISIONS.md" ] || { ok=1; MISSING="docs/handoff/generated/DECISIONS.md written"; }
grep -qxF '| x | t | | | todo | | | | | |' "$R/docs/handoff/generated/PHASE3-STATUS.md" || { ok=1; MISSING="the row of task x in generated/PHASE3-STATUS.md"; }
finish "the handoff index is written" $ok

# 11
fixture
mkdir -p "$R/docs/handoff/decisions"
printf -- '---\nid: P-x-2\nkind: planner\ntitle: t\ndate: 2026-12-20\ntask: x\nstatus: decided\n---\n## Decision\na\n## Why\nb\n## Consequences\nc\n' > "$R/docs/handoff/decisions/P-x-1.md"
check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^FAIL handoff entries: ' || { ok=1; MISSING="FAIL handoff entries: <finding>"; }
finish "an invalid entry fails" $ok

# 12
fixture; check
mkdir -p "$R/docs/handoff/decisions"
printf -- '---\nid: P-x-2\nkind: planner\ntitle: t\ndate: 2026-12-20\ntask: x\nstatus: decided\n---\n## Decision\na\n## Why\nb\n## Consequences\nc\n' > "$R/docs/handoff/decisions/P-x-1.md"
check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
[ ! -f "$R/docs/handoff/generated/DECISIONS.md" ] || { ok=1; MISSING="the old generated DECISIONS.md is removed"; }
[ -f "$R/docs/handoff/generated/INVALID.txt" ] || { ok=1; MISSING="generated/INVALID.txt written"; }
finish "an invalid entry removes the old generated tables" $ok

# 13
fixture
(
  cd "$R" || exit 1
  git checkout -q -b phase3/x
  printf 'edited\n' >> docs/handoff/DECISIONS.md
  git add docs/handoff/DECISIONS.md && G commit -q -m "edit a frozen table"
)
check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^FAIL handoff entries: .*DECISIONS.md is frozen' || { ok=1; MISSING="FAIL handoff entries: DECISIONS.md is frozen"; }
finish "a frozen table edited on the branch fails locally" $ok

# 14
fixture
printf -- '---\ntask: x\ntitle: t\nstage: 3a\norder: 10\ndepends: [y]\nstate: todo\n---\n' > "$R/docs/handoff/status/x.md"
check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
printf '%s\n' "$OUT" | grep -q '^FAIL handoff entries: status/x.md: depends on y' || { ok=1; MISSING="FAIL handoff entries: status/x.md: depends on y"; }
expect_line "FAIL no NEXT: line (npm run handoff:check says why)" || ok=1
finish "an invalid status file fails and gives no NEXT line" $ok

# 15
fixture; rm "$R/docs/handoff/status/x.md"; (cd "$R" && git add -A && G commit -q -m "no status files" && git push -q origin master 2> /dev/null); check
ok=0
[ "$CODE" -eq 1 ] || { ok=1; MISSING="exit 1 (got $CODE)"; }
expect_line "FAIL no NEXT: line (npm run handoff:check says why)" || ok=1
finish "a checkout without status files has no NEXT line and fails" $ok

# 16
fixture; check
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
expect_line "OK open pull requests (their tasks are taken, even where NEXT says ready): #46 phase3/3.0-4b2-role-mocks, #12 voice/spike" || ok=1
finish "the open pull requests are listed after NEXT" $ok

# 17
fixture; STUB_GH_FAIL=1; export STUB_GH_FAIL; check; unset STUB_GH_FAIL
ok=0
[ "$CODE" -eq 0 ] || { ok=1; MISSING="exit 0 (got $CODE)"; }
expect_line "WARN cannot list the open pull requests: before starting a task NEXT calls ready, check that none is open for it (gh pr list --repo sourav-dhar/shoonya-tp-studio)" || ok=1
finish "without gh the session is told to check for open pull requests" $ok

# 18
fixture
git clone -q --depth 1 -b master "file://$D/origin.git" "$D/shallow" 2> /dev/null
R="$D/shallow"; mkdir -p "$R/node_modules"; check
ok=0
expect_line "WARN shallow clone: merged pull requests may not be seen (git fetch --unshallow)" || ok=1
finish "a shallow clone is reported" $ok

if [ "$PASSED" -eq "$TOTAL" ]; then
  echo "PASS $PASSED/$TOTAL"
  exit 0
fi
echo "FAIL $PASSED/$TOTAL"
exit 1
