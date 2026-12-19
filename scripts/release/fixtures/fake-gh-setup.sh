#!/bin/bash
# A stand-in for `gh` in the setup-release-env.sh tests (copied to a directory first on PATH). It keeps a tiny GitHub in
# $FAKE_GH_STATE (env.json when the environment exists, policies, secrets-env, secrets-repo, put-body.json, gh.log;
# stdin/<name> only when FAKE_GH_SAVE_STDIN=1: the test needs the key the script generated, and deletes the file) and
# answers only the calls the script makes (exit 9 otherwise). The log has every call's arguments and the byte count of
# its standard input, never the bytes.
# Switches (environment): FAKE_GH_AUTH_FAIL=1 (not logged in), FAKE_GH_ADMIN=false, FAKE_GH_REPO_NAME=<owner/name> (what
# every repository answers to), FAKE_GH_PUT_REJECTS_BYPASS=1 (the environment call fails when its body has
# can_admins_bypass), FAKE_GH_BYPASS_IGNORED=1 (the API accepts the key and leaves admins able to bypass),
# FAKE_GH_EXTRA_POLICY=<name> (a branch policy that already exists; policies.txt lines are "<name> <type>"), FAKE_GH_SECRET_FAIL=<name> (setting that secret fails).
set -u
S="${FAKE_GH_STATE:?}"
mkdir -p "$S/stdin"
for f in policies secrets-env secrets-repo; do [ -f "$S/$f" ] || : > "$S/$f"; done
[ -z "${FAKE_GH_EXTRA_POLICY:-}" ] || grep -q "^$FAKE_GH_EXTRA_POLICY " "$S/policies" || echo "$FAKE_GH_EXTRA_POLICY branch" >> "$S/policies"
args=("$@")
jqf=""
for ((i = 0; i < ${#args[@]}; i++)); do
  [ "${args[i]}" = "--jq" ] && jqf="${args[i + 1]}"
done
out() { if [ -n "$jqf" ]; then jq -r "$jqf"; else cat; fi; }
secrets_file() { case "$*" in *"--env release"*) echo secrets-env ;; *) echo secrets-repo ;; esac; }

case "${args[0]:-}" in
  auth)
    echo "$*" >> "$S/gh.log"
    [ -z "${FAKE_GH_AUTH_FAIL:-}" ]
    exit $? ;;
  secret)
    case "${args[1]:-}" in
      list)
        echo "$*" >> "$S/gh.log"
        jq -R -s 'split("\n") | map(select(length > 0) | {name: .})' "$S/$(secrets_file "$@")" | out ;;
      set)
        name="${args[2]}"
        cat > "$S/in.tmp"
        echo "$* stdin_bytes=$(wc -c < "$S/in.tmp" | tr -d ' ')" >> "$S/gh.log"
        if [ -n "${FAKE_GH_SAVE_STDIN:-}" ]; then mv "$S/in.tmp" "$S/stdin/$name"; else rm -f "$S/in.tmp"; fi
        [ "${FAKE_GH_SECRET_FAIL:-}" != "$name" ] || { echo "gh: HTTP 500" >&2; exit 1; }
        f="$(secrets_file "$@")"
        grep -qxF "$name" "$S/$f" || echo "$name" >> "$S/$f" ;;
      *) echo "fake gh: unexpected secret call" >&2; exit 9 ;;
    esac
    exit 0 ;;
  api) ;;
  *) echo "fake gh: unexpected call" >&2; exit 9 ;;
esac

echo "$*" >> "$S/gh.log"
method=GET
path=""
input=""
for ((i = 1; i < ${#args[@]}; i++)); do
  case "${args[i]}" in
    -X) method="${args[i + 1]}"; i=$((i + 1)) ;;
    --input) input="${args[i + 1]}"; i=$((i + 1)) ;;
    --jq | -f | -F | -H) i=$((i + 1)) ;;
    -*) ;;
    *) [ -n "$path" ] || path="${args[i]}" ;;
  esac
done
path="$(printf '%s' "$path" | sed -E 's#^repos/[^/]+/[^/]+/?##')"
# path is now what follows owner/name ("" for the repository itself)

case "$method $path" in
  "GET ")
    jq -n --arg n "${FAKE_GH_REPO_NAME:-example/example}" --argjson a "${FAKE_GH_ADMIN:-true}" '{full_name: $n, permissions: {admin: $a}}' | out ;;
  "PUT environments/release")
    if [ -n "${FAKE_GH_PUT_REJECTS_BYPASS:-}" ] && grep -q can_admins_bypass "$input"; then
      echo "gh: Validation Failed (HTTP 422)" >&2
      exit 1
    fi
    cp "$input" "$S/put-body.json"
    bypass=true
    if [ -z "${FAKE_GH_BYPASS_IGNORED:-}" ] && grep -q '"can_admins_bypass": false' "$input"; then bypass=false; fi
    # what GitHub would store: the branch-policy mode and the required reviewers of the body
    jq -n --argjson b "$bypass" --slurpfile body "$input" '{name: "release", can_admins_bypass: $b,
      deployment_branch_policy: ($body[0].deployment_branch_policy // null),
      protection_rules: (if (($body[0].reviewers // []) | length) > 0
        then [{type: "required_reviewers", reviewers: [($body[0].reviewers[] | {type: .type, reviewer: {id: .id}})]}] else [] end)}' > "$S/env.json" ;;
  "GET environments/release")
    [ -f "$S/env.json" ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    out < "$S/env.json" ;;
  "GET environments/release/deployment-branch-policies")
    jq -R -s '{branch_policies: (split("\n") | map(select(length > 0) | split(" ") | {name: .[0], type: .[1]}))}' "$S/policies" | out ;;
  "POST environments/release/deployment-branch-policies")
    # the posted fields are recorded as sent: a test asserts them
    pname="" ptype=""
    for ((i = 1; i < ${#args[@]}; i++)); do
      case "${args[i]}" in
        name=*) pname="${args[i]#name=}" ;;
        type=*) ptype="${args[i]#type=}" ;;
      esac
    done
    echo "$pname $ptype" >> "$S/policies" ;;
  *) echo "fake gh: unexpected api call: $method $path" >&2; exit 9 ;;
esac
