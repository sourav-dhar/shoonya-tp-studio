#!/usr/bin/env bash
# ci-green.sh <sha> <required.json> [--from-dir <dir>]
# Is every required CI check green on <sha>? Prints "ci-green: OK <n> checks" (exit 0) or
# "ci-green: NOT GREEN <name>(<why>) ..." (exit 1). Exit 2: bad arguments or unreadable input. A gh that fails,
# a listing that cannot be read: never green.
#
# What counts (3.0-9's condition for required checks, applied to the release gate):
#   - a check run of the GitHub Actions app (app.slug github-actions), on exactly <sha>;
#   - whose job belongs to a run of .github/workflows/ci.yml with event push or pull_request on <sha>: a
#     workflow_dispatch run of ci.yml (it may use another backend pin), a run of another workflow (the release workflow's
#     own jobs) and a run of another commit are ignored;
#   - the NEWEST run of each required name (highest id) decides, so a failed re-run after an earlier success is red
#     and a green re-run after a failure is green; the name must equal the required name exactly;
#   - status completed and conclusion success (skipped, neutral, cancelled, unfinished, absent: not green).
# <required.json> is a JSON array of check names (ops/release/required-checks.json).
# Without --from-dir the two listings come from `gh api` (env GITHUB_REPOSITORY, token in GH_TOKEN; the job needs
# checks: read and actions: read). With --from-dir <dir> they are read from <dir>/check-runs.json and
# <dir>/workflow-runs.json (one or several JSON documents each, as `gh api --paginate` prints them): for tests.
set -euo pipefail
export LC_ALL=C

usage() { echo "usage: ci-green.sh <sha> <required.json> [--from-dir <dir>]" >&2; exit 2; }
die() { echo "ci-green: $*" >&2; exit 2; }

[ "$#" -eq 2 ] || { [ "$#" -eq 4 ] && [ "$3" = "--from-dir" ]; } || usage
sha="$1"
required="$2"
dir=""
[ "$#" -eq 4 ] && dir="$4"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die "the commit is not a 40-digit sha"
[ -f "$required" ] || die "the required list is not a file"
jq -e 'type == "array" and length > 0 and all(type == "string" and test("^[A-Za-z0-9_.-]+$"))' "$required" >/dev/null 2>&1 \
  || die "the required list is not a non-empty JSON array of check names"

tmp=""
trap '[ -z "$tmp" ] || rm -rf -- "$tmp"' EXIT
if [ -z "$dir" ]; then
  [ -n "${GITHUB_REPOSITORY:-}" ] || die "GITHUB_REPOSITORY is not set (and no --from-dir)"
  [[ "$GITHUB_REPOSITORY" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "GITHUB_REPOSITORY is not owner/name"
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/ci-green.XXXXXX")"
  gh api "repos/$GITHUB_REPOSITORY/commits/$sha/check-runs?per_page=100&filter=all" --paginate > "$tmp/check-runs.json" \
    || { echo "ci-green: NOT GREEN (the check runs could not be listed)"; exit 1; }
  gh api "repos/$GITHUB_REPOSITORY/actions/runs?head_sha=$sha&per_page=100" --paginate > "$tmp/workflow-runs.json" \
    || { echo "ci-green: NOT GREEN (the workflow runs could not be listed)"; exit 1; }
  dir="$tmp"
fi
[ -f "$dir/check-runs.json" ] || die "check-runs.json not found"
[ -f "$dir/workflow-runs.json" ] || die "workflow-runs.json not found"

# One jq program over both listings. $cr and $wr are arrays of documents (one per page).
verdict="$(jq -n -r --arg sha "$sha" --slurpfile req "$required" --slurpfile cr "$dir/check-runs.json" --slurpfile wr "$dir/workflow-runs.json" '
  ([$wr[].workflow_runs[]?
      | select(.head_sha == $sha and (.event == "push" or .event == "pull_request")
               and ((.path // "") | test("^\\.github/workflows/ci\\.yml(@.*)?$")))
      | .id]) as $ci_runs
  | ([$cr[].check_runs[]?
      | select(.head_sha == $sha and .app.slug == "github-actions")
      | . + {run: ((.details_url // "") | capture("/actions/runs/(?<r>[0-9]+)/")? | .r | tonumber)}
      | select(.run as $r | $r != null and ($ci_runs | any(. == $r)))]) as $runs
  | [$req[0][] as $name
      | ($runs | map(select(.name == $name)) | max_by(.id)) as $r
      | if $r == null then "\($name)(missing)"
        elif $r.status != "completed" then "\($name)(\($r.status))"
        elif $r.conclusion != "success" then "\($name)(\($r.conclusion))"
        else empty end] as $bad
  | if ($bad | length) == 0 then "OK \($req[0] | length) checks" else "NOT GREEN \($bad | join(" "))" end
' 2>/dev/null)" || { echo "ci-green: NOT GREEN (the listings could not be read)"; exit 1; }

echo "ci-green: $verdict"
[ "${verdict%% *}" = "OK" ]
