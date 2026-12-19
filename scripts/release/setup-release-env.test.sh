#!/usr/bin/env bash
# Tests of scripts/release/setup-release-env.sh against a fake `gh` (scripts/release/fixtures/fake-gh-setup.sh): no
# network, no real GitHub, throwaway keys only (the script generates them in the test's own temporary directory).
#   npm run test:release            (runs this file after release.test.sh)
# The last line is "PASS <passed>/<total>"; exit 1 when any case failed. Needs bash, jq, ssh-keygen.
# shellcheck disable=SC2030,SC2031  # env changes live in subshells on purpose
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
REPO_NAME="example/example"
NS="shoonya-frontend-release"
API_VALUE="https://api.example.invalid"
MAIL_VALUE="team@example.invalid"
BASE_TMP="$(mktemp -d)"
trap 'rm -rf "$BASE_TMP"' EXIT

PASSED=0
TOTAL=0
FAILED_NAMES=""
RC=0
OUT=""

chk() {
  local label="$1"
  shift
  if ! "$@" >/dev/null 2>&1; then
    echo "    not ok: $label (rc=$RC out=${OUT:0:300})"
    : > "$T/FAILED"
  fi
}

# repo_copy: a checkout-like tree in $T/repo (the script, its payload file, the placeholder allowed_signers) with an
# origin remote that names the test repository, the fake gh first on PATH and an empty fake GitHub in $T/gh.
repo_copy() {
  mkdir -p "$T/repo/scripts/release" "$T/repo/ops/github" "$T/repo/ops/release" "$T/fakebin" "$T/gh" "$T/tmp" "$T/home"
  cp "$ROOT/scripts/release/setup-release-env.sh" "$T/repo/scripts/release/" 2>/dev/null
  cp "$ROOT/ops/github/release-environment.json" "$T/repo/ops/github/"
  # the placeholder as 3.0-7a committed it (the committed file may already hold the real line later on)
  echo "# public key line added by scripts/release/setup-release-env.sh (3.0-7b)" > "$T/repo/ops/release/allowed_signers"
  cp "$HERE/fixtures/fake-gh-setup.sh" "$T/fakebin/gh"
  chmod +x "$T/fakebin/gh"
  git -C "$T/repo" init -q
  git -C "$T/repo" remote add origin "https://github.com/$REPO_NAME.git"
}

GOOD_INPUT="$(printf 'yes\n%s\n%s\n' "$API_VALUE" "$MAIL_VALUE")"

# setup <input> [args...]: runs the script with <input> on its standard input. Sets RC and OUT (stdout and stderr).
setup() {
  local input="$1"
  shift
  OUT="$(printf '%s\n' "$input" | env PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" \
    SETUP_RELEASE_ENV_TEST=1 SETUP_RELEASE_ENV_TEST_REPO="$REPO_NAME" bash "$T/repo/scripts/release/setup-release-env.sh" "$@" 2>&1)"
  RC=$?
}

gh_log() { cat "$T/gh/gh.log" 2>/dev/null; }
signers_lines() { grep -v '^[[:space:]]*#' "$T/repo/ops/release/allowed_signers" | grep -v '^[[:space:]]*$'; }
no_writes() { ! gh_log | grep -qE ' -X (PUT|POST)|secret set'; }
tmp_empty() { [ -z "$(ls -A "$T/tmp")" ]; }

case_creates_everything() {
  repo_copy
  FAKE_GH_SAVE_STDIN=1 setup "$GOOD_INPUT"
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "the environment was created with the committed payload (admins cannot bypass, custom branch policy)" \
    jq -e '.can_admins_bypass == false and .deployment_branch_policy.custom_branch_policies == true and .deployment_branch_policy.protected_branches == false and (.reviewers | length) == 0' "$T/gh/put-body.json"
  chk "the posted policy is name=master, type=branch (as sent, not just that something was posted)" bash -c 'grep -qx "master branch" "$1"' _ "$T/gh/policies"
  chk "the branch policy is master only" [ "$(cat "$T/gh/policies")" = "master branch" ]
  chk "the signing key is in the environment" grep -qx RELEASE_SIGNING_KEY "$T/gh/secrets-env"
  chk "the two build values are repository secrets" bash -c 'grep -qx REACT_APP_BASE_URL "$1" && grep -qx REACT_APP_JOIN_EMAIL "$1"' _ "$T/gh/secrets-repo"
  chk "the signing key is not a repository secret" bash -c '! grep -qx RELEASE_SIGNING_KEY "$1"' _ "$T/gh/secrets-repo"
  # order of the calls: environment, policy, key, build values
  local put pol key base
  put="$(gh_log | grep -n -- '-X PUT' | head -1 | cut -d: -f1)"
  pol="$(gh_log | grep -n -- '-X POST' | head -1 | cut -d: -f1)"
  key="$(gh_log | grep -n 'secret set RELEASE_SIGNING_KEY --env release' | head -1 | cut -d: -f1)"
  base="$(gh_log | grep -n 'secret set REACT_APP_BASE_URL' | head -1 | cut -d: -f1)"
  chk "order: environment, then policy, then key, then build values" [ -n "$put" ] && [ -n "$pol" ] && [ -n "$key" ] && [ -n "$base" ] && [ "$put" -lt "$pol" ] && [ "$pol" -lt "$key" ] && [ "$key" -lt "$base" ]
  chk "the key was piped in (stdin is a private key file), the values as typed without a newline" bash -c \
    'head -1 "$1/stdin/RELEASE_SIGNING_KEY" | grep -q "BEGIN OPENSSH PRIVATE KEY" && [ "$(cat "$1/stdin/REACT_APP_BASE_URL")" = "$2" ] && [ "$(cat "$1/stdin/REACT_APP_JOIN_EMAIL")" = "$3" ] && [ "$(wc -c < "$1/stdin/REACT_APP_BASE_URL" | tr -d " ")" = "${#2}" ]' _ "$T/gh" "$API_VALUE" "$MAIL_VALUE"
  chk "the key is passed on stdin, never as an argument" bash -c '! grep -q "BEGIN" "$1"' _ "$T/gh/gh.log"
  chk "the closing lines" bash -c 'grep -qx "release environment: OK (branch policy: master)" <<<"$1" && grep -qx "signing key: stored in the release environment; private copy deleted" <<<"$1" && grep -qE "^public key fingerprint: SHA256:[A-Za-z0-9+/]{43}$" <<<"$1" && grep -qx "build values: set" <<<"$1" && [ "$(tail -1 <<<"$1")" = "setup-release-env: DONE" ]' _ "$OUT"
  chk "the temporary directory is gone" tmp_empty
}

case_nothing_without_yes() {
  local answer
  for answer in "no" "" "y" "YES" "yes please"; do
    rm -rf "$T/gh" "$T/repo"
    repo_copy
    cp "$T/repo/ops/release/allowed_signers" "$T/signers.before"
    setup "$answer"
    chk "'$answer': exit 1" [ "$RC" -eq 1 ]
    chk "'$answer': nothing was written to GitHub" no_writes
    chk "'$answer': allowed_signers unchanged" cmp -s "$T/signers.before" "$T/repo/ops/release/allowed_signers"
    chk "'$answer': says nothing was changed" grep -q 'nothing was changed' <<<"$OUT"
    chk "'$answer': no key was generated (temporary directory empty)" tmp_empty
  done
  # what it asked for names the repository and what it will do
  chk "the confirmation names the repository" grep -qF "$REPO_NAME" <<<"$OUT"
  chk "the confirmation lists the changes" bash -c 'grep -q "release" <<<"$1" && grep -qi "signing key" <<<"$1" && grep -q "REACT_APP_BASE_URL" <<<"$1"' _ "$OUT"
}

case_key_never_leaks() {
  repo_copy
  OUT="$(printf '%s\n' "$GOOD_INPUT" | env PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" FAKE_GH_SAVE_STDIN=1 \
    SETUP_RELEASE_ENV_TEST=1 SETUP_RELEASE_ENV_TEST_REPO="$REPO_NAME" bash -x "$T/repo/scripts/release/setup-release-env.sh" 2>&1)"
  RC=$?
  chk "exit 0 under bash -x" [ "$RC" -eq 0 ]
  local keyfile last body pubbody
  keyfile="$T/gh/stdin/RELEASE_SIGNING_KEY"
  last="$(grep -v -- '-----' "$keyfile" | tail -1)"
  body="$(grep -v -- '-----' "$keyfile" | tr -d '\n')"
  pubbody="$(signers_lines | cut -d' ' -f4)"
  chk "the key's last base64 line is a real, long line" [ "${#last}" -ge 60 ]
  rm -f "$keyfile"
  chk "the key's last base64 line is not in the output (also with bash -x)" bash -c '! grep -qF -- "$1" <<<"$2"' _ "$last" "$OUT"
  chk "the key's base64 body is not in the output" bash -c '! grep -qF -- "$1" <<<"$2"' _ "${body:0:80}" "$OUT"
  chk "the key's last base64 line is in no file (repo, home, temporary directory, fake GitHub)" bash -c '! grep -rqF -- "$1" "$2" 2>/dev/null' _ "$last" "$T"
  chk "no BEGIN line in the output" bash -c '! grep -q "BEGIN" <<<"$1"' _ "$OUT"
  chk "the typed build values are not in the output" bash -c '! grep -qF -e "$2" -e "$3" <<<"$1"' _ "$OUT" "$API_VALUE" "$MAIL_VALUE"
  chk "the public key body is not printed either: only the fingerprint" bash -c '! grep -qF -- "$1" <<<"$2"' _ "$pubbody" "$OUT"
}

case_signers_line() {
  repo_copy
  FAKE_GH_SAVE_STDIN=1 setup "$GOOD_INPUT"
  chk "exactly one key line" [ "$(signers_lines | wc -l | tr -d ' ')" -eq 1 ]
  chk "the line is frontend-release, restricted to the namespace, ed25519, with a comment" grep -qE "^frontend-release namespaces=\"$NS\" ssh-ed25519 [A-Za-z0-9+/=]{68} $NS\$" <<<"$(signers_lines)"
  chk "the placeholder comment is replaced, not kept next to the key" bash -c '! grep -q "public key line added by" "$1"' _ "$T/repo/ops/release/allowed_signers"
  # the line belongs to the stored key: sign with the stored key, verify with the file; another namespace must not verify
  printf 'checksums\n' > "$T/msg"
  ssh-keygen -q -Y sign -f "$T/gh/stdin/RELEASE_SIGNING_KEY" -n "$NS" "$T/msg" </dev/null 2>/dev/null
  chk "a signature by the stored key verifies against the written line" bash -c 'ssh-keygen -Y verify -f "$1" -I frontend-release -n "$2" -s "$3" < "$4"' _ "$T/repo/ops/release/allowed_signers" "$NS" "$T/msg.sig" "$T/msg"
  chk "the same signature does not verify in another namespace (the line restricts it)" bash -c '! ssh-keygen -Y verify -f "$1" -I frontend-release -n other -s "$2" < "$3"' _ "$T/repo/ops/release/allowed_signers" "$T/msg.sig" "$T/msg"
  rm -f "$T/msg.sig"
  ssh-keygen -q -Y sign -f "$T/gh/stdin/RELEASE_SIGNING_KEY" -n other "$T/msg" </dev/null 2>/dev/null
  chk "a signature the key makes in another namespace is refused by the file" bash -c '! ssh-keygen -Y verify -f "$1" -I frontend-release -n "$2" -s "$3" < "$4"' _ "$T/repo/ops/release/allowed_signers" "$NS" "$T/msg.sig" "$T/msg"
  # the printed fingerprint is the key's
  local fp
  fp="$(ssh-keygen -lf "$T/gh/stdin/RELEASE_SIGNING_KEY" | cut -d' ' -f2)"
  chk "the printed fingerprint is the stored key's" grep -qxF "public key fingerprint: $fp" <<<"$OUT"
}

case_rerun_is_idempotent() {
  repo_copy
  setup "$GOOD_INPUT"
  cp "$T/repo/ops/release/allowed_signers" "$T/signers.after1"
  : > "$T/gh/gh.log"
  setup $'yes\n\n'
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "the key is not made again" bash -c '! grep -q "secret set RELEASE_SIGNING_KEY" "$1"' _ "$T/gh/gh.log"
  chk "allowed_signers is unchanged" cmp -s "$T/signers.after1" "$T/repo/ops/release/allowed_signers"
  chk "the build values are kept when Enter is pressed" bash -c '! grep -q "secret set REACT_APP" "$1"' _ "$T/gh/gh.log"
  chk "the branch policy is not added twice" [ "$(grep -c master "$T/gh/policies")" -eq 1 ]
  chk "it says the key is already stored and prints its fingerprint" bash -c 'grep -q "already stored" <<<"$1" && grep -qE "^public key fingerprint: SHA256:" <<<"$1"' _ "$OUT"
  chk "ends with DONE" [ "$(tail -1 <<<"$OUT")" = "setup-release-env: DONE" ]
}

case_rotate_appends() {
  repo_copy
  FAKE_GH_SAVE_STDIN=1 setup "$GOOD_INPUT"
  local first
  first="$(signers_lines)"
  cp "$T/gh/stdin/RELEASE_SIGNING_KEY" "$T/oldkey"
  FAKE_GH_SAVE_STDIN=1 setup "yes" --rotate --skip-build-values
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "two key lines: the old one first, the new one appended" [ "$(signers_lines | wc -l | tr -d ' ')" -eq 2 ]
  chk "the old line is untouched" [ "$(signers_lines | head -1)" = "$first" ]
  chk "the secret was replaced by a different key" bash -c '! cmp -s "$1" "$2"' _ "$T/oldkey" "$T/gh/stdin/RELEASE_SIGNING_KEY"
  printf 'x\n' > "$T/msg"
  ssh-keygen -q -Y sign -f "$T/gh/stdin/RELEASE_SIGNING_KEY" -n "$NS" "$T/msg" </dev/null 2>/dev/null
  chk "the new key verifies against the file" bash -c 'ssh-keygen -Y verify -f "$1" -I frontend-release -n "$2" -s "$3" < "$4"' _ "$T/repo/ops/release/allowed_signers" "$NS" "$T/msg.sig" "$T/msg"
  rm -f "$T/msg.sig"
  ssh-keygen -q -Y sign -f "$T/oldkey" -n "$NS" "$T/msg" </dev/null 2>/dev/null
  chk "the old key still verifies (valid until the server's copy is updated)" bash -c 'ssh-keygen -Y verify -f "$1" -I frontend-release -n "$2" -s "$3" < "$4"' _ "$T/repo/ops/release/allowed_signers" "$NS" "$T/msg.sig" "$T/msg"
  chk "--skip-build-values: the build values were set once, by the first run only" [ "$(grep -c 'secret set REACT_APP' "$T/gh/gh.log")" -eq 2 ]
  chk "--skip-build-values: no value was asked for" bash -c '! grep -q "Live API address" <<<"$1"' _ "$OUT"
}

case_lost_secret_is_replaced() {
  repo_copy
  FAKE_GH_SAVE_STDIN=1 setup "$GOOD_INPUT"
  local first
  first="$(signers_lines)"
  : > "$T/gh/secrets-env"
  FAKE_GH_SAVE_STDIN=1 setup "yes" --skip-build-values
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "a new key was stored" grep -qx RELEASE_SIGNING_KEY "$T/gh/secrets-env"
  chk "exactly one key line: the lost key's line is replaced" [ "$(signers_lines | wc -l | tr -d ' ')" -eq 1 ]
  chk "and it is a different one" bash -c '[ "$1" != "$2" ]' _ "$first" "$(signers_lines)"
}

case_value_validation() {
  repo_copy
  local input
  input="$(printf '%s\n' yes "http://api.example.invalid" "ftp://api.example.invalid" "https://api.example.invalid:8443" "https://api.example.invalid/path" "api.example.invalid" "$API_VALUE" "mailto:$MAIL_VALUE" "not an address" "a@b@c" "a;b@c.invalid" 'a$(x)@c.invalid' 'a`b`@c.invalid' "a'b@c.invalid" "a b@c.invalid" "$MAIL_VALUE")"
  FAKE_GH_SAVE_STDIN=1 setup "$input"
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "the accepted address is the https one with no port and no path" [ "$(cat "$T/gh/stdin/REACT_APP_BASE_URL")" = "$API_VALUE" ]
  chk "the accepted mailbox is the bare address" [ "$(cat "$T/gh/stdin/REACT_APP_JOIN_EMAIL")" = "$MAIL_VALUE" ]
  chk "five refusals for the address and eight for the mailbox (shell metacharacters among them), each said without repeating the value" [ "$(grep -c 'not accepted' <<<"$OUT")" -eq 13 ]
  chk "no refused value is echoed" bash -c '! grep -qF -e "http://api" -e "ftp://" -e ":8443" -e "/path" -e "mailto:" -e "not an address" -e "a@b@c" -e "a;b" -e "x)@" <<<"$1"' _ "$OUT"
  chk "the accepted values are not echoed either" bash -c '! grep -qF -e "$2" -e "$3" <<<"$1"' _ "$OUT" "$API_VALUE" "$MAIL_VALUE"
  # the prompts read without echo: both use read -s, and no other read takes a value
  chk "the value prompt reads with read -rs (no echo): every other read is the yes answer or walks a list" bash -c 'f="$1"; [ "$(grep -c "IFS= read -rs" "$f")" -eq 1 ] && [ -z "$(grep "IFS= read" "$f" | grep -v "^[[:space:]]*#" | grep -v "read -rs" | grep -v "read -r answer" | grep -v "while IFS= read -r")" ]' _ "$ROOT/scripts/release/setup-release-env.sh"
  # the mailbox may be left empty; an address that never becomes valid ends the run
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  FAKE_GH_SAVE_STDIN=1 setup $'yes\n'"$API_VALUE"$'\n' --rotate
  chk "an empty mailbox is allowed (the app then shows its invitation-only text)" [ "$RC" -eq 0 ]
  chk "an empty mailbox sets no secret" bash -c '! grep -q "REACT_APP_JOIN_EMAIL" "$1"' _ "$T/gh/secrets-repo"
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  setup "$(printf 'yes\nx\nx\nx\nx\nx\nx\nx\nx\nx\nx\nx\n')"
  chk "an address that never becomes valid stops the run (exit 6), nothing set for it" bash -c '[ "$1" -eq 6 ] && ! grep -q "REACT_APP_BASE_URL" "$2"' _ "$RC" "$T/gh/secrets-repo"
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  setup "yes"
  chk "input that ends early stops the run (exit 6)" [ "$RC" -eq 6 ]
}

case_check_changes_nothing() {
  repo_copy
  cp "$T/repo/ops/release/allowed_signers" "$T/signers.before"
  setup "" --check
  chk "on an empty project: INCOMPLETE, exit 7" [ "$RC" -eq 7 ]
  chk "on an empty project: nothing written" no_writes
  chk "on an empty project: says what is missing" grep -q 'INCOMPLETE' <<<"$OUT"
  chk "on an empty project: allowed_signers unchanged" cmp -s "$T/signers.before" "$T/repo/ops/release/allowed_signers"
  setup "$GOOD_INPUT"
  cp "$T/repo/ops/release/allowed_signers" "$T/signers.after"
  : > "$T/gh/gh.log"
  setup "" --check
  chk "after setup: exit 0" [ "$RC" -eq 0 ]
  chk "after setup: nothing written, no prompt" no_writes
  chk "after setup: allowed_signers unchanged" cmp -s "$T/signers.after" "$T/repo/ops/release/allowed_signers"
  chk "after setup: the same lines, then CHECK OK" bash -c 'grep -qx "release environment: OK (branch policy: master)" <<<"$1" && grep -qE "^signing key: stored in the release environment" <<<"$1" && grep -qE "^public key fingerprint: SHA256:" <<<"$1" && grep -qx "build values: set" <<<"$1" && [ "$(tail -1 <<<"$1")" = "setup-release-env: CHECK OK" ]' _ "$OUT"
  chk "it lists secret names only" bash -c 'grep -q "secret list" "$1" && ! grep -q "secret set" "$1"' _ "$T/gh/gh.log"
}

case_refusals() {
  local label env_assign
  while IFS='|' read -r label env_assign; do
    [ -n "$label" ] || continue
    rm -rf "$T/gh" "$T/repo"
    repo_copy
    cp "$T/repo/ops/release/allowed_signers" "$T/signers.before"
    OUT="$(printf '%s\n' "$GOOD_INPUT" | env "$env_assign" PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" \
      SETUP_RELEASE_ENV_TEST=1 SETUP_RELEASE_ENV_TEST_REPO="$REPO_NAME" bash "$T/repo/scripts/release/setup-release-env.sh" 2>&1)"
    RC=$?
    chk "$label: exit 3" [ "$RC" -eq 3 ]
    chk "$label: nothing written" no_writes
    chk "$label: no prompt was reached" bash -c '! grep -qi "type yes" <<<"$1"' _ "$OUT"
    chk "$label: allowed_signers unchanged" cmp -s "$T/signers.before" "$T/repo/ops/release/allowed_signers"
    chk "$label: one-line reason" bash -c '[ "$(wc -l <<<"$1" | tr -d " ")" -le 2 ] && grep -q "setup-release-env:" <<<"$1"' _ "$OUT"
  done <<'LIST'
gh is not logged in|FAKE_GH_AUTH_FAIL=1
the account is not an admin of the repository|FAKE_GH_ADMIN=false
the repository answers to another name|FAKE_GH_REPO_NAME=other/other
LIST
  # this checkout's origin is another repository
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  git -C "$T/repo" remote set-url origin "https://github.com/other/other.git"
  setup "$GOOD_INPUT"
  chk "a checkout whose origin is another repository: exit 3" [ "$RC" -eq 3 ]
  chk "a checkout whose origin is another repository: nothing written" no_writes
  # without the test override the repository is the fixed one: the fake answers as example/example, so it is refused
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  git -C "$T/repo" remote set-url origin "https://github.com/sourav-dhar/shoonya-tp-studio.git"
  OUT="$(printf '%s\n' "$GOOD_INPUT" | env PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" bash "$T/repo/scripts/release/setup-release-env.sh" 2>&1)"
  RC=$?
  chk "without the override the repository is the fixed one, and another answer is refused: exit 3" [ "$RC" -eq 3 ]
  chk "...and nothing is written" no_writes
  chk "...and the log asked about the fixed repository" grep -q 'repos/sourav-dhar/shoonya-tp-studio' <<<"$(gh_log)"
  # an unknown option
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  setup "" --force
  chk "an unknown option: exit 2, nothing called" bash -c '[ "$1" -eq 2 ] && [ ! -e "$2/gh.log" ]' _ "$RC" "$T/gh"
}

case_bypass_reporting() {
  repo_copy
  FAKE_GH_PUT_REJECTS_BYPASS=1 setup "$GOOD_INPUT"
  chk "an API that rejects can_admins_bypass: the run goes on without it and says so" bash -c '[ "$1" -eq 0 ] && grep -q "admins can bypass: YES" <<<"$2"' _ "$RC" "$OUT"
  chk "the retry body has no can_admins_bypass" bash -c '! grep -q can_admins_bypass "$1"' _ "$T/gh/put-body.json"
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  FAKE_GH_BYPASS_IGNORED=1 setup "$GOOD_INPUT"
  chk "an API that ignores it: reported, never claimed as protected" bash -c 'grep -q "admins can bypass: YES" <<<"$1"' _ "$OUT"
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  setup "$GOOD_INPUT"
  chk "normally: admins can bypass: no" grep -q 'admins can bypass: no' <<<"$OUT"
}

case_unexpected_policy() {
  repo_copy
  FAKE_GH_EXTRA_POLICY=develop setup "$GOOD_INPUT"
  chk "another branch policy: exit 4" [ "$RC" -eq 4 ]
  chk "it names the policy" grep -q 'develop' <<<"$OUT"
  chk "nothing was deleted and no key was made" bash -c '! grep -qE -- "-X DELETE|secret set" "$1"' _ "$T/gh/gh.log"
  chk "the branch policy stays as it was" [ "$(cat "$T/gh/policies")" = "develop branch" ]
  # a policy of the right name but the wrong type is not the one this script made
  rm -rf "$T/gh"; mkdir -p "$T/gh"
  echo "master tag" > "$T/gh/policies"
  setup "$GOOD_INPUT"
  chk "a tag policy named master: exit 4" [ "$RC" -eq 4 ]
  chk "a tag policy named master: no key made" bash -c '! grep -q "secret set" "$1"' _ "$T/gh/gh.log"
}

case_secret_failure() {
  repo_copy
  cp "$T/repo/ops/release/allowed_signers" "$T/signers.before"
  FAKE_GH_SECRET_FAIL=RELEASE_SIGNING_KEY setup "$GOOD_INPUT"
  chk "a failing secret call: non-zero exit" [ "$RC" -ne 0 ]
  chk "the public line is not written when the secret was not stored" cmp -s "$T/signers.before" "$T/repo/ops/release/allowed_signers"
  chk "the private key's temporary directory is gone" tmp_empty
  chk "no DONE line" bash -c '! grep -q "setup-release-env: DONE" <<<"$1"' _ "$OUT"
}


case_check_verifies_policy_and_secret_scope() {
  repo_copy
  setup "$GOOD_INPUT"
  setup "" --check
  chk "control: a complete setup checks out" [ "$RC" -eq 0 ]
  local label edit
  while IFS='|' read -r label edit; do
    [ -n "$label" ] || continue
    rm -rf "$T/gh" "$T/repo"
    repo_copy
    setup "$GOOD_INPUT"
    eval "$edit"
    setup "" --check
    chk "$label: INCOMPLETE, exit 7" [ "$RC" -eq 7 ]
    chk "$label: not CHECK OK" bash -c '! grep -q "CHECK OK" <<<"$1"' _ "$OUT"
  done <<'LIST'
a tag policy named master|echo "master tag" > "$T/gh/policies"
a branch policy named main|echo "main branch" > "$T/gh/policies"
a second policy next to master|echo "develop branch" >> "$T/gh/policies"
a wildcard policy|echo "* branch" > "$T/gh/policies"
custom branch policies switched off|jq '.deployment_branch_policy.custom_branch_policies = false' "$T/gh/env.json" > "$T/gh/e.new" && mv "$T/gh/e.new" "$T/gh/env.json"
protected-branches mode|jq '.deployment_branch_policy = {protected_branches: true, custom_branch_policies: false}' "$T/gh/env.json" > "$T/gh/e.new" && mv "$T/gh/e.new" "$T/gh/env.json"
the signing key also a repository-level secret|echo RELEASE_SIGNING_KEY >> "$T/gh/secrets-repo"
LIST
}

case_reviewers_are_preserved() {
  repo_copy
  setup "$GOOD_INPUT"
  chk "a new environment is created with no reviewer" jq -e '.reviewers == []' "$T/gh/put-body.json"
  # someone adds a required reviewer in the settings; running the script again must not remove it
  jq '.protection_rules = [{type: "required_reviewers", reviewers: [{type: "User", reviewer: {id: 4242}}, {type: "Team", reviewer: {id: 77}}]}]' "$T/gh/env.json" > "$T/gh/e.new" && mv "$T/gh/e.new" "$T/gh/env.json"
  setup "$(printf 'yes\n\n')" --skip-build-values
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "the re-run sends the reviewers that exist" jq -e '.reviewers == [{type: "User", id: 4242}, {type: "Team", id: 77}]' "$T/gh/put-body.json"
  chk "and the rest of the committed payload" jq -e '.can_admins_bypass == false and .deployment_branch_policy.custom_branch_policies == true' "$T/gh/put-body.json"
}

case_origin_and_override_rules() {
  repo_copy
  git -C "$T/repo" remote remove origin
  setup "$GOOD_INPUT"
  chk "a checkout without an origin remote: exit 3" [ "$RC" -eq 3 ]
  chk "a checkout without an origin remote: the reason says so" grep -q 'no origin remote' <<<"$OUT"
  chk "a checkout without an origin remote: nothing written" no_writes
  # the repository override is for tests only: without the explicit test switch it is ignored
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  git -C "$T/repo" remote set-url origin "https://github.com/sourav-dhar/shoonya-tp-studio.git"
  OUT="$(printf '%s\n' "$GOOD_INPUT" | env PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" \
    SETUP_RELEASE_ENV_TEST_REPO="$REPO_NAME" bash "$T/repo/scripts/release/setup-release-env.sh" 2>&1)"
  RC=$?
  chk "an override without SETUP_RELEASE_ENV_TEST=1 is ignored: the fixed repository is asked about" grep -q 'repos/sourav-dhar/shoonya-tp-studio' <<<"$(gh_log)"
  chk "...and the checkout of the other repository is refused when the override would have matched it" bash -c '! grep -q "repos/example/example" "$1"' _ "$T/gh/gh.log"
  rm -rf "$T/gh" "$T/repo"
  repo_copy
  OUT="$(printf '%s\n' "$GOOD_INPUT" | env PATH="$T/fakebin:$PATH" HOME="$T/home" TMPDIR="$T/tmp" FAKE_GH_STATE="$T/gh" \
    SETUP_RELEASE_ENV_TEST_REPO="$REPO_NAME" bash "$T/repo/scripts/release/setup-release-env.sh" 2>&1)"
  RC=$?
  chk "with an origin of the override's repository but no test switch: exit 3" [ "$RC" -eq 3 ]
  chk "...and nothing written" no_writes
}

# --- runner --------------------------------------------------------------------------------------------------------

run_case() {
  local fn="$1" name="$2"
  TOTAL=$((TOTAL + 1))
  echo "== $name"
  if (
    T="$(mktemp -d "$BASE_TMP/case.XXXXXX")"
    export T
    "$fn"
    [ ! -e "$T/FAILED" ]
  ); then
    PASSED=$((PASSED + 1))
  else
    FAILED_NAMES="$FAILED_NAMES
  - $name"
  fi
}

run_case case_creates_everything "creates the environment, the master policy, the signing secret and the build values, in that order"
run_case case_nothing_without_yes "creates nothing without a typed yes"
run_case case_key_never_leaks "the private key never reaches stdout, stderr, bash -x output, the log or any file on disk"
run_case case_signers_line "writes one well-formed allowed_signers line, restricted to the release namespace, that verifies the stored key"
run_case case_rerun_is_idempotent "a second run with the key stored changes nothing"
run_case case_rotate_appends "--rotate stores a new key and appends its line, the old line stays"
run_case case_lost_secret_is_replaced "a lost secret is replaced by re-running, and the old line with it"
run_case case_value_validation "refuses http, a port, a path and mailto, accepts good values, never echoes, tolerates an empty mailbox"
run_case case_check_changes_nothing "--check changes nothing and reports from what exists"
run_case case_refusals "refuses when gh is not logged in, not an admin, the wrong repository or another checkout"
run_case case_check_verifies_policy_and_secret_scope "--check verifies the policy's name and type, custom branch policies and that the key is not a repository secret"
run_case case_reviewers_are_preserved "a re-run keeps the reviewers that exist and a new environment has none"
run_case case_origin_and_override_rules "refuses a checkout without an origin; the repository override needs the explicit test switch"
run_case case_bypass_reporting "reports honestly whether admins can bypass"
run_case case_unexpected_policy "stops on a branch policy it did not create (exit 4)"
run_case case_secret_failure "writes no public line when the secret was not stored"

echo
if [ "$PASSED" -eq "$TOTAL" ]; then
  echo "PASS $PASSED/$TOTAL"
  exit 0
fi
echo "failed cases:$FAILED_NAMES"
echo "FAIL $PASSED/$TOTAL"
exit 1
