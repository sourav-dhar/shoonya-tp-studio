#!/usr/bin/env bash
# sign.sh <out-dir>   (env RELEASE_SIGNING_KEY = the private key text; RELEASE_ALLOWED_SIGNERS = optional file)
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

[ "$#" -eq 1 ] || refuse "usage: sign.sh <out-dir>"
out="$1"
[ -n "${RELEASE_SIGNING_KEY:-}" ] || refuse "RELEASE_SIGNING_KEY is empty or not set"
# A shell variable that is not exported: no command below (find, python3, ssh-keygen, verify.sh) inherits the key.
signing_key="$RELEASE_SIGNING_KEY"
unset RELEASE_SIGNING_KEY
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
archive="$out/$archive_name"
sums="$out/SHA256SUMS"
sig="$out/SHA256SUMS.sig"
[ -f "$archive" ] && [ ! -L "$archive" ] || refuse "the archive is not a regular file"
[ -f "$sums" ] && [ ! -L "$sums" ] || refuse "SHA256SUMS is not a regular file"

# SHA256SUMS must be exactly the line this script computes, not whatever the build job wrote.
cmp -s "$sums" <(printf '%s  %s\n' "$(sha256_of "$archive")" "$archive_name") || refuse "SHA256SUMS does not match the archive"
if ! reason="$(inspect_archive "$archive")"; then
  refuse "the archive is not acceptable: $reason"
fi

# A stale signature must not survive: ssh-keygen would keep it and still exit 0.
rm -f -- "$sig" 2>/dev/null || refuse "could not remove the old signature"
[ ! -e "$sig" ] && [ ! -L "$sig" ] || refuse "could not remove the old signature"

umask 077
tmp="$(mktemp -d "${TMPDIR:-/tmp}/release-sign.XXXXXX")"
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
ssh-keygen -Y sign -q -f "$tmp/k" -n "$RELEASE_NAMESPACE" "$sums" </dev/null >/dev/null || ssh_ok=0
fail_after_sign() {
  rm -f -- "$sig"
  echo "sign: $*" >&2
  exit 1
}
[ "$ssh_ok" -eq 1 ] || fail_after_sign "ssh-keygen failed"
[ -f "$sig" ] && [ ! -L "$sig" ] && [ -s "$sig" ] || fail_after_sign "no signature was written"
[ "$(head -n 1 "$sig")" = "-----BEGIN SSH SIGNATURE-----" ] || fail_after_sign "the signature file is not an SSH signature"
printf '%s namespaces="%s" %s %s\n' "$RELEASE_PRINCIPAL" "$RELEASE_NAMESPACE" "$key_type" "$key_body" > "$tmp/signers"
ssh-keygen -Y verify -f "$tmp/signers" -I "$RELEASE_PRINCIPAL" -n "$RELEASE_NAMESPACE" -s "$sig" < "$sums" >/dev/null 2>&1 \
  || fail_after_sign "the signature does not verify against the signing key"
if [ -n "${RELEASE_ALLOWED_SIGNERS:-}" ]; then
  bash "$here/verify.sh" "$out" "$RELEASE_ALLOWED_SIGNERS" "$tag" >/dev/null || fail_after_sign "the signature does not verify against the committed allowed_signers"
fi
echo "sign: signed $tag"
