#!/usr/bin/env bash
# verify.sh <out-dir> <allowed_signers> [expected-tag]
# Passes (prints "verify: OK", exit 0) only when ALL of these hold; otherwise prints "verify: FAILED <reason>"
# and exits 1 (exit 2: bad arguments):
#   - the directory holds exactly one <tag>.tar.gz, SHA256SUMS and SHA256SUMS.sig, all regular files
#   - SHA256SUMS.sig verifies SHA256SUMS for principal frontend-release in namespace shoonya-frontend-release
#     against the allowed_signers file (ssh-keygen -Y verify)
#   - SHA256SUMS is exactly one line "<64 lower-case hex>  <tag>.tar.gz" naming the archive that is there (and
#     the expected tag when one is given: a replayed old release is refused)
#   - the archive's sha256 is that digest
#   - the archive is within the size limit and holds only ./ paths, regular files and directories owned by 0:0 with safe modes, no duplicate,
#     within the member and unpacked-size limits (a decompression bomb is stopped while counting), with ./index.html
# RELEASE_MODE=1 (the release workflow, the puller's path) makes the expected tag mandatory.
# Limits (environment, for tests): RELEASE_MAX_ARCHIVE_BYTES, RELEASE_MAX_UNPACKED_BYTES, RELEASE_MAX_MEMBERS.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$here/lib.sh"

fail() { echo "verify: FAILED $*"; exit 1; }

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  echo "usage: verify.sh <out-dir> <allowed_signers> [expected-tag]" >&2
  exit 2
fi
out="$1"
allowed="$2"
expected_tag="${3:-}"
if [ "${RELEASE_MODE:-}" = 1 ] && [ -z "$expected_tag" ]; then
  echo "verify: RELEASE_MODE=1 requires the expected tag as the third argument" >&2
  exit 2
fi
if [ -n "$expected_tag" ] && ! [[ "$expected_tag" =~ $RELEASE_TAG_RE ]]; then
  echo "verify: the expected tag is not well formed" >&2
  exit 2
fi

[ -d "$out" ] || fail "out directory not found"
[ -f "$allowed" ] || fail "allowed_signers file not found"

# the directory: exactly the three release files
archive_name=""
have_sums=0
have_sig=0
while IFS= read -r -d '' path; do
  name="${path##*/}"
  [ -f "$path" ] && [ ! -L "$path" ] || fail "an entry is not a regular file"
  case "$name" in
    SHA256SUMS) have_sums=1 ;;
    SHA256SUMS.sig) have_sig=1 ;;
    *.tar.gz)
      [[ "${name%.tar.gz}" =~ $RELEASE_TAG_RE ]] || fail "the archive name is not <tag>.tar.gz"
      [ -z "$archive_name" ] || fail "more than one archive"
      archive_name="$name"
      ;;
    *) fail "an unexpected file is present" ;;
  esac
done < <(find "$out" -mindepth 1 -maxdepth 1 -print0)
[ "$have_sums" -eq 1 ] || fail "SHA256SUMS is missing"
[ "$have_sig" -eq 1 ] || fail "SHA256SUMS.sig is missing"
[ -n "$archive_name" ] || fail "the archive is missing"
[ -s "$out/SHA256SUMS.sig" ] || fail "SHA256SUMS.sig is empty"

# Work on private copies: what is verified is what is hashed and inspected, even if the directory changes meanwhile.
work="$(mktemp -d "${TMPDIR:-/tmp}/release-verify.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
cp -- "$out/SHA256SUMS" "$work/SHA256SUMS"
cp -- "$out/SHA256SUMS.sig" "$work/SHA256SUMS.sig"
cp -- "$out/$archive_name" "$work/$archive_name"
sums="$work/SHA256SUMS"
sig="$work/SHA256SUMS.sig"
archive="$work/$archive_name"

# the signature first: nothing below is trusted before it holds
ssh-keygen -Y verify -f "$allowed" -I "$RELEASE_PRINCIPAL" -n "$RELEASE_NAMESPACE" -s "$sig" < "$sums" >/dev/null 2>&1 \
  || fail "signature does not verify for $RELEASE_PRINCIPAL in $RELEASE_NAMESPACE"

# SHA256SUMS: exactly one well-formed line naming the archive that is here
IFS= read -r line < "$sums" || fail "SHA256SUMS is empty"
[ "$(wc -c < "$sums" | tr -d ' ')" -eq $((${#line} + 1)) ] || fail "SHA256SUMS is not exactly one line"
[[ "$line" =~ ^[0-9a-f]{64}\ \ frontend-[0-9]{8}-[0-9]{4}-[0-9a-f]{7}\.tar\.gz$ ]] || fail "SHA256SUMS line is malformed"
digest="${line%% *}"
named="${line#*  }"
[ "$named" = "$archive_name" ] || fail "SHA256SUMS names another archive than the one present"
if [ -n "$expected_tag" ] && [ "$named" != "$expected_tag.tar.gz" ]; then
  fail "SHA256SUMS names another tag than the expected one"
fi

# the archive: checksum, then contents (size and member limits are inspect_archive's)
[ "$(sha256_of "$archive")" = "$digest" ] || fail "checksum of the archive does not match SHA256SUMS"
if ! reason="$(inspect_archive "$archive")"; then
  fail "archive: $reason"
fi
echo "verify: OK"
