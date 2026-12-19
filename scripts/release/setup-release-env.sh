#!/usr/bin/env bash
# setup-release-env.sh [--check] [--rotate] [--skip-build-values]
# Run by the repository OWNER, in the owner's own terminal, from a checkout of this repository. It prepares everything the
# release workflow (.github/workflows/release.yml) needs on GitHub, and nothing is created before the owner has typed yes:
#   1. the protected environment "release" (deployment branch policy: master only, no reviewer, admins cannot bypass);
#   2. a fresh ed25519 signing key, generated in a private temporary directory and piped straight into the environment
#      secret RELEASE_SIGNING_KEY; the private file is deleted at once and is never printed, copied or kept;
#   3. the key's PUBLIC line in ops/release/allowed_signers (namespace-restricted: the line carries
#      namespaces="shoonya-frontend-release", K-101), which the owner then commits;
#   4. the repository secrets REACT_APP_BASE_URL and REACT_APP_JOIN_EMAIL, typed without echo (D17: secrets only so that
#      Actions logs mask them; both end up inside the public bundle anyway).
# It prints only status lines and the public key's fingerprint, never a key, never a value.
#   --check                the same status lines from what exists, read-only (secret NAMES only); exit 7 if incomplete
#   --rotate               a new key replaces the secret and its line is APPENDED (the old key stays valid until the
#                          server's copy of the file is updated: docs/handoff/RELEASE.md, "Rotation")
#   --skip-build-values    do not ask for the two build values
# Running it again is safe: the environment and policy are left as they are, a key that is already stored (secret and line
# both present) is kept, and a key whose secret is gone is replaced together with its line.
# Exit codes: 0 done, 1 not confirmed or a GitHub call failed, 2 bad usage, 3 refused (gh, repository, permissions),
# 4 an unexpected branch policy, 6 no valid input, 7 --check found something missing.
# Only for the tests: SETUP_RELEASE_ENV_TEST=1 together with SETUP_RELEASE_ENV_TEST_REPO=<owner/name> replaces the
# repository (against a fake gh); either variable alone is ignored.
set +x
set -euo pipefail
export LC_ALL=C
umask 077

REPO="sourav-dhar/shoonya-tp-studio"
if [ "${SETUP_RELEASE_ENV_TEST:-}" = 1 ] && [ -n "${SETUP_RELEASE_ENV_TEST_REPO:-}" ]; then REPO="$SETUP_RELEASE_ENV_TEST_REPO"; fi
NS="shoonya-frontend-release"
PRINCIPAL="frontend-release"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
signers="$root/ops/release/allowed_signers"
payload="$root/ops/github/release-environment.json"

die() {
  local code="$1"
  shift
  echo "setup-release-env: $*" >&2
  exit "$code"
}

check=0
rotate=0
skip_values=0
for arg in "$@"; do
  case "$arg" in
    --check) check=1 ;;
    --rotate) rotate=1 ;;
    --skip-build-values) skip_values=1 ;;
    *) die 2 "usage: setup-release-env.sh [--check] [--rotate] [--skip-build-values]" ;;
  esac
done
[ "$check" -eq 0 ] || [ "$rotate" -eq 0 ] || die 2 "--check and --rotate cannot be combined"

work=""
cleanup() {
  [ -z "$work" ] || rm -rf -- "$work"
}
trap cleanup EXIT

command -v gh >/dev/null 2>&1 || die 3 "the GitHub CLI (gh) is not installed"
[ "$check" -eq 1 ] || command -v ssh-keygen >/dev/null 2>&1 || die 3 "ssh-keygen is not installed"
[ -f "$payload" ] || die 3 "ops/github/release-environment.json is missing: run this from a checkout of the repository"
gh auth status >/dev/null 2>&1 || die 3 "gh is not logged in: run gh auth login"

# the repository: the fixed one, answering to its own name, and this checkout's origin must be it
info="$(gh api "repos/$REPO" --jq '[.full_name, (.permissions.admin | tostring)] | join(" ")' 2>/dev/null)" || die 3 "cannot read $REPO with this gh login"
api_name="$(printf '%s' "${info%% *}" | tr 'A-Z' 'a-z')"
want_name="$(printf '%s' "$REPO" | tr 'A-Z' 'a-z')"
[ "$api_name" = "$want_name" ] || die 3 "the repository answers to another name than $REPO: stopped"
origin="$(git -C "$root" remote get-url origin 2>/dev/null || true)"
[ -n "$origin" ] || die 3 "this checkout has no origin remote: run the script from a clone of $REPO"
origin_name="$(printf '%s' "$origin" | sed -E 's#^.*github\.com[:/]##; s#\.git$##; s#/$##' | tr 'A-Z' 'a-z')"
[ "$origin_name" = "$want_name" ] || die 3 "this checkout's origin is not $REPO: run the script from a checkout of that repository"
if [ "$check" -eq 0 ]; then
  [ "${info#* }" = "true" ] || die 3 "this GitHub account is not an admin of $REPO"
fi

# ---- reads (used by both modes) ----------------------------------------------------------------------------------
list_names() { gh "$@" 2>/dev/null; }
secret_names_env() { list_names secret list --env release --repo "$REPO" --json name --jq '.[].name'; }
secret_names_repo() { list_names secret list --repo "$REPO" --json name --jq '.[].name'; }
has_name() { grep -qxF -- "$1" <<<"$2"; }

committed_lines() { grep -E "^$PRINCIPAL " "$signers" 2>/dev/null || true; }

# print_fingerprints: one "public key fingerprint:" line per committed key line.
print_fingerprints() {
  local line type body found=0 fp
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    type="$(printf '%s' "$line" | cut -d' ' -f3)"
    body="$(printf '%s' "$line" | cut -d' ' -f4)"
    fp="$(printf '%s %s\n' "$type" "$body" | ssh-keygen -l -f /dev/stdin 2>/dev/null | cut -d' ' -f2)" || fp=""
    if [ -n "$fp" ]; then
      echo "public key fingerprint: $fp"
      found=1
    fi
  done <<<"$(committed_lines)"
  return $((1 - found))
}

# ---- --check ------------------------------------------------------------------------------------------------------
if [ "$check" -eq 1 ]; then
  missing=""
  if gh api "repos/$REPO/environments/release" --jq .name >/dev/null 2>&1; then
    policies="$(gh api "repos/$REPO/environments/release/deployment-branch-policies" --jq '.branch_policies[] | "\(.name) \(.type)"' 2>/dev/null || true)"
    modes="$(gh api "repos/$REPO/environments/release" --jq '"\(.deployment_branch_policy.custom_branch_policies) \(.deployment_branch_policy.protected_branches)"' 2>/dev/null || true)"
    if [ "$policies" = "master branch" ] && [ "$modes" = "true false" ]; then
      echo "release environment: OK (branch policy: master)"
    else
      echo "release environment: PROBLEM (the deployment branch policy is not exactly one branch policy named master with custom branch policies on)"
      missing="$missing environment-policy"
    fi
    bypass="$(gh api "repos/$REPO/environments/release" --jq '.can_admins_bypass | tostring' 2>/dev/null || true)"
    if [ "$bypass" = "false" ]; then echo "admins can bypass: no"; else echo "admins can bypass: YES (or unknown)"; fi
  else
    echo "release environment: MISSING"
    missing="$missing environment"
  fi
  if has_name RELEASE_SIGNING_KEY "$(secret_names_env)"; then
    echo "signing key: stored in the release environment (secret RELEASE_SIGNING_KEY is present)"
  else
    echo "signing key: NOT FOUND in the release environment"
    missing="$missing signing-key"
  fi
  if ! print_fingerprints; then
    echo "public key fingerprint: none committed in ops/release/allowed_signers"
    missing="$missing public-key-line"
  fi
  repo_secrets="$(secret_names_repo)"
  if has_name RELEASE_SIGNING_KEY "$repo_secrets"; then
    echo "signing key scope: PROBLEM (RELEASE_SIGNING_KEY also exists as a repository secret, readable by every workflow job: delete it there)"
    missing="$missing key-scope"
  fi
  if has_name REACT_APP_BASE_URL "$repo_secrets"; then
    if has_name REACT_APP_JOIN_EMAIL "$repo_secrets"; then echo "build values: set"; else echo "build values: set (no mailbox: the app shows its invitation-only text)"; fi
  else
    echo "build values: NOT SET (REACT_APP_BASE_URL)"
    missing="$missing build-values"
  fi
  if [ -z "$missing" ]; then
    echo "setup-release-env: CHECK OK"
    exit 0
  fi
  echo "setup-release-env: CHECK INCOMPLETE ($(echo "$missing" | sed 's/^ //; s/ /, /g'))"
  exit 7
fi

# ---- the confirmation: nothing is created before it ---------------------------------------------------------------
echo "setup-release-env: this will change $REPO:"
echo "  - create or update the protected environment \"release\" (deployment branch: master only; no reviewer; admins cannot bypass)"
echo "  - generate a signing key straight into the environment secret RELEASE_SIGNING_KEY (never shown, never saved)"
echo "  - write its public line into ops/release/allowed_signers in this checkout (you commit it)"
if [ "$skip_values" -eq 0 ]; then
  echo "  - set the repository secrets REACT_APP_BASE_URL and REACT_APP_JOIN_EMAIL (you type the values; they are not echoed)"
fi
printf 'Type yes to continue: '
answer=""
IFS= read -r answer || answer=""
[ -t 0 ] || echo   # a terminal shows the owner's Enter; a pipe does not
if [ "$answer" != "yes" ]; then
  echo "setup-release-env: nothing was changed"
  exit 1
fi
work="$(mktemp -d "${TMPDIR:-/tmp}/setup-release.XXXXXX")"

# ---- 1. the environment and its branch policy ---------------------------------------------------------------------
# The PUT replaces the environment's reviewers with what it carries: keep the ones that exist (a reviewer added later in
# the settings, OQ-A) and send an empty list only when there are none.
reviewers="$(gh api "repos/$REPO/environments/release" --jq '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]? | {type: .type, id: .reviewer.id}] | tojson' 2>/dev/null || true)"
[[ "$reviewers" =~ ^\[[]A-Za-z0-9{}\":,\ []*\]$ ]] || reviewers="[]"
sed "s|\"reviewers\": \[\]|\"reviewers\": $reviewers|" "$payload" > "$work/environment.json"
if ! gh api -X PUT "repos/$REPO/environments/release" --input "$work/environment.json" >/dev/null 2>&1; then
  # an API that does not know can_admins_bypass: try again without it (reported below)
  grep -v '"can_admins_bypass"' "$work/environment.json" > "$work/environment-fallback.json"
  gh api -X PUT "repos/$REPO/environments/release" --input "$work/environment-fallback.json" >/dev/null || die 1 "could not create the release environment"
fi
bypass="$(gh api "repos/$REPO/environments/release" --jq '.can_admins_bypass | tostring' 2>/dev/null || true)"
policies="$(gh api "repos/$REPO/environments/release/deployment-branch-policies" --jq '.branch_policies[] | "\(.name) \(.type)"' 2>/dev/null)" || die 1 "could not list the environment's branch policies"
have_master=0
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if [ "$name" = "master branch" ]; then
    have_master=1
  else
    die 4 "the release environment has a deployment branch policy that this script did not create ($name): it is not removed; delete it in the environment's settings and run again"
  fi
done <<<"$policies"
if [ "$have_master" -eq 0 ]; then
  gh api -X POST "repos/$REPO/environments/release/deployment-branch-policies" -f name=master -f type=branch >/dev/null || die 1 "could not add the master branch policy"
fi
echo "release environment: OK (branch policy: master)"
if [ "$bypass" = "false" ]; then
  echo "admins can bypass: no"
else
  echo "admins can bypass: YES (the API did not confirm can_admins_bypass=false: switch off \"Allow administrators to bypass configured protection rules\" in the environment's settings)"
fi

# ---- 2. and 3. the signing key and its public line ----------------------------------------------------------------
has_secret=0
has_name RELEASE_SIGNING_KEY "$(secret_names_env)" && has_secret=1
has_line=0
[ -n "$(committed_lines)" ] && has_line=1
if [ "$rotate" -eq 1 ]; then
  mode=append
elif [ "$has_secret" -eq 1 ] && [ "$has_line" -eq 1 ]; then
  mode=keep
else
  mode=replace
fi

if [ "$mode" = keep ]; then
  echo "signing key: already stored in the release environment (not changed; --rotate makes a new one)"
  print_fingerprints || echo "public key fingerprint: unreadable line in ops/release/allowed_signers"
else
  keydir="$work/key"
  mkdir -m 700 "$keydir"
  ssh-keygen -q -t ed25519 -N "" -C "$NS" -f "$keydir/k" </dev/null >/dev/null 2>&1 || die 1 "ssh-keygen could not make a key"
  # the private file goes to GitHub on standard input and nowhere else; it is deleted right after
  gh secret set RELEASE_SIGNING_KEY --env release --repo "$REPO" < "$keydir/k" >/dev/null || die 1 "could not store the signing key in the release environment"
  pub="$(cut -d' ' -f1,2 "$keydir/k.pub")"
  fingerprint="$(ssh-keygen -l -f "$keydir/k.pub" | cut -d' ' -f2)"
  rm -rf -- "$keydir"
  newline="$PRINCIPAL namespaces=\"$NS\" $pub $NS"
  {
    base="$(grep -vE "^$PRINCIPAL |public key line added by" "$signers" 2>/dev/null || true)"
    if [ -n "$base" ]; then
      printf '%s\n' "$base"
    else
      printf '%s\n' "# Public keys that may sign a frontend release (the private half lives only in the GitHub environment \"release\")."
    fi
    [ "$mode" != append ] || committed_lines
    printf '%s\n' "$newline"
  } > "$work/signers.new"
  cat "$work/signers.new" > "$signers"
  echo "signing key: stored in the release environment; private copy deleted"
  echo "public key fingerprint: $fingerprint"
fi

# ---- 4. the build values -------------------------------------------------------------------------------------------
# prompt_value <prompt>: reads one line without echo into $value; returns 1 at the end of input.
prompt_value() {
  printf '%s' "$1" >&2
  value=""
  if ! IFS= read -rs value; then
    [ -n "$value" ] || return 1
  fi
  printf '\n' >&2
}

# ask_value <secret name> <prompt> <regex> <optional: yes|no> <already set: 0|1>
ask_value() {
  local name="$1" prompt="$2" regex="$3" optional="$4" exists="$5" tries=0 hint=""
  [ "$exists" -eq 0 ] || hint=" (Enter keeps the current value)"
  [ "$optional" = no ] || hint="$hint (Enter for none)"
  while :; do
    tries=$((tries + 1))
    [ "$tries" -le 10 ] || die 6 "no valid value for $name after ten tries; nothing was set for it"
    prompt_value "$prompt$hint: " || die 6 "input ended before $name was given"
    if [ -z "$value" ]; then
      [ "$exists" -eq 1 ] || [ "$optional" = yes ] || { echo "setup-release-env: a value is needed for $name" >&2; continue; }
      return 0
    fi
    if [[ "$value" =~ $regex ]]; then
      printf '%s' "$value" | gh secret set "$name" --repo "$REPO" >/dev/null || die 1 "could not set $name"
      value=""
      return 0
    fi
    echo "setup-release-env: that value is not accepted for $name" >&2
  done
}

if [ "$skip_values" -eq 0 ]; then
  repo_secrets="$(secret_names_repo)"
  base_exists=0
  mail_exists=0
  has_name REACT_APP_BASE_URL "$repo_secrets" && base_exists=1
  has_name REACT_APP_JOIN_EMAIL "$repo_secrets" && mail_exists=1
  ask_value REACT_APP_BASE_URL "Live API address, https://host (no port, no path)" '^https://[A-Za-z0-9.-]+$' no "$base_exists"
  ask_value REACT_APP_JOIN_EMAIL "Project mailbox, a plain address like name@host" '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$' yes "$mail_exists"
  echo "build values: set"
else
  echo "build values: skipped (--skip-build-values)"
fi

echo "next: commit ops/release/allowed_signers (it holds the public line only), then run: bash scripts/release/setup-release-env.sh --check"
echo "setup-release-env: DONE"
