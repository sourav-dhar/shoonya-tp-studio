#!/usr/bin/env bash
# publish.sh <dist-dir> <tag> <allowed_signers>
#   env GITHUB_REPOSITORY (owner/name), GITHUB_SHA (the commit the release is for), GH_TOKEN (contents: write)
# Publishes a signed release as a GitHub Release, in this order, and stops at the first failure:
#   1. the files in <dist-dir> verify (RELEASE_MODE=1 verify.sh: signature, checksum, archive contents, the tag), and
#      the tag ends with the commit's first seven characters;
#   2. the tag and any release (draft or public) of it do not exist yet;
#   3. a DRAFT release is created for exactly that commit with the three files (a draft has no tag and nobody can
#      download it without a token);
#   4. what GitHub stored is read back asset by asset (by id) and must equal the local files byte for byte and verify
#      again with verify.sh: what is published is what was verified;
#   5. only then the draft is published, as the latest release and never a prerelease, and the result is confirmed
#      (the latest release is this tag; the tag points at the commit).
# Any failure deletes the draft this run made, but only while that release is still a draft (looked up by the id this
# run learned): a release that is public, even one whose publishing call reported an error, is never deleted. The release notes name no server.
# Exit 0: published. Exit 1: failed (see the message). Exit 2: bad arguments, nothing was called.
set +x
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$here/lib.sh"

usage() { echo "usage: publish.sh <dist-dir> <tag> <allowed_signers>" >&2; exit 2; }
bad() { echo "publish: $*" >&2; exit 2; }
fail() { echo "publish: $*" >&2; exit 1; }

[ "$#" -eq 3 ] || usage
dist="$1"
tag="$2"
allowed="$3"
[[ "$tag" =~ $RELEASE_TAG_RE ]] || bad "the tag is not well formed"
repo="${GITHUB_REPOSITORY:-}"
[[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || bad "GITHUB_REPOSITORY is not owner/name"
sha="${GITHUB_SHA:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || bad "GITHUB_SHA is not a full commit sha"
[ "${sha:0:7}" = "${tag: -7}" ] || bad "the tag does not end with this commit's first seven characters"

RELEASE_MODE=1 bash "$here/verify.sh" "$dist" "$allowed" "$tag" >/dev/null || fail "the release in the dist directory does not verify"

tmp="$(mktemp -d "${TMPDIR:-/tmp}/release-publish.XXXXXX")"
id=""
cleanup() {
  local rc=$?
  if [ -n "$id" ]; then
    # only a release that is still a draft, found by the id this run learned: a public release is never deleted
    if [ "$(gh api "repos/$repo/releases/$id" --jq .draft 2>/dev/null || true)" = "true" ]; then
      gh api -X DELETE "repos/$repo/releases/$id" >/dev/null 2>&1 || echo "publish: could not delete the draft (release id $id): delete it by hand" >&2
    fi
  fi
  rm -rf -- "$tmp"
  exit "$rc"
}
trap cleanup EXIT

# 2. nothing of this tag exists yet
if gh api "repos/$repo/git/ref/tags/$tag" >/dev/null 2>&1; then
  fail "the tag already exists"
fi
existing="$(gh api "repos/$repo/releases?per_page=100" --paginate --jq '.[].tag_name')"
if grep -qxF -- "$tag" <<<"$existing"; then
  fail "a release of this tag already exists"
fi

# 3. the draft, with its three files
gh release create "$tag" --repo "$repo" --target "$sha" --title "$tag" --draft \
  --notes "Frontend release $tag. Files: the archive, SHA256SUMS and SHA256SUMS.sig (ssh-keygen -Y, namespace $RELEASE_NAMESPACE, principal $RELEASE_PRINCIPAL)." \
  "$dist/$tag.tar.gz" "$dist/SHA256SUMS" "$dist/SHA256SUMS.sig" >/dev/null
ids="$(gh api "repos/$repo/releases?per_page=100" --paginate --jq ".[] | select(.draft == true and .tag_name == \"$tag\") | .id")"
[[ "$ids" =~ ^[0-9]+$ ]] || fail "could not find the one draft just created"
id="$ids"

# 4. read it back
want="SHA256SUMS SHA256SUMS.sig $tag.tar.gz"
got="$(gh api "repos/$repo/releases/$id" --jq '[.assets[] | select(.state == "uploaded") | .name] | sort | join(" ")')"
[ "$got" = "$want" ] || fail "the draft does not hold exactly the three files"
[ "$(gh api "repos/$repo/releases/$id" --jq '[.draft, .prerelease] | join(" ")')" = "true false" ] || fail "the release is not a draft or is a prerelease"
mkdir "$tmp/stored"
while read -r aid name; do
  [[ "$aid" =~ ^[0-9]+$ ]] || fail "an asset has no numeric id"
  case "$name" in
    SHA256SUMS | SHA256SUMS.sig | "$tag.tar.gz") ;;
    *) fail "an asset has an unexpected name" ;;
  esac
  gh api -H "Accept: application/octet-stream" "repos/$repo/releases/assets/$aid" > "$tmp/stored/$name"
  cmp -s "$tmp/stored/$name" "$dist/$name" || fail "the stored $name differs from the file that was verified"
done < <(gh api "repos/$repo/releases/$id" --jq '.assets[] | "\(.id) \(.name)"')
RELEASE_MODE=1 bash "$here/verify.sh" "$tmp/stored" "$allowed" "$tag" >/dev/null || fail "the stored release does not verify"

# 5. publish, then confirm
gh api -X PATCH "repos/$repo/releases/$id" -F draft=false -F prerelease=false -f make_latest=true >/dev/null
[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" = "$tag" ] || fail "published, but it is not the latest release: look at the releases page"
[ "$(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha)" = "$sha" ] || fail "published, but the tag does not point at the commit: look at the releases page"
echo "publish: published $tag"
