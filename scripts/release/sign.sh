#!/usr/bin/env bash
# sign.sh <out-dir> <expected-tag>
#   env RELEASE_SIGNING_KEY = the private key text; RELEASE_ALLOWED_SIGNERS = the committed allowed_signers file
#   (required whenever CI is set: a rotated secret with a stale committed key must stop here, not after publishing)
# CONTRACT FOR THE WORKFLOW (3.0-7b): <expected-tag> is computed by the signing job itself, from its own clock and the
# commit it was dispatched for (frontend-<date -u +%Y%m%d-%H%M>-<7 characters of GITHUB_SHA>), never read from the
# build job's output or from the artifact: the build job is untrusted and must not be able to choose what gets
# signed. sign.sh refuses a tag that differs from the archive's, a malformed tag, and a tag whose time is more than one
# day ahead of this machine's clock (a validly signed far-future tag would make the puller's older-tag guard refuse
# every later release). The signature is made over private copies of the archive and SHA256SUMS, which must still
# equal the files in <out-dir> afterwards.
# Signs <out-dir>/SHA256SUMS with ssh-keygen -Y sign (namespace shoonya-frontend-release) after checking that the
# directory holds exactly <tag>.tar.gz and SHA256SUMS (plus an old SHA256SUMS.sig, which is deleted: ssh-keygen
# exits 0 WITHOUT signing when a .sig already exists and stdin is not a terminal), that the tag is well formed, that
# SHA256SUMS is exactly the checksum line of the archive computed here, and that the archive is one a server may
# unpack. The private key is written only to a mode-600 file in a private temporary directory that a trap removes;
# it is never printed, and tracing is switched off. Afterwards the signature must exist, be a signature, verify
# against the key's own public half and, when RELEASE_ALLOWED_SIGNERS is set, against that file (a rotated secret with
# a stale committed public key is refused before anything is published).
# Exit 2: refused before signing. Exit 3: the key is unusable or not the committed one. Exit 1: signing failed.
set +x
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$here/lib.sh"

tmp=""
cleanup() {
  [ -z "$tmp" ] || rm -rf -- "$tmp"
}
trap cleanup EXIT

refuse() { echo "sign: $*" >&2; exit 2; }

[ "$#" -eq 2 ] || refuse "usage: sign.sh <out-dir> <expected-tag>"
out="$1"
expected_tag="$2"
[ -n "${RELEASE_SIGNING_KEY:-}" ] || refuse "RELEASE_SIGNING_KEY is empty or not set"
# A shell variable that is not exported: no command below (find, python3, ssh-keygen, verify.sh) inherits the key.
signing_key="$RELEASE_SIGNING_KEY"
unset RELEASE_SIGNING_KEY
[[ "$expected_tag" =~ $RELEASE_TAG_RE ]] || refuse "the expected tag is not well formed"
if [ -n "${CI:-}" ] && [ -z "${RELEASE_ALLOWED_SIGNERS:-}" ]; then
  refuse "RELEASE_ALLOWED_SIGNERS must be set in CI (the committed public key is checked before signing)"
fi
# the tag's own time must not be ahead of this machine's clock by more than a day
python3 -I - "$expected_tag" <<'PY' || refuse "the tag's time is not a real date or is more than a day ahead of this machine's clock"
import datetime, sys
tag = sys.argv[1]
when = datetime.datetime.strptime(tag[9:22], "%Y%m%d-%H%M").replace(tzinfo=datetime.timezone.utc)
sys.exit(0 if when <= datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1) else 1)
PY
[ -d "$out" ] || refuse "out directory not found"

# The directory: exactly <tag>.tar.gz and SHA256SUMS, plus an old SHA256SUMS.sig.
archive_name=""
have_sums=0
while IFS= read -r -d '' path; do
  name="${path##*/}"
  case "$name" in
    SHA256SUMS) have_sums=1 ;;
    SHA256SUMS.sig) ;;
    *.tar.gz)
      [ -z "$archive_name" ] || refuse "more than one archive in the out directory"
      archive_name="$name"
      ;;
    *) refuse "unexpected file in the out directory" ;;
  esac
done < <(find "$out" -mindepth 1 -maxdepth 1 -print0)
[ -n "$archive_name" ] || refuse "no archive in the out directory"
[ "$have_sums" -eq 1 ] || refuse "no SHA256SUMS in the out directory"
tag="${archive_name%.tar.gz}"
[[ "$tag" =~ $RELEASE_TAG_RE ]] || refuse "the archive name is not <tag>.tar.gz with a well-formed tag"
[ "$tag" = "$expected_tag" ] || refuse "the archive's tag is not the expected tag"
archive="$out/$archive_name"
sums="$out/SHA256SUMS"
sig="$out/SHA256SUMS.sig"
[ -f "$archive" ] && [ ! -L "$archive" ] || refuse "the archive is not a regular file"
[ -f "$sums" ] && [ ! -L "$sums" ] || refuse "SHA256SUMS is not a regular file"

# Everything below works on private copies: what is checked and signed is what is copied here, and it must still be
# what is in the out directory when the signature is done.
umask 077
tmp="$(mktemp -d "${TMPDIR:-/tmp}/release-sign.XXXXXX")"
mkdir "$tmp/work"
w_archive="$tmp/work/$archive_name"
w_sums="$tmp/work/SHA256SUMS"
w_sig="$tmp/work/SHA256SUMS.sig"
cp -- "$archive" "$w_archive"
cp -- "$sums" "$w_sums"

# SHA256SUMS must be exactly the line this script computes, not whatever the build job wrote.
cmp -s "$w_sums" <(printf '%s  %s\n' "$(sha256_of "$w_archive")" "$archive_name") || refuse "SHA256SUMS does not match the archive"
if ! reason="$(inspect_archive "$w_archive")"; then
  refuse "the archive is not acceptable: $reason"
fi

# A stale signature must not survive: ssh-keygen would keep it and still exit 0.
rm -f -- "$sig" 2>/dev/null || refuse "could not remove the old signature"
[ ! -e "$sig" ] && [ ! -L "$sig" ] || refuse "could not remove the old signature"

printf '%s\n' "$signing_key" > "$tmp/k"
chmod 600 "$tmp/k"
signing_key=""

if ! pub="$(ssh-keygen -y -f "$tmp/k" </dev/null 2>/dev/null)"; then
  echo "sign: the signing key could not be read" >&2
  exit 3
fi
key_type="$(printf '%s' "$pub" | cut -d' ' -f1)"
key_body="$(printf '%s' "$pub" | cut -d' ' -f2)"
if [ -n "${RELEASE_ALLOWED_SIGNERS:-}" ]; then
  listed=""
  [ ! -f "$RELEASE_ALLOWED_SIGNERS" ] || listed="$(grep -v '^[[:space:]]*#' "$RELEASE_ALLOWED_SIGNERS" || true)"
  if ! grep -qF -- "$key_type $key_body" <<<"$listed"; then
    echo "sign: the signing key is not listed in the committed allowed_signers file; nothing signed" >&2
    exit 3
  fi
fi

ssh_ok=1
ssh-keygen -Y sign -q -f "$tmp/k" -n "$RELEASE_NAMESPACE" "$w_sums" </dev/null >/dev/null || ssh_ok=0
fail_after_sign() {
  rm -f -- "$sig"
  echo "sign: $*" >&2
  exit 1
}
[ "$ssh_ok" -eq 1 ] || fail_after_sign "ssh-keygen failed"
[ -f "$w_sig" ] && [ ! -L "$w_sig" ] && [ -s "$w_sig" ] || fail_after_sign "no signature was written"
[ "$(head -n 1 "$w_sig")" = "-----BEGIN SSH SIGNATURE-----" ] || fail_after_sign "the signature file is not an SSH signature"
printf '%s namespaces="%s" %s %s\n' "$RELEASE_PRINCIPAL" "$RELEASE_NAMESPACE" "$key_type" "$key_body" > "$tmp/signers"
ssh-keygen -Y verify -f "$tmp/signers" -I "$RELEASE_PRINCIPAL" -n "$RELEASE_NAMESPACE" -s "$w_sig" < "$w_sums" >/dev/null 2>&1 \
  || fail_after_sign "the signature does not verify against the signing key"
cmp -s "$w_sums" "$sums" && cmp -s "$w_archive" "$archive" || fail_after_sign "the out directory changed while signing"
cp -- "$w_sig" "$sig"
if [ -n "${RELEASE_ALLOWED_SIGNERS:-}" ]; then
  bash "$here/verify.sh" "$out" "$RELEASE_ALLOWED_SIGNERS" "$tag" >/dev/null || fail_after_sign "the signature does not verify against the committed allowed_signers"
fi
echo "sign: signed $tag"
