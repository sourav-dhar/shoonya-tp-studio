#!/usr/bin/env bash
# package.sh <build-dir> <tag> <out-dir>
# Writes <out-dir>/<tag>.tar.gz (reproducible: sorted ./ paths, owner 0, fixed time and modes, gzip time 0) and
# <out-dir>/SHA256SUMS (one line: "<sha256>  <tag>.tar.gz"). Exit 2: bad arguments, bad tag, missing build dir,
# a symbolic link or special file in the build (archive.py pack refuses them). Exit 1: the archive it made is not acceptable to inspect_archive.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$here/lib.sh"

die() { echo "package: $*" >&2; exit 2; }

[ "$#" -eq 3 ] || die "usage: package.sh <build-dir> <tag> <out-dir>"
build="$1"
tag="$2"
out="$3"
[[ "$tag" =~ $RELEASE_TAG_RE ]] || die "the tag must look like frontend-YYYYMMDD-HHMM-<sha7>"
[ -d "$build" ] || die "build directory not found"

mkdir -p "$out"
archive="$out/$tag.tar.gz"
rm -f -- "$archive" "$out/SHA256SUMS"
python3 -I "$here/archive.py" pack "$build" "$archive" || die "could not pack the build"
if ! reason="$(inspect_archive "$archive")"; then
  rm -f -- "$archive"
  echo "package: the archive is not acceptable: $reason" >&2
  exit 1
fi
printf '%s  %s\n' "$(sha256_of "$archive")" "$tag.tar.gz" > "$out/SHA256SUMS"
echo "package: wrote $tag.tar.gz"
