#!/usr/bin/env bash
# Tests of scripts/release/{package,sign,verify,check-build}.sh. No network, no Docker. Every case runs in a fresh
# temporary directory with throwaway ed25519 keys generated there (never a real key); bash 3.2 compatible.
#   npm run test:release
# The last line is "PASS <passed>/<total>"; the exit code is 1 when any case failed (failed cases are named above it).
# Needs bash, python3, ssh-keygen and sha256sum or shasum (all present on the CI runner and on a Mac).
# shellcheck disable=SC2030,SC2031  # env changes live in subshells on purpose
set -u

HERE="$(cd "$(dirname "$0")" && pwd)"
REL="$HERE"
ORIGIN="https://api.example.invalid"
NS="shoonya-frontend-release"
PRINCIPAL="frontend-release"
TAG="frontend-20261219-1200-abc1234"
TAG2="frontend-20261220-0900-def5678"
REAL_SSH_KEYGEN="$(command -v ssh-keygen)"
BASE_TMP="$(mktemp -d)"
trap 'rm -rf "$BASE_TMP"' EXIT

PASSED=0
TOTAL=0
FAILED_NAMES=""
RC=0
OUT=""

# --- helpers -----------------------------------------------------------------------------------------------------

# run <command...>: sets RC and OUT (stdout and stderr together) without failing the case.
run() { OUT="$("$@" 2>&1)"; RC=$?; }

# chk <label> <command...>: marks the case failed (and says why) when the command exits non-zero.
chk() {
  local label="$1"
  shift
  if ! "$@" >/dev/null 2>&1; then
    echo "    not ok: $label (rc=$RC out=${OUT:0:300})"
    : > "$T/FAILED"
  fi
}

# Throwaway keys k1 and k2 plus allowed_signers files for each, in the committed format.
keys() {
  "$REAL_SSH_KEYGEN" -q -t ed25519 -N "" -f "$T/k1" </dev/null
  "$REAL_SSH_KEYGEN" -q -t ed25519 -N "" -f "$T/k2" </dev/null
  printf '%s namespaces="%s" %s\n' "$PRINCIPAL" "$NS" "$(cut -d' ' -f1,2 "$T/k1.pub")" > "$T/allowed"
  printf '%s namespaces="%s" %s\n' "$PRINCIPAL" "$NS" "$(cut -d' ' -f1,2 "$T/k2.pub")" > "$T/allowed2"
}

# A fake production build: index.html (500+ bytes) with the root element, title and main script tag, the main file
# (1.1 MB, with the API origin inside), a lazy chunk, a stylesheet and asset-manifest.json listing them.
mkbuild() {
  local d="$1" origin="${2-$ORIGIN}"
  mkdir -p "$d/static/js" "$d/static/css"
  {
    printf '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shoonya TP Studio</title></head>'
    printf '<body><div id="root" style="height: 100%%;"></div><script defer="defer" src="/static/js/main.abc1234.js"></script>'
    printf '<!-- '
    head -c 600 /dev/zero | tr '\0' x
    printf ' --></body></html>\n'
  } > "$d/index.html"
  {
    [ -n "$origin" ] && printf 'var api="%s";' "$origin"
    head -c 1100000 /dev/zero | tr '\0' a
  } > "$d/static/js/main.abc1234.js"
  printf 'var lazy=1;' > "$d/static/js/321.def5678.chunk.js"
  printf 'body{margin:0}' > "$d/static/css/main.aaa1111.css"
  cat > "$d/asset-manifest.json" <<'JSON'
{
  "files": {
    "main.js": "/static/js/main.abc1234.js",
    "main.css": "/static/css/main.aaa1111.css",
    "321.chunk.js": "/static/js/321.def5678.chunk.js",
    "index.html": "/index.html"
  },
  "entrypoints": ["static/css/main.aaa1111.css", "static/js/main.abc1234.js"]
}
JSON
}

# release <out-dir> [tag] [key-file-name]: package the case's fake build and sign it (key k1 by default).
release() {
  local out="$1" tag="${2:-$TAG}" key="${3:-k1}"
  [ -d "$T/build" ] || mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$tag" "$out" >/dev/null 2>&1 || return 1
  RELEASE_SIGNING_KEY="$(cat "$T/$key")" bash "$REL/sign.sh" "$out" >/dev/null 2>&1
}

# manual_sign <out-dir> <key-file-name> [namespace]: what an attacker holding a key could do by hand.
manual_sign() {
  rm -f "$1/SHA256SUMS.sig"
  "$REAL_SSH_KEYGEN" -q -Y sign -f "$T/$2" -n "${3:-$NS}" "$1/SHA256SUMS" </dev/null
}

sha_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }

# evil_release <out-dir> <python-snippet>: an archive built by hand (the snippet receives `t`, a TarFile and `io`,
# `tarfile`), whose SHA256SUMS is correct and which is signed with the trusted key k1 by hand (a stolen key or a
# compromised builder): the verifier must still refuse the contents.
evil_release() {
  local out="$1" snippet="$2"
  mkdir -p "$out"
  python3 -I - "$out/$TAG.tar.gz" "$snippet" <<'PY'
import gzip, io, os, sys, tarfile
path, snippet = sys.argv[1], sys.argv[2]
fmt = getattr(tarfile, os.environ.get("EVIL_FORMAT", "GNU_FORMAT"))
global_pax = {"path": os.environ["EVIL_GLOBAL_PATH"]} if os.environ.get("EVIL_GLOBAL_PATH") else None
with gzip.GzipFile(path, "wb", compresslevel=9, mtime=0) as gz:
    with tarfile.open(fileobj=gz, mode="w", format=fmt, pax_headers=global_pax) as t:
        exec(snippet)
    exec(os.environ.get("EVIL_AFTER", ""))
PY
  printf '%s  %s\n' "$(sha_of "$out/$TAG.tar.gz")" "$TAG.tar.gz" > "$out/SHA256SUMS"
  manual_sign "$out" k1
}

# add_file: inside an evil_release snippet, add a regular file member with the given name and content.
PY_ADD='
def add(name, data=b"x", typ=tarfile.REGTYPE, linkname=""):
    i = tarfile.TarInfo(name)
    i.type = typ
    i.linkname = linkname
    i.mode = 0o644
    i.size = len(data) if typ == tarfile.REGTYPE else 0
    t.addfile(i, io.BytesIO(data) if typ == tarfile.REGTYPE else None)
'

# fake_ssh_keygen <mode>: a stand-in first on PATH. "nosig" exits 0 without signing; "junk" exits 0 after writing a
# junk signature file; everything that is not `-Y sign` goes to the real ssh-keygen.
fake_ssh_keygen() {
  mkdir -p "$T/fakebin"
  cat > "$T/fakebin/ssh-keygen" <<EOF
#!/bin/sh
case " \$* " in
  *" -Y sign "*)
    if [ "$1" = junk ]; then
      for last in "\$@"; do :; done
      echo junk > "\$last.sig"
    fi
    exit 0 ;;
esac
exec "$REAL_SSH_KEYGEN" "\$@"
EOF
  chmod +x "$T/fakebin/ssh-keygen"
}

# --- cases: package, sign, verify -------------------------------------------------------------------------------

case_roundtrip() {
  keys
  mkbuild "$T/build"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/out"
  chk "package exits 0" [ "$RC" -eq 0 ]
  chk "the two files exist" test -f "$T/out/$TAG.tar.gz" -a -f "$T/out/SHA256SUMS"
  RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 0" [ "$RC" -eq 0 ]
  chk "verify prints verify: OK" [ "$OUT" = "verify: OK" ]
  run bash "$REL/verify.sh" "$T/out" "$T/allowed" "$TAG"
  chk "verify with the expected tag" [ "$RC" -eq 0 ]
}

case_tampered_archive() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  python3 -I - "$T/out/$TAG.tar.gz" <<'PY'
import sys
p = sys.argv[1]
b = bytearray(open(p, "rb").read())
b[len(b) // 2] ^= 1
open(p, "wb").write(bytes(b))
PY
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_wrong_key() {
  keys
  release "$T/out" "$TAG" k2 || { echo "    release failed"; : > "$T/FAILED"; return; }
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed2"
  chk "the same release verifies with the matching key (control)" [ "$RC" -eq 0 ]
}

case_edited_sums() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  printf '%s  %s\n' "$(printf x | python3 -I -c 'import hashlib,sys;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')" "$TAG2.tar.gz" >> "$T/out/SHA256SUMS"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_other_namespace() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  manual_sign "$T/out" k1 other
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify exits 1" [ "$RC" -eq 1 ]
  chk "verify says FAILED" grep -q '^verify: FAILED' <<<"$OUT"
}

case_archive_shape() {
  keys
  mkbuild "$T/build"
  mkdir -p "$T/build/empty-dir"
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  run python3 -I - "$T/out/$TAG.tar.gz" <<'PY'
import sys, tarfile
names = []
with tarfile.open(sys.argv[1], "r:gz") as t:
    for m in t:
        names.append(m.name)
        assert m.isreg() or m.isdir(), (m.name, m.type)
        assert m.uid == 0 and m.gid == 0 and m.uname == "" and m.gname == "", (m.name, m.uid, m.gid)
        assert m.name == "." or m.name.startswith("./"), m.name
        assert ".." not in m.name.split("/"), m.name
        assert m.mtime == 1767225600, (m.name, m.mtime)
        assert m.mode in (0o644, 0o755), (m.name, oct(m.mode))
assert names == sorted(names), "members are not sorted"
assert "./index.html" in names and "./static/js/main.abc1234.js" in names and "./empty-dir" in names, names
PY
  chk "only ./ paths, files and directories, owner 0, fixed mtime and modes, sorted" [ "$RC" -eq 0 ]
  chk "GNU tar reads it" tar -tzf "$T/out/$TAG.tar.gz"
}

case_reproducible() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/o1" >/dev/null 2>&1
  sleep 2 # a gzip header that carried the time would differ now
  # same content, another path, another creation order and other mtimes and file modes
  mkdir -p "$T/copy"
  (cd "$T/build" && find . -type f | sort -r | while read -r f; do mkdir -p "$T/copy/$(dirname "$f")"; cp "$f" "$T/copy/$f"; done)
  touch -t 202001010000 "$T/copy/index.html"
  chmod 600 "$T/copy/index.html"
  bash "$REL/package.sh" "$T/copy" "$TAG" "$T/o2" >/dev/null 2>&1
  chk "both packages exist" test -f "$T/o1/$TAG.tar.gz" -a -f "$T/o2/$TAG.tar.gz"
  chk "the archives have the same sha256" [ "$(sha_of "$T/o1/$TAG.tar.gz")" = "$(sha_of "$T/o2/$TAG.tar.gz")" ]
  chk "the checksum files are identical" cmp -s "$T/o1/SHA256SUMS" "$T/o2/SHA256SUMS"
}

case_stale_sig_replaced() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  echo "junk from an earlier run" > "$T/out/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the junk signature is gone" bash -c "! grep -q junk '$T/out/SHA256SUMS.sig'"
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "verify passes" [ "$RC" -eq 0 ]
}

case_sign_empty_key() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="" run bash "$REL/sign.sh" "$T/out"
  chk "empty key: exit 2" [ "$RC" -eq 2 ]
  chk "empty key: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  (unset RELEASE_SIGNING_KEY; run bash "$REL/sign.sh" "$T/out"; [ "$RC" -eq 2 ] && [ ! -e "$T/out/SHA256SUMS.sig" ]) || { echo "    not ok: unset key"; : > "$T/FAILED"; }
}

case_sign_refuses_layout() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/nope"
  chk "a missing out dir: exit 2" [ "$RC" -eq 2 ]
  cp "$T/out/$TAG.tar.gz" "$T/out/$TAG2.tar.gz"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "two archives: exit 2" [ "$RC" -eq 2 ]
  rm "$T/out/$TAG2.tar.gz"
  echo x > "$T/out/x.txt"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "an extra file: exit 2" [ "$RC" -eq 2 ]
  chk "an extra file: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  rm "$T/out/x.txt"
  mv "$T/out/$TAG.tar.gz" "$T/out/frontend-latest.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/out/frontend-latest.tar.gz")" "frontend-latest.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "a bad tag: exit 2" [ "$RC" -eq 2 ]
  chk "a bad tag: no signature" test ! -e "$T/out/SHA256SUMS.sig"
  mv "$T/out/frontend-latest.tar.gz" "$T/out/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/out/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/out/SHA256SUMS"
  ln -s "$T/k1" "$T/out/SHA256SUMS.sig"
  # a symbolic link in the place of the signature is replaced, never followed (the key file stays intact)
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "a symlink as .sig: the key file is untouched" grep -q 'BEGIN OPENSSH PRIVATE KEY' "$T/k1"
  chk "a symlink as .sig: replaced by a real signature" bash -c "[ ! -L '$T/out/SHA256SUMS.sig' ] && grep -q 'BEGIN SSH SIGNATURE' '$T/out/SHA256SUMS.sig'"
  # a symbolic link as the archive is refused
  rm -f "$T/out/SHA256SUMS.sig"
  mv "$T/out/$TAG.tar.gz" "$T/real.tar.gz"
  ln -s "$T/real.tar.gz" "$T/out/$TAG.tar.gz"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "a symlink as the archive: exit 2" [ "$RC" -eq 2 ]
}

case_sign_sums_mismatch() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  printf '%s  %s\n' "$(printf evil | python3 -I -c 'import hashlib,sys;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')" "$TAG.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "exit 2" [ "$RC" -eq 2 ]
  chk "no signature" test ! -e "$T/out/SHA256SUMS.sig"
  # a SHA256SUMS naming another tag's archive is refused as well
  printf '%s  %s\n' "$(sha_of "$T/out/$TAG.tar.gz")" "$TAG2.tar.gz" > "$T/out/SHA256SUMS"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "another name: exit 2" [ "$RC" -eq 2 ]
  chk "another name: no signature" test ! -e "$T/out/SHA256SUMS.sig"
}

case_key_not_on_disk() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  local mid
  mid="$(grep -v -- '-----' "$T/k1" | sed -n 3p)"
  chk "the probe line is long enough to be unique" [ "${#mid}" -ge 40 ]
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the key is not in sign's output" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
  chk "the key is not in the out dir" bash -c "! grep -rqF -- '$mid' '$T/out'"
  chk "the temporary directory holds nothing" bash -c "[ -z \"\$(ls -A '$T/tmp')\" ]"
  # the same after a failing run (the signature step is replaced by one that signs nothing)
  fake_ssh_keygen junk
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "a failing run exits non-zero" [ "$RC" -ne 0 ]
  chk "the key is not in the failing run's output" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
  chk "the temporary directory is empty after a failing run" bash -c "[ -z \"\$(ls -A '$T/tmp')\" ]"
  # tracing is off even when the caller turned it on (a trace would print the key)
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash -x "$REL/sign.sh" "$T/out"
  chk "bash -x does not leak the key" bash -c "! grep -qF -- '$mid' <<<\"\$1\"" _ "$OUT"
}

case_sign_nosig() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  fake_ssh_keygen nosig
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "ssh-keygen exits 0 without signing: sign fails" [ "$RC" -ne 0 ]
  chk "no signature left" test ! -e "$T/out/SHA256SUMS.sig"
  fake_ssh_keygen junk
  PATH="$T/fakebin:$PATH" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "ssh-keygen exits 0 with a junk signature: sign fails" [ "$RC" -ne 0 ]
  chk "no junk signature left" test ! -e "$T/out/SHA256SUMS.sig"
}

case_sign_stale_committed_key() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  # the secret holds k1 but the committed allowed_signers lists only k2 (a rotated secret, a stale public key)
  RELEASE_ALLOWED_SIGNERS="$T/allowed2" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "exit non-zero" [ "$RC" -ne 0 ]
  chk "no signature left" test ! -e "$T/out/SHA256SUMS.sig"
  RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "control: the listed key signs" [ "$RC" -eq 0 ]
}

case_sign_bad_key_text() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  RELEASE_SIGNING_KEY="not a key" run bash "$REL/sign.sh" "$T/out"
  chk "garbage key: exit non-zero" [ "$RC" -ne 0 ]
  chk "garbage key: no signature" test ! -e "$T/out/SHA256SUMS.sig"
}

case_package_refusals() {
  keys
  mkbuild "$T/build"
  run bash "$REL/package.sh" "$T/build" "frontend-latest" "$T/o"
  chk "a bad tag: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/package.sh" "$T/nope" "$TAG" "$T/o"
  chk "a missing build dir: exit 2" [ "$RC" -eq 2 ]
  run bash "$REL/package.sh" "$T/build" "$TAG"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
  ln -s /etc/hosts "$T/build/static/evil-link"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a symlink in the build: exit 2" [ "$RC" -eq 2 ]
  chk "a symlink in the build: no archive" test ! -e "$T/o/$TAG.tar.gz"
  rm "$T/build/static/evil-link"
  mkfifo "$T/build/static/fifo"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a special file in the build: exit 2" [ "$RC" -eq 2 ]
  rm "$T/build/static/fifo"
  mkdir -p "$T/elsewhere"
  ln -s "$T/elsewhere" "$T/build/static/dirlink"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a symlink to a directory in the build: exit 2" [ "$RC" -eq 2 ]
  rm "$T/build/static/dirlink"
  mv "$T/build/index.html" "$T/index.html.away"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a build without index.html: exit 1" [ "$RC" -eq 1 ]
  chk "a build without index.html: no archive left" test ! -e "$T/o/$TAG.tar.gz"
  mv "$T/index.html.away" "$T/build/index.html"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "control: the clean build packages" [ "$RC" -eq 0 ]
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "a second package into the same dir replaces the first (exit 0)" [ "$RC" -eq 0 ]
  # a symbolic link left in the out dir is replaced, never written through
  rm -rf "$T/o"
  mkdir -p "$T/o"
  echo precious > "$T/victim1"
  echo precious > "$T/victim2"
  ln -s "$T/victim1" "$T/o/$TAG.tar.gz"
  ln -s "$T/victim2" "$T/o/SHA256SUMS"
  run bash "$REL/package.sh" "$T/build" "$TAG" "$T/o"
  chk "symlinks in the out dir: exit 0" [ "$RC" -eq 0 ]
  chk "symlinks in the out dir: the targets are untouched" bash -c "[ \"\$(cat '$T/victim1')\" = precious ] && [ \"\$(cat '$T/victim2')\" = precious ]"
  chk "symlinks in the out dir: replaced by regular files" bash -c "[ ! -L '$T/o/$TAG.tar.gz' ] && [ ! -L '$T/o/SHA256SUMS' ]"
}

case_replay() {
  keys
  mkbuild "$T/build"
  release "$T/old" "$TAG" || { echo "    release failed"; : > "$T/FAILED"; return; }
  printf 'a newer, different bundle' > "$T/build/static/js/new.js"
  release "$T/new" "$TAG2" || { echo "    release failed"; : > "$T/FAILED"; return; }
  run bash "$REL/verify.sh" "$T/new" "$T/allowed" "$TAG2"
  chk "control: the new release verifies as the new tag" [ "$RC" -eq 0 ]
  # 1. the old, genuinely signed checksum file and signature next to the new archive
  mkdir -p "$T/r1"
  cp "$T/new/$TAG2.tar.gz" "$T/r1/"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r1/"
  run bash "$REL/verify.sh" "$T/r1" "$T/allowed"
  chk "old signed sums with the new archive: refused" [ "$RC" -eq 1 ]
  # 2. the new archive renamed to the old name under the old signed sums
  mkdir -p "$T/r2"
  cp "$T/new/$TAG2.tar.gz" "$T/r2/$TAG.tar.gz"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r2/"
  run bash "$REL/verify.sh" "$T/r2" "$T/allowed"
  chk "old signed sums with another archive under the old name: refused" [ "$RC" -eq 1 ]
  # 2b. the old archive, byte for byte, renamed to the new tag under the old signed sums and signature
  mkdir -p "$T/r3"
  cp "$T/old/$TAG.tar.gz" "$T/r3/$TAG2.tar.gz"
  cp "$T/old/SHA256SUMS" "$T/old/SHA256SUMS.sig" "$T/r3/"
  run bash "$REL/verify.sh" "$T/r3" "$T/allowed"
  chk "the old archive renamed to a new tag: refused" [ "$RC" -eq 1 ]
  # 3. the whole old release presented where the new one was expected
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "$TAG2"
  chk "a complete old release when the new tag is expected: refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "$TAG"
  chk "control: the old release as its own tag" [ "$RC" -eq 0 ]
  run bash "$REL/verify.sh" "$T/old" "$T/allowed" "frontend-latest"
  chk "a malformed expected tag: exit 2" [ "$RC" -eq 2 ]
}

case_verify_layout() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  cp -R "$T/out" "$T/a"
  rm "$T/a/SHA256SUMS.sig"
  run bash "$REL/verify.sh" "$T/a" "$T/allowed"
  chk "no signature file: refused" [ "$RC" -eq 1 ]
  : > "$T/a/SHA256SUMS.sig"
  run bash "$REL/verify.sh" "$T/a" "$T/allowed"
  chk "an empty signature file: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/b"
  echo "not part of the release" > "$T/b/install.sh"
  run bash "$REL/verify.sh" "$T/b" "$T/allowed"
  chk "an extra unsigned file: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/c"
  rm "$T/c/$TAG.tar.gz"
  run bash "$REL/verify.sh" "$T/c" "$T/allowed"
  chk "the named archive is missing: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/d"
  mv "$T/d/$TAG.tar.gz" "$T/real.tgz"
  ln -s "$T/real.tgz" "$T/d/$TAG.tar.gz"
  run bash "$REL/verify.sh" "$T/d" "$T/allowed"
  chk "a symlink as the archive: refused" [ "$RC" -eq 1 ]
  cp -R "$T/out" "$T/e"
  cp "$T/out/$TAG.tar.gz" "$T/e/$TAG2.tar.gz"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "two archives: refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/out" "$T/nope"
  chk "a missing allowed_signers file: refused" [ "$RC" -ne 0 ]
  printf '# only a comment\n' > "$T/empty-allowed"
  run bash "$REL/verify.sh" "$T/out" "$T/empty-allowed"
  chk "an allowed_signers file with no key (the committed placeholder): refused" [ "$RC" -eq 1 ]
  run bash "$REL/verify.sh" "$T/out"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
}

case_verify_sums_format() {
  keys
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  local sum
  sum="$(sha_of "$T/out/$TAG.tar.gz")"
  try() { # <label> <content of SHA256SUMS>: re-signed by the trusted key; verify must refuse
    printf '%b' "$2" > "$T/out/SHA256SUMS"
    manual_sign "$T/out" k1
    run bash "$REL/verify.sh" "$T/out" "$T/allowed"
    chk "$1" [ "$RC" -eq 1 ]
  }
  try "two lines" "$sum  $TAG.tar.gz\n$sum  $TAG.tar.gz\n"
  try "a ./ prefix in the name" "$sum  ./$TAG.tar.gz\n"
  try "a directory in the name" "$sum  ../$TAG.tar.gz\n"
  try "an upper-case digest" "$(printf '%s' "$sum" | tr a-f A-F)  $TAG.tar.gz\n"
  try "a single-space separator" "$sum $TAG.tar.gz\n"
  try "a binary-mode marker" "$sum *$TAG.tar.gz\n"
  try "a short digest" "${sum:0:63}  $TAG.tar.gz\n"
  try "a bad tag in the name" "$sum  frontend-latest.tar.gz\n"
  try "a CRLF line ending" "$sum  $TAG.tar.gz\r\n"
  try "an empty file" ""
  printf '%b' "$sum  $TAG.tar.gz\n" > "$T/out/SHA256SUMS"
  manual_sign "$T/out" k1
  run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "control: the well-formed line verifies" [ "$RC" -eq 0 ]
}

case_verify_archive_members() {
  keys
  try() { # <label> <snippet that adds members>
    rm -rf "$T/e"
    evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
$2"
    run bash "$REL/verify.sh" "$T/e" "$T/allowed"
    chk "$1" [ "$RC" -eq 1 ]
    chk "$1 (says so)" grep -q '^verify: FAILED' <<<"$OUT"
  }
  try "a path-traversal member (../)" 'add("./ok.txt"); add("../evil.txt")'
  try "a path-traversal member inside a path" 'add("./a/../../evil.txt")'
  try "an absolute path" 'add("/etc/evil.txt")'
  try "a member that does not start with ./" 'add("index.html")'
  try "a symlink member" 'add("./link", typ=tarfile.SYMTYPE, linkname="/etc/passwd")'
  try "a hard link member" 'add("./a.txt"); add("./b.txt", typ=tarfile.LNKTYPE, linkname="./a.txt")'
  try "a device member" 'add("./dev", typ=tarfile.CHRTYPE)'
  try "a fifo member" 'add("./fifo", typ=tarfile.FIFOTYPE)'
  try "a backslash in a name" 'add("./a\\b.txt")'
  try "a member owned by another user" 'i = tarfile.TarInfo("./owned.txt"); i.uid = 1000; t.addfile(i, None)'
  try "a setuid mode" 'i = tarfile.TarInfo("./suid"); i.mode = 0o4755; t.addfile(i, None)'
  try "a file used as a directory" 'add("./a"); add("./a/b")'
  try "a duplicate member" 'add("./dup.txt"); add("./dup.txt")'
  try "a member with a bad setgid mode" 'i = tarfile.TarInfo("./sgid"); i.mode = 0o2755; t.addfile(i, None)'
  try "a group-writable mode" 'i = tarfile.TarInfo("./gw"); i.mode = 0o664; t.addfile(i, None)'
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./other.txt')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an archive without ./index.html" [ "$RC" -eq 1 ]
  # the control: a clean hand-made archive passes, so the refusals above are about the member
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "control: a clean hand-made archive verifies" [ "$RC" -eq 0 ]
}

case_verify_not_a_tar() {
  keys
  rm -rf "$T/e"
  mkdir -p "$T/e"
  echo "this is not gzip" > "$T/e/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a file that is not a gzip tar: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  mkdir -p "$T/e"
  python3 -I -c "import gzip,sys; gzip.GzipFile(sys.argv[1],'wb',mtime=0).write(b'x'*5000)" "$T/e/$TAG.tar.gz"
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a gzip that is not a tar: refused" [ "$RC" -eq 1 ]
}

case_verify_size_limits() {
  keys
  # a small bundle packaged normally, then limits lowered through the environment to cross them with small files
  mkbuild "$T/build"
  release "$T/out" || { echo "    release failed"; : > "$T/FAILED"; return; }
  RELEASE_MAX_UNPACKED_BYTES=1000000 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "unpacked size over the limit (zip bomb): refused" [ "$RC" -eq 1 ]
  chk "unpacked size: the reason names the limit" grep -qi 'unpacked' <<<"$OUT"
  RELEASE_MAX_ARCHIVE_BYTES=1000 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "archive size over the limit: refused" [ "$RC" -eq 1 ]
  RELEASE_MAX_MEMBERS=3 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "member count over the limit: refused" [ "$RC" -eq 1 ]
  RELEASE_MAX_UNPACKED_BYTES=100000000 RELEASE_MAX_ARCHIVE_BYTES=100000000 RELEASE_MAX_MEMBERS=100 run bash "$REL/verify.sh" "$T/out" "$T/allowed"
  chk "control: limits above the bundle pass" [ "$RC" -eq 0 ]
  # a real bomb: 60 MB of zeros that compress to a few KB, with the default limit lowered to 20 MB; the verifier
  # must stop counting at the limit, not unpack everything
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./big.bin', b'\\0' * 60000000)"
  RELEASE_MAX_UNPACKED_BYTES=20000000 run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a compressed bomb: refused" [ "$RC" -eq 1 ]
  # sign refuses it as well, before signing
  mkdir -p "$T/f"
  cp "$T/e/$TAG.tar.gz" "$T/f/"
  printf '%s  %s\n' "$(sha_of "$T/f/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/f/SHA256SUMS"
  RELEASE_MAX_UNPACKED_BYTES=20000000 RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/f"
  chk "sign refuses the bomb: exit 2" [ "$RC" -eq 2 ]
  chk "sign refuses the bomb: no signature" test ! -e "$T/f/SHA256SUMS.sig"
}

case_sign_refuses_unsafe_archive() {
  keys
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./ok.txt'); add('../evil.txt')"
  rm -f "$T/e/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/e"
  chk "a path-traversal member: sign exits 2" [ "$RC" -eq 2 ]
  chk "a path-traversal member: no signature" test ! -e "$T/e/SHA256SUMS.sig"
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./link', typ=tarfile.SYMTYPE, linkname='/etc/passwd')"
  rm -f "$T/e/SHA256SUMS.sig"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/e"
  chk "a symlink member: sign exits 2" [ "$RC" -eq 2 ]
}

case_verify_parser_differentials() {
  keys
  local index="add('./index.html', b'<html></html>')"
  rm -rf "$T/e"
  # a global PAX header: tarfile applies its path to later members, bsdtar and GNU tar do not
  EVIL_FORMAT=PAX_FORMAT EVIL_GLOBAL_PATH="./index.html" evil_release "$T/e" "$PY_ADD
add('./../../evil')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a global PAX path header: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_FORMAT=PAX_FORMAT evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./harmless.txt'); i.pax_headers = {'path': './../../evil'}; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a per-member PAX path header: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_FORMAT=PAX_FORMAT evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./sparse.bin'); i.pax_headers = {'GNU.sparse.realsize': '10000000000000'}; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a PAX sparse record: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('./o.txt'); i.uname = 'www-data'; t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an owner name other than root: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
i = tarfile.TarInfo('.'); t.addfile(i, None)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "the root entry as a file: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
for n in range(2):
    i = tarfile.TarInfo('.'); i.type = tarfile.DIRTYPE; i.mode = 0o755; t.addfile(i)"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "the root entry twice: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index
add('./a/b'); add('./a')"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a file that replaces an implicit directory: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  EVIL_AFTER='gz.write(b"x" * 600)' evil_release "$T/e" "$PY_ADD
$index"
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "data after the tar end marker: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  python3 -I - "$T/e/$TAG.tar.gz" <<'PY'
import gzip, io, sys, tarfile
p = sys.argv[1]
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w") as t:
    i = tarfile.TarInfo("./../../evil"); i.size = 1; t.addfile(i, io.BytesIO(b"x"))
with open(p, "ab") as f:
    f.write(gzip.compress(buf.getvalue()))
PY
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a second gzip member: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  printf 'trailing garbage' >> "$T/e/$TAG.tar.gz"
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "trailing garbage after the gzip stream: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
$index"
  python3 -I -c "import sys; b = open(sys.argv[1], 'rb').read(); open(sys.argv[1], 'wb').write(b[:-4])" "$T/e/$TAG.tar.gz"
  resign_current
  run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a gzip stream with its length trailer cut off: refused" [ "$RC" -eq 1 ]
}

# resign_current: after a hand edit of $T/e's archive, write its SHA256SUMS and sign it with the trusted key.
resign_current() {
  printf '%s  %s\n' "$(sha_of "$T/e/$TAG.tar.gz")" "$TAG.tar.gz" > "$T/e/SHA256SUMS"
  manual_sign "$T/e" k1
}

case_limits_only_lower() {
  keys
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')
for n in range(20001):
    add('./f%d' % n, b'')"
  RELEASE_MAX_MEMBERS=99999999 run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "an environment value cannot raise the member limit: refused" [ "$RC" -eq 1 ]
  rm -rf "$T/e"
  evil_release "$T/e" "$PY_ADD
add('./index.html', b'<html></html>')"
  RELEASE_MAX_MEMBERS="²" run bash "$REL/verify.sh" "$T/e" "$T/allowed"
  chk "a non-ASCII digit in a limit is ignored, not a crash: verifies" [ "$RC" -eq 0 ]
}

case_sign_sig_directory() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  mkdir "$T/out/SHA256SUMS.sig"
  touch "$T/out/SHA256SUMS.sig/x"
  RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "a directory named SHA256SUMS.sig: exit 2" [ "$RC" -eq 2 ]
  chk "a reason is printed" grep -q 'old signature' <<<"$OUT"
}

case_sign_key_not_inherited() {
  keys
  mkbuild "$T/build"
  bash "$REL/package.sh" "$T/build" "$TAG" "$T/out" >/dev/null 2>&1
  # a stand-in python3 that records whether the signing key is in its environment
  mkdir -p "$T/fakebin"
  local real_py
  real_py="$(command -v python3)"
  printf '#!/bin/sh\n[ -z "${RELEASE_SIGNING_KEY:-}" ] || echo inherited >> "%s/inherited"\nexec "%s" "$@"\n' "$T" "$real_py" > "$T/fakebin/python3"
  chmod +x "$T/fakebin/python3"
  PATH="$T/fakebin:$PATH" RELEASE_ALLOWED_SIGNERS="$T/allowed" RELEASE_SIGNING_KEY="$(cat "$T/k1")" run bash "$REL/sign.sh" "$T/out"
  chk "sign exits 0" [ "$RC" -eq 0 ]
  chk "the nested verify and inspect do not inherit the key" test ! -e "$T/inherited"
}

# --- cases: check-build -----------------------------------------------------------------------------------------

case_check_build_ok() {
  mkbuild "$T/build"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "exit 0" [ "$RC" -eq 0 ]
  chk "prints check-build: OK" [ "$OUT" = "check-build: OK" ]
}

case_check_build_refusals() {
  # each sub-check starts from a good build and breaks exactly one thing
  one() { # <label> <break-command> [origin]
    rm -rf "$T/build"
    mkbuild "$T/build"
    (cd "$T/build" && eval "$2")
    run bash "$REL/check-build.sh" "$T/build" "${3-$ORIGIN}"
    chk "$1: exit 1" [ "$RC" -eq 1 ]
    chk "$1: says FAILED" grep -q '^check-build: FAILED' <<<"$OUT"
  }
  one "no root marker" "sed 's/id=\"root\"/id=\"app\"/' index.html > i && mv i index.html"
  one "no title" "sed 's/<title>Shoonya TP Studio<\\/title>/<title>x<\\/title>/' index.html > i && mv i index.html"
  one "no main script tag" "sed 's/main\\./other./' index.html > i && mv i index.html"
  one "main script file missing" "rm static/js/main.abc1234.js"
  one "index.html under 500 bytes" "printf '<title>Shoonya TP Studio</title><div id=\"root\"></div><script src=\"/static/js/main.abc1234.js\"></script>' > index.html"
  one "no index.html" "rm index.html"
  one "no asset manifest" "rm asset-manifest.json"
  one "an unparsable asset manifest" "echo '{not json' > asset-manifest.json"
  one "a manifest entry that does not exist" "rm static/css/main.aaa1111.css"
  one "an empty manifest" "echo '{\"files\": {}}' > asset-manifest.json"
  one "a manifest path that climbs out of the build" "echo x > ../outside.txt && echo '{\"files\": {\"x\": \"/../outside.txt\"}}' > asset-manifest.json"
  one "a source map" "echo '{}' > static/js/main.abc1234.js.map"
  one "a source map in a sub-directory" "mkdir -p static/media && echo '{}' > static/media/a.css.map"
  one "the API origin is missing from the bundle" "true" "https://other.example.invalid"
  one "an http:// origin" "true" "http://api.example.invalid"
  one "an empty origin" "true" ""
  one "an origin with a path" "true" "https://api.example.invalid/v1"
  one "an origin with a port" "true" "https://api.example.invalid:8443"
  one "an origin that is only the start of another host name" "sed 's#https://api.example.invalid#https://api.example.invalid.evil.example#' static/js/main.abc1234.js > m && mv m static/js/main.abc1234.js"
  one "an origin with a space" "true" "https://api.example .invalid"
  one "total size under 1 MB" "printf 'var api=\"$ORIGIN\";' > static/js/main.abc1234.js"
  one "total size over 200 MB" "head -c 205000000 /dev/zero > static/blob.bin"
  # a build whose bundle talks to localhost is refused: the origin is not in it
  rm -rf "$T/build"
  mkbuild "$T/build" "http://localhost:8000"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a bundle that fell back to localhost: exit 1" [ "$RC" -eq 1 ]
  run bash "$REL/check-build.sh" "$T/nope" "$ORIGIN"
  chk "a missing build dir: exit 1" [ "$RC" -eq 1 ]
  run bash "$REL/check-build.sh"
  chk "missing arguments: exit 2" [ "$RC" -eq 2 ]
}

case_check_build_silent() {
  mkbuild "$T/build"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a success never prints the origin" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
  rm "$T/build/static/js/321.def5678.chunk.js"
  run bash "$REL/check-build.sh" "$T/build" "$ORIGIN"
  chk "a failure never prints the origin" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
  run bash "$REL/check-build.sh" "$T/build" "http://api.example.invalid"
  chk "a refused origin is not echoed" bash -c "! grep -qF -- 'api.example' <<<\"\$1\"" _ "$OUT"
}

# --- runner ------------------------------------------------------------------------------------------------------

run_case() {
  local fn="$1" name="$2"
  TOTAL=$((TOTAL + 1))
  echo "== $name"
  if (
    T="$(mktemp -d "$BASE_TMP/case.XXXXXX")"
    export T
    export TMPDIR="$T/tmp"
    mkdir -p "$TMPDIR"
    unset RELEASE_SIGNING_KEY RELEASE_ALLOWED_SIGNERS RELEASE_MAX_UNPACKED_BYTES RELEASE_MAX_ARCHIVE_BYTES RELEASE_MAX_MEMBERS
    "$fn"
    [ ! -e "$T/FAILED" ]
  ); then
    PASSED=$((PASSED + 1))
  else
    FAILED_NAMES="$FAILED_NAMES
  - $name"
  fi
}

run_case case_roundtrip "package, sign and verify succeed"
run_case case_tampered_archive "a tampered archive fails"
run_case case_wrong_key "a signature by another key fails"
run_case case_edited_sums "an edited SHA256SUMS fails"
run_case case_other_namespace "a signature in another namespace fails"
run_case case_archive_shape "the archive holds only ./ paths, regular files and directories, owner 0, fixed time and modes"
run_case case_reproducible "the archive is reproducible"
run_case case_stale_sig_replaced "a stale SHA256SUMS.sig is replaced, not kept"
run_case case_sign_empty_key "sign refuses an empty key"
run_case case_sign_refuses_layout "sign refuses an unexpected file, a bad tag and symbolic links"
run_case case_sign_sums_mismatch "sign refuses a SHA256SUMS that does not match the archive"
run_case case_key_not_on_disk "the key never appears on disk or in output, with or without bash -x"
run_case case_sign_nosig "sign fails when ssh-keygen exits 0 without signing"
run_case case_sign_stale_committed_key "sign refuses a key the committed allowed_signers does not list"
run_case case_sign_bad_key_text "sign refuses a key that is not a key"
run_case case_package_refusals "package refuses a bad tag, a missing build, symbolic links and special files"
run_case case_replay "a replayed old release is refused"
run_case case_verify_layout "verify refuses a missing or empty signature, extra files, a missing or linked archive"
run_case case_verify_sums_format "verify refuses a SHA256SUMS that is not exactly one well-formed line"
run_case case_verify_archive_members "verify refuses traversal, absolute, link, device and odd members even when signed"
run_case case_verify_not_a_tar "verify refuses an archive that is not a gzip tar"
run_case case_verify_size_limits "size, member-count and zip-bomb limits hold in verify and sign"
run_case case_sign_refuses_unsafe_archive "sign refuses an archive with unsafe members"
run_case case_verify_parser_differentials "verify refuses PAX and sparse records, odd owners, root-entry tricks, data after the end marker and a damaged gzip"
run_case case_limits_only_lower "an environment value can lower a size limit but never raise it"
run_case case_sign_sig_directory "sign refuses a directory in place of the old signature, with a reason"
run_case case_sign_key_not_inherited "the signing key is not inherited by the commands sign runs"
run_case case_check_build_ok "check-build accepts the fake build"
run_case case_check_build_refusals "check-build refuses a bad root, title, script, manifest, map file, origin or size"
run_case case_check_build_silent "check-build never prints the API origin"

echo
if [ "$PASSED" -eq "$TOTAL" ]; then
  echo "PASS $PASSED/$TOTAL"
  exit 0
fi
echo "failed cases:$FAILED_NAMES"
echo "FAIL $PASSED/$TOTAL"
exit 1
