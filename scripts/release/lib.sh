# shellcheck shell=bash disable=SC2034  # variables are used by the scripts that source this file
# Shared by package.sh, sign.sh, verify.sh (sourced, never executed).
export LC_ALL=C

RELEASE_NAMESPACE="shoonya-frontend-release"
RELEASE_PRINCIPAL="frontend-release"
RELEASE_TAG_RE='^frontend-[0-9]{8}-[0-9]{4}-[0-9a-f]{7}$'
RELEASE_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# sha256_of <file>: the hex digest, with whichever tool the machine has (GNU on Linux, shasum on a Mac).
sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -- "$1" | cut -d' ' -f1
  else
    shasum -a 256 -- "$1" | cut -d' ' -f1
  fi
}

# inspect_archive <archive>: prints the reason and returns 1 when the archive is not one a server may unpack.
inspect_archive() {
  python3 -I "$RELEASE_LIB_DIR/archive.py" inspect "$1"
}
